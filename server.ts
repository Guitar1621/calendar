import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_URL_LEN = 500;
const FETCH_TIMEOUT_MS = 7500;
const MAX_HTML_BYTES = 1_500_000;
const MAX_IMAGE_BYTES = 4_000_000;
const MAX_REDIRECTS = 3;

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    result = (result << 8) | n;
  }
  return result >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 0) return true; // 192.0.0.0/24 & 192.0.2.0/24
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15
  if (first === 198 && second === 51) return true;
  if (first === 203 && second === 0) return true;
  if (first >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0];
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const tail = normalized.slice(7);
    if (net.isIPv4(tail)) {
      return isBlockedIpv4(tail);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isBlockedIpv4(ipv4);
      }
    }
    return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true; // fe80::/10 link-local
  }
  if (normalized.startsWith('ff')) return true; // multicast
  return false;
}

function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) return isBlockedIpv6(ip);
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > MAX_URL_LEN) {
    throw new Error('URL ไม่ถูกต้องหรือยาวเกินไป');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('รูปแบบ URL ไม่ถูกต้อง');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('รองรับเฉพาะลิงก์ http หรือ https');
  }
  if (parsed.username || parsed.password) {
    throw new Error('ไม่อนุญาตให้มีข้อมูลรับรองใน URL');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('ไม่อนุญาตให้เข้าถึงโฮสต์ภายใน');
  }

  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new Error('ไม่อนุญาตให้เข้าถึงที่อยู่เครือข่ายภายใน');
    }
    return parsed;
  }

  let resolved: { address: string; family: number }[];
  try {
    resolved = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error('ไม่พบโดเมนของลิงก์นี้');
  }

  if (!resolved || resolved.length === 0) {
    throw new Error('ไม่สามารถตรวจสอบปลายทางของลิงก์ได้');
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      throw new Error('ไม่อนุญาตให้เข้าถึงเครือข่ายภายใน');
    }
  }

  return parsed;
}

async function readBodyLimited(res: globalThis.Response, maxBytes: number): Promise<Buffer> {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (!Number.isNaN(declared) && declared > maxBytes) {
      throw new Error('ไฟล์มีขนาดใหญ่เกินกำหนด');
    }
  }

  if (!res.body) {
    return Buffer.alloc(0);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('ข้อมูลมีขนาดใหญ่เกินกำหนด');
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks, total);
}

async function safeExternalFetch(
  initialUrl: string,
  acceptHeader: string
): Promise<{ finalUrl: string; contentType: string; body: Buffer }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertSafeExternalUrl(currentUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; WanwelaCalendarBot/1.0; +https://wanwela.app)',
        Accept: acceptHeader,
        'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        throw new Error('ลิงก์เปลี่ยนเส้นทางไม่สมบูรณ์');
      }
      currentUrl = new URL(loc, safeUrl).toString();
      continue;
    }

    if (!res.ok) {
      throw new Error(`ไม่สามารถดึงข้อมูลจากลิงก์ได้ (HTTP ${res.status})`);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isImage = contentType.startsWith('image/');
    const limit = isImage ? MAX_IMAGE_BYTES : MAX_HTML_BYTES;
    const body = await readBodyLimited(res, limit);
    return { finalUrl: safeUrl.toString(), contentType, body };
  }

  throw new Error('ลิงก์มีการเปลี่ยนเส้นทางมากเกินไป');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .trim();
}

function extractMetaTags(html: string): Record<string, string> {
  const metas: Record<string, string> = {};
  const tagRegex = /<meta\s+([^>]*?)>/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(html)) !== null) {
    const attrsStr = match[1];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
      const key = attrMatch[1].toLowerCase();
      const val = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      attrs[key] = decodeHtmlEntities(val);
    }

    const metaName = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase();
    const content = attrs.content || '';
    if (metaName && content && !metas[metaName]) {
      metas[metaName] = content;
    }
  }

  return metas;
}

function extractIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const isoMatch = raw.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  return null;
}

function extractYouTubeVideoId(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

function extractHoyolabPostId(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'hoyolab.com') {
      const m = u.pathname.match(/\/article\/(\d+)/);
      if (m) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

interface JsonLdResult {
  title?: string;
  description?: string;
  location?: string;
  startDate?: string | null;
  endDate?: string | null;
  images: string[];
}

function extractJsonLd(html: string): JsonLdResult {
  const result: JsonLdResult = { images: [] };
  const scriptRegex =
    /<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  const visitNode = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visitNode(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) {
      visitNode(obj['@graph']);
    }
    const rawType = obj['@type'];
    const typeStr = Array.isArray(rawType) ? rawType.join(',') : String(rawType || '');
    const isEventOrArticle = /Event|Article|Posting|VideoObject|WebPage/i.test(typeStr);
    if (!isEventOrArticle && !obj.startDate && !obj.image) return;

    if (!result.title && typeof obj.name === 'string') {
      result.title = decodeHtmlEntities(obj.name);
    } else if (!result.title && typeof obj.headline === 'string') {
      result.title = decodeHtmlEntities(obj.headline);
    }
    if (!result.description && typeof obj.description === 'string') {
      result.description = decodeHtmlEntities(obj.description);
    }
    if (!result.startDate && obj.startDate) {
      result.startDate = extractIsoDate(obj.startDate);
    }
    if (!result.endDate && obj.endDate) {
      result.endDate = extractIsoDate(obj.endDate);
    }
    if (!result.location && obj.location && typeof obj.location === 'object') {
      const locObj = obj.location as Record<string, unknown>;
      if (typeof locObj.name === 'string') {
        result.location = decodeHtmlEntities(locObj.name);
      }
    }

    const img = obj.image ?? obj.thumbnailUrl;
    if (typeof img === 'string') {
      result.images.push(img);
    } else if (Array.isArray(img)) {
      for (const entry of img) {
        if (typeof entry === 'string') result.images.push(entry);
        else if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).url === 'string') {
          result.images.push(String((entry as Record<string, unknown>).url));
        }
      }
    } else if (img && typeof img === 'object' && typeof (img as Record<string, unknown>).url === 'string') {
      result.images.push(String((img as Record<string, unknown>).url));
    }
  };

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      visitNode(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return result;
}

async function fetchImageAsDataUrl(imageUrl: string): Promise<string | null> {
  try {
    const res = await safeExternalFetch(imageUrl, 'image/webp,image/png,image/jpeg,image/*;q=0.8');
    const mime = res.contentType.split(';')[0].trim();
    if (!ALLOWED_IMAGE_MIME.has(mime)) {
      return null;
    }
    if (res.body.length === 0) return null;
    return `data:${mime};base64,${res.body.toString('base64')}`;
  } catch {
    return null;
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.post('/api/import-event-link', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: 'กรุณาระบุลิงก์ Event' });
        return;
      }

      // Special enrichment for HoYoLAB articles (SPA often omits OG images in static HTML)
      const hoyoPostId = extractHoyolabPostId(rawUrl);
      if (hoyoPostId) {
        try {
          const apiUrl = `https://bbs-api-os.hoyolab.com/community/post/wapi/getPostFull?post_id=${hoyoPostId}`;
          const apiRes = await safeExternalFetch(apiUrl, 'application/json');
          const json = JSON.parse(apiRes.body.toString('utf8')) as {
            retcode?: number;
            data?: {
              post?: {
                post?: { subject?: string; content?: string; desc?: string };
                image_list?: { url?: string }[];
                cover_list?: { url?: string }[];
              };
            };
          };
          const postWrap = json.data?.post;
          if (json.retcode === 0 && postWrap?.post) {
            const subject = (postWrap.post.subject || '').trim().slice(0, 160);
            const desc = (postWrap.post.desc || '').trim().slice(0, 1000);
            const rawImgUrls = [
              ...(postWrap.cover_list || []).map((c) => c.url),
              ...(postWrap.image_list || []).map((c) => c.url),
            ].filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u));

            const uniqueImgUrls = Array.from(new Set(rawImgUrls)).slice(0, 4);
            const fetchedImages = (
              await Promise.all(uniqueImgUrls.map((u) => fetchImageAsDataUrl(u)))
            ).filter((d): d is string => Boolean(d));

            if (subject || fetchedImages.length > 0) {
              res.json({
                title: subject || 'HoYoLAB Event',
                description: desc,
                location: 'HoYoLAB',
                sourceUrl: rawUrl,
                startDate: null,
                endDate: null,
                images: fetchedImages,
              });
              return;
            }
          }
        } catch {
          // Fall through to standard HTML metadata extraction
        }
      }

      const fetched = await safeExternalFetch(
        rawUrl,
        'text/html,application/xhtml+xml,image/webp,image/png,image/jpeg,application/json;q=0.9,*/*;q=0.5'
      );

      const mime = fetched.contentType.split(';')[0].trim();

      // Case 1: Direct image URL pasted as event link
      if (ALLOWED_IMAGE_MIME.has(mime)) {
        const parsedFinal = new URL(fetched.finalUrl);
        const rawSegment = parsedFinal.pathname.split('/').filter(Boolean).pop() || '';
        const cleanTitle = decodeURIComponent(rawSegment)
          .replace(/\.[a-z0-9]{2,5}$/i, '')
          .replace(/[-_]+/g, ' ')
          .trim()
          .slice(0, 80);

        res.json({
          title: cleanTitle || parsedFinal.hostname.replace(/^www\./, ''),
          description: '',
          location: parsedFinal.hostname.replace(/^www\./, ''),
          sourceUrl: fetched.finalUrl,
          startDate: null,
          endDate: null,
          images: [`data:${mime};base64,${fetched.body.toString('base64')}`],
        });
        return;
      }

      // Case 2: HTML web page
      const html = fetched.body.toString('utf8');
      const metas = extractMetaTags(html);
      const jsonLd = extractJsonLd(html);

      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const pageTitle = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')) : '';
      const parsedFinal = new URL(fetched.finalUrl);
      const fallbackHost = parsedFinal.hostname.replace(/^www\./, '');

      const title = (
        metas['og:title'] ||
        metas['twitter:title'] ||
        jsonLd.title ||
        pageTitle ||
        fallbackHost
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);

      const description = (
        metas['og:description'] ||
        metas['twitter:description'] ||
        metas.description ||
        jsonLd.description ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      const siteName = (metas['og:site_name'] || jsonLd.location || fallbackHost)
        .trim()
        .slice(0, 120);

      const imageCandidates: string[] = [];
      const pushCandidate = (candidate?: string) => {
        if (!candidate) return;
        try {
          const resolvedUrl = new URL(candidate, fetched.finalUrl).toString();
          if (/^https?:\/\//i.test(resolvedUrl) && !imageCandidates.includes(resolvedUrl)) {
            imageCandidates.push(resolvedUrl);
          }
        } catch {
          // Ignore malformed candidate URL
        }
      };

      pushCandidate(metas['og:image:secure_url']);
      pushCandidate(metas['og:image']);
      pushCandidate(metas['twitter:image:src']);
      pushCandidate(metas['twitter:image']);
      for (const ldImg of jsonLd.images) {
        pushCandidate(ldImg);
      }

      const ytId = extractYouTubeVideoId(fetched.finalUrl);
      if (ytId) {
        pushCandidate(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      }

      // Fallback: look for first large-looking banner image in HTML if meta tags absent
      if (imageCandidates.length === 0) {
        const imgTagRegex = /<img[^>]+src\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
        let imgMatch: RegExpExecArray | null;
        while ((imgMatch = imgTagRegex.exec(html)) !== null && imageCandidates.length < 3) {
          const src = imgMatch[1] || imgMatch[2] || '';
          if (src && !src.startsWith('data:') && !/icon|logo|avatar|emoji|spacer/i.test(src)) {
            pushCandidate(src);
          }
        }
      }

      const fetchedImages = (
        await Promise.all(imageCandidates.slice(0, 4).map((u) => fetchImageAsDataUrl(u)))
      ).filter((d): d is string => Boolean(d));

      const startDate =
        jsonLd.startDate || extractIsoDate(metas['event:start_time']) || null;
      const endDate =
        jsonLd.endDate || extractIsoDate(metas['event:end_time']) || startDate;

      res.json({
        title,
        description,
        location: siteName,
        sourceUrl: fetched.finalUrl,
        startDate,
        endDate,
        images: fetchedImages,
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ไม่สามารถดึงข้อมูลจากลิงก์นี้ได้';
      res.status(400).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/calendar', express.static(distDir));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

createApp();
