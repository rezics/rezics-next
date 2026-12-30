import { videoTime } from '../links';

export type Capture = {
  time: number;
  stamp: string;
  width: number;
  height: number;
  filename: string;
  png: Blob;
  thumbnail: string;
};

export function fileStem(title: string) {
  const safe = title
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
    .replaceAll(' ', '-');
  return Array.from(safe).slice(0, 48).join('') || 'REZICS';
}

/** Sample synchronously at activation. The thumbnail and PNG must come from the same decoded frame. */
export async function captureFrame(video: HTMLVideoElement, title: string, id: number): Promise<Capture> {
  const { videoWidth: width, videoHeight: height, currentTime: time } = video;
  if (video.error || video.seeking || video.readyState < 2 || !width || !height || width * height > 8192 * 4320)
    throw new Error('No drawable frame');
  const canvas = document.createElement('canvas');
  const thumbnail = document.createElement('canvas');
  try {
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(video, 0, 0, width, height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png?.size || png.type !== 'image/png') throw new Error('PNG unavailable');

    // Avoid keeping a gallery of decoded full-resolution bitmaps alive.
    const ratio = Math.min(1, 224 / width, 144 / height);
    thumbnail.width = Math.max(1, Math.round(width * ratio));
    thumbnail.height = Math.max(1, Math.round(height * ratio));
    const preview = thumbnail.getContext('2d');
    if (!preview) throw new Error('Thumbnail unavailable');
    preview.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
    const stamp = videoTime(Math.round(time * 1000));
    return {
      time,
      stamp,
      width,
      height,
      filename: fileStem(title) + '-' + stamp.replaceAll(':', '-') + '-' + id + '.png',
      png,
      thumbnail: thumbnail.toDataURL('image/jpeg', 0.88),
    };
  } finally {
    canvas.width = canvas.height = thumbnail.width = thumbnail.height = 0;
  }
}

/** PNGs are already compressed. Add them one at a time, only on an explicit bulk download. */
export async function captureArchive(frames: readonly Capture[], signal: AbortSignal) {
  const { Zip, ZipPassThrough } = await import('fflate');
  const chunks: BlobPart[] = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    chunks.push(data);
  });
  for (const frame of frames) {
    signal.throwIfAborted();
    const entry = new ZipPassThrough(frame.filename);
    zip.add(entry);
    entry.push(new Uint8Array(await frame.png.arrayBuffer()), true);
  }
  zip.end();
  return new Blob(chunks, { type: 'application/zip' });
}
