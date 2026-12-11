import { compressImageFile } from './imageCompression';
import { normalizeSafeUrl } from './urlUtils';

export interface ImportedEventPreview {
  title: string;
  description: string;
  location: string;
  sourceUrl: string;
  startDate: string | null;
  endDate: string | null;
  images: string[];
}

async function dataUrlToCompressedWebP(dataUrl: string): Promise<string | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const ext = blob.type.split('/')[1] || 'png';
    const file = new File([blob], `event-import.${ext}`, {
      type: blob.type || 'image/png',
    });
    const compressed = await compressImageFile(file);
    return compressed.dataUrl;
  } catch {
    return null;
  }
}

export async function importEventFromLink(rawUrl: string): Promise<ImportedEventPreview> {
  const safeUrl = normalizeSafeUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('กรุณาวางลิงก์ Event ที่ถูกต้อง (เช่น https://...)');
  }

  const response = await fetch('/api/import-event-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: safeUrl }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    ImportedEventPreview & { error?: string }
  >;

  if (!response.ok) {
    throw new Error(payload.error || 'ไม่สามารถดึงข้อมูลจากลิงก์ Event นี้ได้');
  }

  const rawImages = Array.isArray(payload.images) ? payload.images.slice(0, 4) : [];
  const compressedImages: string[] = [];
  for (const dataUrl of rawImages) {
    if (typeof dataUrl !== 'string') continue;
    const compressed = await dataUrlToCompressedWebP(dataUrl);
    if (compressed) {
      compressedImages.push(compressed);
    }
  }

  return {
    title: typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 160)
      : 'กิจกรรมจากลิงก์',
    description: typeof payload.description === 'string' ? payload.description : '',
    location: typeof payload.location === 'string' ? payload.location : '',
    sourceUrl: typeof payload.sourceUrl === 'string' ? payload.sourceUrl : safeUrl,
    startDate: typeof payload.startDate === 'string' ? payload.startDate : null,
    endDate: typeof payload.endDate === 'string' ? payload.endDate : null,
    images: compressedImages,
  };
}
