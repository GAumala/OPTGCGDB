import sharp from 'sharp';

/** Default JPEG quality for web (80 is a good balance of size and quality). */
const DEFAULT_QUALITY = 80;

/**
 * Optimize image for web: convert to JPEG, strip metadata, set quality.
 * @param {Buffer | Uint8Array} input - Raw image data (PNG, JPEG, etc.)
 * @param {{ quality?: number }} options - quality 1–100 (default 80)
 * @returns {Promise<{ buffer: Buffer, contentType: string }>}
 */
export async function optimize(input, options = {}) {
  const quality = options.quality ?? DEFAULT_QUALITY;
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const out = await sharp(buffer)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
  return { buffer: out, contentType: 'image/jpeg' };
}
