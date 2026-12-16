import { isUsableImage } from './sheet';

export type Raster = ImageBitmap | HTMLCanvasElement;
export const demoSettings = { spriteColumns: 4, spriteRows: 2, frameRate: 10 };

export function releaseRaster(source: Raster) {
  if ('close' in source) source.close();
  else source.width = source.height = 0;
}

/** An original eight-frame lantern moth. Each cell has transparent space around the wings. */
function lanternMoth() {
  const sheet = document.createElement('canvas');
  sheet.width = 192;
  sheet.height = 96;
  const ctx = sheet.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    const phase = (i * Math.PI) / 4;
    const reach = Math.round(11 + 6 * Math.cos(phase));
    ctx.save();
    ctx.translate(24 + (i % 4) * 48, 24 + Math.floor(i / 4) * 48 + Math.round(2 * Math.sin(phase)));
    const halo = ctx.createRadialGradient(0, 6, 2, 0, 6, 16);
    halo.addColorStop(0, 'rgba(255,209,78,.68)');
    halo.addColorStop(1, 'rgba(255,160,42,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-16, -10, 32, 32);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      const spot = (color: string, x: number, y: number, w: number, h: number) => {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
      };
      // Pixel wing contours change with the stroke. Keep the markings aligned to the moving tips.
      const rim = '#11344e';
      for (let x = 2; x <= reach; x++) {
        const t = (x - 2) / (reach - 2);
        const top = Math.floor(-4 - t * (10 + Math.sin(phase) * 3) + Math.max(0, t - 0.8) * 18);
        const bottom = Math.floor(4 - Math.pow(t, 3) * 9);
        spot(rim, x, top, 1, bottom - top);
        spot(t > 0.7 ? '#31a6b9' : '#5de4d7', x, top + 1, 1, bottom - top - 2);
        spot('#a8f5ed', x, top + 1, 1, 1);
        if (t < 0.82) {
          const tail = Math.floor(6 + Math.sin(t * 4) * 4);
          spot(rim, x, bottom - 1, 1, tail - bottom + 1);
          spot('#277d9f', x, bottom, 1, tail - bottom - 1);
        }
      }
      spot(rim, reach - 3, -7, 3, 3);
      spot('#ffe6a0', reach - 2, -6, 1, 1);
      spot(rim, 2, -9, 1, 3);
      spot(rim, 3, -11, 2, 2);
      spot('#ffcd4c', 5, -13, 2, 2);
      spot(rim, 0, -7, 3, 15);
      spot(rim, 0, -5, 4, 4);
      spot('#9ff1eb', 1, -5, 2, 2);
      spot('#f07e42', 0, 1, 2, 8);
      spot('#ffcf66', 0, 3, 3, 4);
      spot('#fff4bd', 0, 4, 2, 2);
      const spark = (i * 2 + (side > 0 ? 6 : 0)) % 13;
      spot('#eaa846', 5 + spark, 14 - spark, 1, 1);
      spot('#f6d478', 18 - spark, 3 + spark, 2, 2);
      ctx.restore();
    }
    ctx.restore();
  }
  return sheet;
}

/** Reject a huge declared raster early for formats with a fixed size field in the first 32 bytes. */
function preflight(data: DataView) {
  if (data.byteLength < 12) return false;
  const format = data.getUint32(0);
  if (format === 0x89504e47) return isUsableImage({ width: data.getUint32(16), height: data.getUint32(20) });
  if (format >>> 8 === 0x474946)
    return isUsableImage({ width: data.getUint16(6, true), height: data.getUint16(8, true) });
  if (format >>> 16 === 0x424d) {
    if (data.getUint32(14, true) === 12)
      return isUsableImage({ width: data.getUint16(18, true), height: data.getUint16(20, true) });
    return isUsableImage({ width: data.getInt32(18, true), height: Math.abs(data.getInt32(22, true)) });
  }
  if (format === 0x52494646 && data.getUint32(8) === 0x57454250) {
    switch (data.getUint32(12)) {
      case 0x56503858: // VP8X
        return isUsableImage({
          width: 1 + (data.getUint32(24, true) & 0xffffff),
          height: 1 + (data.getUint32(27, true) & 0xffffff),
        });
      case 0x5650384c: {
        // VP8L
        const shape = data.getUint32(21, true);
        return isUsableImage({ width: 1 + (shape & 0x3fff), height: 1 + ((shape >>> 14) & 0x3fff) });
      }
      case 0x56503820: // VP8
        return isUsableImage({ width: data.getUint16(26, true) & 0x3fff, height: data.getUint16(28, true) & 0x3fff });
      default:
        return false;
    }
  }
  // JPEG and AVIF store the dimensions inside variable-length metadata. Check the decoded size below.
  return (
    format >>> 8 === 0xffd8ff ||
    (data.getUint32(4) === 0x66747970 && [0x61766966, 0x61766973].includes(data.getUint32(8)))
  );
}

export async function readRaster(file: File | null, signal: AbortSignal): Promise<Raster> {
  if (!file) return lanternMoth();
  if (!file.size || file.size > 32 * 1024 ** 2) throw new RangeError();
  const data = new DataView(await file.slice(0, 32).arrayBuffer());
  if (!preflight(data)) throw new Error('Unsupported raster');
  signal.throwIfAborted();
  const image = await createImageBitmap(file);
  if (signal.aborted || !isUsableImage(image)) {
    image.close();
    throw new RangeError();
  }
  return image;
}
