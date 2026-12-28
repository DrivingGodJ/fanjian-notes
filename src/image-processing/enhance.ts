import type { PreparedImage } from '../types';
import {photoBudget} from '../ocr/memory';
import {canvasBlob, releaseCanvas, resizedCanvas} from './images';

/**
 * Normalize uneven shadows, enhance faint ink contrast, and apply luminance-only 3x3 unsharp mask sharpening.
 */
export function enhanceDocumentRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray<ArrayBuffer> {
  const count = width * height;
  if (rgba.length !== count * 4) throw new Error('图像像素尺寸不匹配');
  // At most six million 8-bit samples, so even the largest sum fits in uint32.
  const integral = new Uint32Array((width + 1) * (height + 1));

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x, p = idx * 4;
      const l = rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
      rowSum += Math.round(l);
      integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum;
    }
  }

  const r = Math.max(18, Math.round(Math.min(width, height) / 14));
  const mid = new Uint8ClampedArray(count * 4);
  const midLum = new Uint8Array(count);

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(width, x + r + 1);
      const area = (x1 - x0) * (y1 - y0);
      const localMean = (
        integral[y1 * (width + 1) + x1]
        - integral[y0 * (width + 1) + x1]
        - integral[y1 * (width + 1) + x0]
        + integral[y0 * (width + 1) + x0]
      ) / area;
      const idx = y * width + x, p = idx * 4;
      const l = rgba[p] * .299 + rgba[p+1] * .587 + rgba[p+2] * .114;
      // Ink must be darker than the actual local mean. A hard threshold
      // against an inflated mean used to leave grey islands on clean paper.
      const rawGain=Math.min(1.85,Math.max(1,222/Math.max(localMean,65)));
      const ink=Math.max(0,Math.min(1,(localMean-l-10)/32));
      const gain=(.72*rawGain+.28)*(1-.12*ink);
      const nr = Math.min(255, Math.max(0, Math.round(rgba[p] * gain)));
      const ng = Math.min(255, Math.max(0, Math.round(rgba[p + 1] * gain)));
      const nb = Math.min(255, Math.max(0, Math.round(rgba[p + 2] * gain)));
      mid[p] = nr; mid[p + 1] = ng; mid[p + 2] = nb; mid[p + 3] = rgba[p + 3];
      midLum[idx] = nr * 0.299 + ng * 0.587 + nb * 0.114;
    }
  }

  const out = mid;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const center = midLum[idx];
      const blur = (
        4 * center
        + 2 * (midLum[idx - 1] + midLum[idx + 1] + midLum[idx - width] + midLum[idx + width])
        + (midLum[idx - width - 1] + midLum[idx - width + 1] + midLum[idx + width - 1] + midLum[idx + width + 1])
      ) / 16;
      const diff = center - blur;
      if (Math.abs(diff) <= 3) continue;
      const boost = Math.max(-55, Math.min(55, Math.round(diff * 1.2)));
      const p = idx * 4;
      out[p] = Math.min(255, Math.max(0, mid[p] + boost));
      out[p + 1] = Math.min(255, Math.max(0, mid[p + 1] + boost));
      out[p + 2] = Math.min(255, Math.max(0, mid[p + 2] + boost));
    }
  }
  return out;
}

export async function enhanceDocumentImage(image: PreparedImage): Promise<PreparedImage> {
  const {side,pixels}=photoBudget();
  const canvas=await resizedCanvas(image.blob,side,pixels);
  try{
    const {width,height}=canvas;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)throw new Error('此浏览器无法创建图像画布。');
    const rgba=ctx.getImageData(0,0,width,height).data;
    ctx.putImageData(new ImageData(enhanceDocumentRgba(rgba,width,height),width,height),0,0);
    return {...image,width,height,blob:await canvasBlob(canvas)};
  }finally{releaseCanvas(canvas);}
}
