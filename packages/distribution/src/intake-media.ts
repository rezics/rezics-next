/** Inspect bounded headers only. No decoders, decompression, external reads or pixel buffers. */
export type TechnicalFacts = Record<string, string | number>;
export type MediaInspection = { kind: 'audio' | 'art' | 'model' | 'vfx'; format: string; facts: TechnicalFacts };
export type ParticleReader = (
  json: string,
) => { maxParticles: number; emissionRate: number; particleLifetime: number; blend: string } | undefined;

export function requireHeader(condition: unknown): asserts condition {
  if (!condition) throw new Error('Malformed or unsupported asset header.');
}

function image(format: string, pixelWidth: number, pixelHeight: number, bitDepth?: number): MediaInspection {
  requireHeader(pixelWidth > 0 && pixelHeight > 0 && (bitDepth === undefined || bitDepth > 0));
  return { kind: 'art', format, facts: { pixelWidth, pixelHeight, ...(bitDepth ? { bitDepth } : {}) } };
}

function jpeg(view: DataView) {
  const end = Math.min(view.byteLength, 2 * 1024 * 1024);
  let p = 2;
  while (p + 4 < end) {
    requireHeader(view.getUint8(p++) === 255);
    while (p < end && view.getUint8(p) === 255) p++;
    requireHeader(p + 3 <= end);
    const marker = view.getUint8(p++);
    const length = view.getUint16(p);
    requireHeader(length >= 2 && p + length <= view.byteLength && marker !== 0xda);
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker)) {
      requireHeader(length >= 11 && length === 8 + view.getUint8(p + 7) * 3);
      return image('image/jpeg', view.getUint16(p + 5), view.getUint16(p + 3), view.getUint8(p + 2));
    }
    p += length;
  }
  throw new Error('No supported JPEG frame in the first 2 MiB.');
}

function wave(view: DataView): MediaInspection {
  let frames = 0,
    header = 0,
    chunks = 0;
  for (let i = 12; i < view.byteLength;) {
    requireHeader(++chunks <= 4096 && i + 8 <= view.byteLength);
    const tag = view.getUint32(i),
      size = view.getUint32(i + 4, true);
    i += 8;
    requireHeader(i + size + (size % 2) <= view.byteLength);
    if (tag === 0x666d7420) {
      // fmt
      requireHeader(!header && size >= 16);
      header = i;
    }
    if (tag === 0x64617461) {
      // data
      requireHeader(header && !frames && size > 0);
      frames = size;
    }
    i += size + (size % 2);
  }
  requireHeader(frames && header);
  const tag = view.getUint16(header, true),
    audioChannels = view.getUint16(header + 2, true);
  const sampleRate = view.getUint32(header + 4, true),
    width = view.getUint16(header + 12, true),
    bitDepth = view.getUint16(header + 14, true);
  requireHeader(tag === 1 ? [8, 16, 24, 32].includes(bitDepth) : tag === 3 && [32, 64].includes(bitDepth));
  requireHeader(
    sampleRate > 0 &&
      width > 0 &&
      width * 8 === bitDepth * audioChannels &&
      frames % width === 0 &&
      sampleRate * width === view.getUint32(header + 8, true),
  );
  return {
    kind: 'audio',
    format: 'audio/wav',
    facts: {
      audioChannels,
      sampleRate,
      bitDepth,
      audioCodec: tag === 1 ? 'PCM' : 'IEEE float',
      clipDuration: frames / width / sampleRate,
    },
  };
}

export function inspectMedia(path: string, bytes: Uint8Array, particles?: ParticleReader): MediaInspection | undefined {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = bytes.length >= 4 ? v.getUint32(0) : 0;
  if (path.toLowerCase().endsWith('.svg')) {
    // Identify the XML root without loading an SVG renderer or parsing external resources.
    const prefix = new TextDecoder().decode(bytes.subarray(0, 4096));
    if (/^\s*(?:<\?xml [^<>]+\?>\s*)?<svg(?:\s|>)/u.test(prefix))
      return { kind: 'art', format: 'image/svg+xml', facts: {} };
  }
  if (tag === 0x89504e47) {
    requireHeader(
      bytes.length >= 33 && v.getUint32(4) === 0x0d0a1a0a && v.getUint32(8) === 13 && v.getUint32(12) === 0x49484452,
    );
    const depth = bytes[24],
      color = bytes[25];
    requireHeader(
      [0, 2, 3, 4, 6].includes(color) &&
        [1, 2, 4, 8, 16].includes(depth) &&
        (color === 3 ? depth <= 8 : color === 0 || depth >= 8),
    );
    // For palette images the header reports the index width, not bits per image channel.
    return image('image/png', v.getUint32(16), v.getUint32(20), color === 3 ? undefined : depth);
  }
  if (tag >>> 16 === 0xffd8) return jpeg(v);
  if (tag === 0x47494638 && bytes.length >= 13 && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97)
    return image('image/gif', v.getUint16(6, true), v.getUint16(8, true));
  if (tag === 0x52494646 && bytes.length >= 12) {
    requireHeader(v.getUint32(4, true) + 8 === bytes.length);
    if (v.getUint32(8) === 0x57415645) return wave(v);
    if (v.getUint32(8) === 0x57454250) {
      requireHeader(bytes.length >= 25 && v.getUint32(16, true) + 20 <= bytes.length);
      const encoding = v.getUint32(12);
      if (encoding === 0x5650384c) {
        requireHeader(bytes[20] === 0x2f && v.getUint32(16, true) >= 5);
        const size = v.getUint32(21, true);
        return image('image/webp', (size & 16383) + 1, ((size >>> 14) & 16383) + 1);
      }
      requireHeader(bytes.length >= 30 && v.getUint32(16, true) >= 10);
      if (encoding === 0x56503858)
        return image('image/webp', (v.getUint32(24, true) & 0xffffff) + 1, (v.getUint32(26, true) >>> 8) + 1);
      requireHeader(encoding === 0x56503820 && (v.getUint32(22) & 0xffffff) === 0x9d012a);
      return image('image/webp', v.getUint16(26, true) & 16383, v.getUint16(28, true) & 16383);
    }
  }
  if (path.toLowerCase().endsWith('.stl') && bytes.length >= 84) {
    const triangleCount = v.getUint32(80, true);
    if (84 + triangleCount * 50 === bytes.length)
      return { kind: 'model', format: 'model/stl', facts: { triangleCount } };
  }
  if (particles && bytes.length <= 65536 && path.toLowerCase().endsWith('.json')) {
    const profile = particles(new TextDecoder().decode(bytes));
    if (profile) {
      const { maxParticles, particleLifetime, emissionRate, blend } = profile;
      return {
        kind: 'vfx',
        format: 'application/json',
        facts: { maxParticles, particleLifetime, emissionRate, blendMode: blend, assetSubtype: 'rezics-particles' },
      };
    }
  }
}
