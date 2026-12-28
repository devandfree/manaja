export const DEFAULT_PDF_ACCENT_COLOR = '#6B6BE8';
export const MAX_LOGO_SOURCE_BYTES = 2 * 1024 * 1024;
export const MAX_LOGO_STORED_BYTES = 512 * 1024;

export interface PdfAccentPreset {
  hex: string;
  labelFr: string;
  labelEn: string;
}

export const PDF_ACCENT_PRESETS: PdfAccentPreset[] = [
  { hex: '#6B6BE8', labelFr: 'Indigo Manaja', labelEn: 'Manaja Indigo' },
  { hex: '#1E3A5F', labelFr: 'Bleu nuit', labelEn: 'Navy' },
  { hex: '#0F766E', labelFr: 'Émeraude', labelEn: 'Emerald' },
  { hex: '#C2410C', labelFr: 'Terracotta', labelEn: 'Terracotta' },
  { hex: '#7E22CE', labelFr: 'Prune', labelEn: 'Plum' },
  { hex: '#334155', labelFr: 'Ardoise', labelEn: 'Slate' },
];

export function safeHexColor(raw: string | null | undefined, fallback = DEFAULT_PDF_ACCENT_COLOR): string {
  const value = (raw ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback;
}

export function safeLogoDataUrl(raw: string | null | undefined): string {
  const value = (raw ?? '').trim();
  return /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '';
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = safeHexColor(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function tintRgb(rgb: [number, number, number], strength = 0.08): [number, number, number] {
  return [
    Math.round(255 - (255 - rgb[0]) * strength),
    Math.round(255 - (255 - rgb[1]) * strength),
    Math.round(255 - (255 - rgb[2]) * strength),
  ];
}

export function getImageFormatFromDataUrl(dataUrl: string): 'PNG' | 'JPEG' | null {
  if (dataUrl.startsWith('data:image/png;base64,')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg;base64,')) return 'JPEG';
  return null;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return Infinity;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Normalizes an uploaded PNG, JPEG, or WebP logo via canvas:
 * - Resizes down to fit within max 480x240 px (crisp in PDF & retina screens)
 * - Exports PNG (or JPEG if PNG exceeds 512 KB) for 100% jsPDF compatibility
 * - Re-encoding strips metadata and rejects corrupt files
 */
export async function normalizeLogoFileToDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('INVALID_TYPE');
  }
  if (file.size <= 0 || file.size > MAX_LOGO_SOURCE_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('DECODE_ERROR'));
      el.src = objectUrl;
    });

    const maxW = 480;
    const maxH = 240;
    const ratio = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const targetW = Math.max(1, Math.round(img.naturalWidth * ratio));
    const targetH = Math.max(1, Math.round(img.naturalHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('CANVAS_ERROR');

    ctx.drawImage(img, 0, 0, targetW, targetH);
    let dataUrl = canvas.toDataURL('image/png');
    if (estimateBase64Bytes(dataUrl) > MAX_LOGO_STORED_BYTES) {
      // Fall back to JPEG on white background for photographic/heavy logos
      const jpgCanvas = document.createElement('canvas');
      jpgCanvas.width = targetW;
      jpgCanvas.height = targetH;
      const jpgCtx = jpgCanvas.getContext('2d');
      if (!jpgCtx) throw new Error('CANVAS_ERROR');
      jpgCtx.fillStyle = '#FFFFFF';
      jpgCtx.fillRect(0, 0, targetW, targetH);
      jpgCtx.drawImage(img, 0, 0, targetW, targetH);
      dataUrl = jpgCanvas.toDataURL('image/jpeg', 0.85);
    }

    if (estimateBase64Bytes(dataUrl) > MAX_LOGO_STORED_BYTES) {
      throw new Error('STILL_TOO_LARGE');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
