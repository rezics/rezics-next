import { type SourceFile } from './archive.ts';
import {
  base64,
  InteractiveWebError,
  MAX_INTERACTIVE_OUTPUT_BYTES,
  MAX_INTERACTIVE_PATH_BYTES,
  readText,
} from './contract.ts';

const types = new Map(
  Object.entries({
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    mjs: 'text/javascript',
    json: 'application/json',
    vtt: 'text/vtt',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    woff: 'font/woff',
    woff2: 'font/woff2',
    ttf: 'font/ttf',
    otf: 'font/otf',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp4: 'video/mp4',
    webm: 'video/webm',
  }),
);

export type Asset = SourceFile & { mediaType: string; text?: string };
export type Location = { path: string; line?: number; column?: number };

// The CSS and JavaScript lexers report offsets. Advance once in source order, even
// for a stylesheet with many references.
export function locations(text: string, origin: Location) {
  let pos = 0,
    line = origin.line ?? 1,
    column = origin.column ?? 1;
  return (offset: number) => {
    while (pos < offset) {
      if (text[pos++] === '\n') {
        line++;
        column = 1;
      } else column++;
    }
    return { path: origin.path, line, column };
  };
}

export function unsupported(at: Location, reason: string): never {
  throw new InteractiveWebError('unsupported_reference', at.path, reason, at.line, at.column);
}

function jpegSize(view: DataView) {
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return;
  let i = 2;
  while (i + 9 < view.byteLength && view.getUint8(i) === 0xff) {
    while (i < view.byteLength && view.getUint8(i) === 0xff) i++;
    if (i + 8 >= view.byteLength) return;
    const marker = view.getUint8(i++);
    if (marker === 0xda || marker === 0xd9) return;
    const length = view.getUint16(i);
    if (length < 2 || i + length > view.byteLength) return;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
      return [view.getUint16(i + 5), view.getUint16(i + 3)] as const;
    }
    i += length;
  }
}

function rasterSize(type: string, view: DataView) {
  if (view.byteLength < 12) return;
  const magic = view.getUint32(0);
  if (type === 'image/jpeg') return jpegSize(view);
  if (type === 'image/gif' && magic >>> 8 === 0x474946)
    return [view.getUint16(6, true), view.getUint16(8, true)] as const;
  if (
    type === 'image/png' &&
    view.byteLength >= 24 &&
    magic === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(12) === 0x49484452
  ) {
    return [view.getUint32(16), view.getUint32(20)] as const;
  }
  if (type === 'image/webp' && view.byteLength >= 30 && magic === 0x52494646 && view.getUint32(8) === 0x57454250) {
    switch (view.getUint32(12)) {
      case 0x56503858:
        return [1 + (view.getUint32(24, true) & 0xffffff), 1 + (view.getUint32(26, true) >>> 8)] as const;
      case 0x5650384c: {
        const shape = view.getUint32(21, true);
        return [1 + (shape & 0x3fff), 1 + ((shape >>> 14) & 0x3fff)] as const;
      }
      case 0x56503820:
        return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff] as const;
    }
  }
}

// Screen the claimed type and the declared raster size before constructing data URLs.
// These checks do not decode active media. Decoding belongs in the isolated browser.
function checkAsset(path: string, type: string, bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = bytes.length >= 4 ? view.getUint32(0) : 0;
  if (type.startsWith('image/')) {
    const size = rasterSize(type, view);
    if (size && size[0] > 0 && size[1] > 0) {
      if (size[0] > 16384 || size[1] > 16384 || size[0] * size[1] > 40_000_000) {
        throw new InteractiveWebError(
          'limit_exceeded',
          path,
          'Reduce the image to 40 megapixels and 16384 pixels per side.',
        );
      }
      return;
    }
  } else {
    switch (type) {
      case 'font/woff':
        if (magic === 0x774f4646) return;
        break;
      case 'font/woff2':
        if (magic === 0x774f4632) return;
        break;
      case 'font/ttf':
        if (magic === 0x00010000) return;
        break;
      case 'font/otf':
        if (magic === 0x4f54544f) return;
        break;
      case 'audio/mpeg':
        if (magic >>> 8 === 0x494433 || magic >>> 21 === 0x7ff) return;
        break;
      case 'audio/ogg':
        if (magic === 0x4f676753) return;
        break;
      case 'audio/wav':
        if (bytes.length >= 12 && magic === 0x52494646 && view.getUint32(8) === 0x57415645) return;
        break;
      case 'video/webm':
        if (magic === 0x1a45dfa3) return;
        break;
      case 'audio/mp4':
      case 'video/mp4':
        if (bytes.length >= 12 && view.getUint32(4) === 0x66747970) return;
        break;
      case 'text/vtt':
        if (readText(path, bytes).startsWith('WEBVTT')) return;
        break;
    }
  }
  throw new InteractiveWebError('unsupported_type', path, 'The file does not match a supported media type.');
}

function asset(file: SourceFile): Asset {
  const { path, bytes } = file;
  const split = path.lastIndexOf('.');
  const mediaType = split > path.lastIndexOf('/') ? types.get(path.slice(split + 1).toLowerCase()) : undefined;
  if (!mediaType || (mediaType === 'text/html' && path !== 'index.html')) {
    throw new InteractiveWebError('unsupported_type', path, 'Use a single HTML entry and supported local resources.');
  }
  if ((mediaType.startsWith('text/') && mediaType !== 'text/vtt') || mediaType === 'application/json') {
    return { ...file, mediaType, text: readText(path, bytes).replace(/\r\n?/g, '\n') };
  }
  checkAsset(path, mediaType, bytes);
  return { ...file, mediaType };
}

function resolve(at: Location, url: string) {
  if (!url || url.length > MAX_INTERACTIVE_PATH_BYTES * 3 || /[\\:?#\p{Cc}]/u.test(url) || url.startsWith('//')) {
    unsupported(at, 'Use a local path without a scheme, query or fragment.');
  }
  const segments = url.startsWith('/') ? [] : at.path.split('/').slice(0, -1);
  for (const part of url.replace(/^\//, '').split('/')) {
    if (part === '.') continue;
    if (part === '..') {
      if (!segments.pop()) unsupported(at, 'Keep the referenced file inside this project.');
      continue;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      unsupported(at, 'Invalid UTF-8 in the resource path.');
    }
    if (!decoded || /[\\/:?#%\p{Cc}]/u.test(decoded) || decoded === '.' || decoded === '..') {
      unsupported(at, 'Invalid project resource path.');
    }
    segments.push(decoded);
  }
  return segments.join('/');
}

function validateDataURL(at: Location, url: string, types: readonly string[]) {
  const prefix = /^data:([a-z]+\/[a-z0-9+-]+);base64,/i.exec(url);
  const mediaType = prefix?.[1]?.toLowerCase();
  if (!prefix || !mediaType || !types.some((type) => mediaType.startsWith(type)))
    unsupported(at, 'Use a base64 data URL for the expected media type.');
  let binary: string;
  try {
    binary = atob(url.slice(prefix[0].length));
  } catch {
    unsupported(at, 'Invalid base64 in the embedded resource.');
  }
  const data = new Uint8Array(binary.length);
  for (let i = 0; i < data.length; i++) data[i] = binary.charCodeAt(i);
  checkAsset(at.path, mediaType, data);
}

export class Assets {
  readonly files: Asset[];
  private readonly byPath: Map<string, Asset>;
  private readonly embedded = new Map<string, string>();
  private bytes = 0;
  private uses = 0;
  constructor(files: SourceFile[]) {
    this.files = files.map(asset);
    this.byPath = new Map(this.files.map((file) => [file.path, file]));
  }

  get(path: string) {
    return this.byPath.get(path);
  }

  private reference(at: Location, url: string) {
    if (++this.uses > 4096)
      throw new InteractiveWebError('limit_exceeded', at.path, 'Use at most 4096 project file references.');
    const path = resolve(at, url.trim());
    const file = this.get(path);
    if (!file)
      throw new InteractiveWebError('missing_asset', at.path, 'Missing project file ' + path + '.', at.line, at.column);
    return file;
  }

  // Check cumulative use before inlining the same file many times. The final UTF-8 check
  // also charges the markup, escaped characters and data URL headers.
  private reserve(path: string, bytes: number) {
    this.bytes += bytes;
    if (this.bytes > MAX_INTERACTIVE_OUTPUT_BYTES) {
      throw new InteractiveWebError('limit_exceeded', path, 'Embedded resources exceed the 16 MiB output limit.');
    }
  }

  code(at: Location, url: string, type: string) {
    const file = this.reference(at, url);
    if (file.mediaType !== type || file.text === undefined)
      unsupported(at, 'Expected ' + type + ' at ' + file.path + '.');
    this.reserve(file.path, file.bytes.length);
    return { path: file.path, text: file.text };
  }

  dataURL(at: Location, value: string, types: readonly string[]) {
    const url = value.trim();
    if (/^data:/i.test(url)) {
      // Inline data is already charged to its enclosing CSS or HTML source.
      if (at.path === 'index.html') this.reserve(at.path, url.length);
      validateDataURL(at, url, types);
      return url;
    }
    const file = this.reference(at, url);
    if (!types.some((type) => file.mediaType.startsWith(type)))
      unsupported(at, 'Unexpected media type at ' + file.path + '.');
    const prefix = 'data:' + file.mediaType + ';base64,';
    this.reserve(file.path, prefix.length + 4 * Math.ceil(file.bytes.length / 3));
    let embedded = this.embedded.get(file.path);
    if (!embedded) {
      embedded = prefix + base64(file.bytes);
      this.embedded.set(file.path, embedded);
    }
    return embedded;
  }
}
