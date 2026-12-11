export const MAX_URL_LENGTH = 500;

export function normalizeSafeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  // Reject dangerous or non-http schemes immediately
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    // Allow shorthand domain/path like youtube.com/... or www.example.com
    if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/:?#].*)?$/.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  if (candidate.length > MAX_URL_LENGTH) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    const href = parsed.toString();
    if (href.length > MAX_URL_LENGTH || /\s/.test(href)) {
      return null;
    }
    return href;
  } catch {
    return null;
  }
}

export function isExplicitHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  return /^https?:\/\/[^\s]+$/i.test(trimmed) && normalizeSafeUrl(trimmed) !== null;
}

export function formatLinkLabel(url: string, customLabel?: string): string {
  const label = customLabel?.trim();
  if (label) return label;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
  } catch {
    return url.slice(0, 42);
  }
}

export interface TextSegment {
  type: 'text' | 'url';
  value: string;
}

export function splitTextWithUrls(text: string): TextSegment[] {
  if (!text) return [];
  const regex = /(https?:\/\/[^\s]+)/gi;
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, idx) });
    }
    const rawUrl = match[0];
    const safeUrl = normalizeSafeUrl(rawUrl);
    if (safeUrl) {
      segments.push({ type: 'url', value: safeUrl });
    } else {
      segments.push({ type: 'text', value: rawUrl });
    }
    lastIndex = idx + rawUrl.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments;
}
