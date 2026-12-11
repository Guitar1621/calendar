export interface CompressedImageResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

const MAX_DATA_URL_LENGTH = 54000; // Fits safely under 60,000 char Firestore rule cap

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    };
    img.src = objectUrl;
  });
}

function encodeCanvas(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number,
  mimeType: 'image/webp' | 'image/jpeg'
): { dataUrl: string; width: number; height: number } {
  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการบีบอัดภาพ');
  }

  // Fill white behind transparent PNGs when falling back to JPEG
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL(mimeType, quality);
  return { dataUrl, width, height };
}

export async function compressImageFile(file: Blob): Promise<CompressedImageResult> {
  const img = await loadImageElement(file);
  const originalBytes = file.size;

  // Test if browser supports WebP encoding
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = 2;
  probeCanvas.height = 2;
  const supportsWebP = probeCanvas.toDataURL('image/webp').startsWith('data:image/webp');
  const mimeType: 'image/webp' | 'image/jpeg' = supportsWebP ? 'image/webp' : 'image/jpeg';

  const attempts: { maxDim: number; quality: number }[] = [
    { maxDim: 480, quality: 0.7 },
    { maxDim: 440, quality: 0.58 },
    { maxDim: 380, quality: 0.48 },
    { maxDim: 320, quality: 0.4 },
    { maxDim: 260, quality: 0.34 },
  ];

  let best = encodeCanvas(img, attempts[0].maxDim, attempts[0].quality, mimeType);

  for (const attempt of attempts) {
    const candidate = encodeCanvas(img, attempt.maxDim, attempt.quality, mimeType);
    best = candidate;
    if (candidate.dataUrl.length <= MAX_DATA_URL_LENGTH) {
      break;
    }
  }

  // Approximate decoded byte footprint of the base64 string
  const base64Part = best.dataUrl.split(',')[1] || '';
  const compressedBytes = Math.round((base64Part.length * 3) / 4);

  return {
    dataUrl: best.dataUrl,
    originalBytes,
    compressedBytes,
    width: best.width,
    height: best.height,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
