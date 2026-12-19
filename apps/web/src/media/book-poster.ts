import { bookPosterSize, shareCardPngLimit, type ShareCardOutput } from './share-card';

async function requestPoster(url: string, signal: AbortSignal, accept: ShareCardOutput): Promise<Blob> {
  const response = await fetch(url, { mode: 'same-origin', credentials: 'omit', signal, headers: { accept } });
  if (!response.ok || response.headers.get('content-type') !== accept) throw new Error('Poster unavailable');
  return response.blob();
}

export async function bookPosterPng(url: string, signal: AbortSignal): Promise<Blob> {
  const svg = await requestPoster(url, signal, 'image/svg+xml');
  signal.throwIfAborted();
  try {
    return await rasterize(svg, signal);
  } catch {
    // Only a local export failure warrants a fresh PNG request with its own disclosure check.
    signal.throwIfAborted();
    return requestPoster(url, signal, 'image/png');
  }
}

async function rasterize(svg: Blob, signal: AbortSignal): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const image = new Image();
  const source = URL.createObjectURL(svg);
  try {
    image.src = source;
    await image.decode();
    signal.throwIfAborted();
    const { width, height } = bookPosterSize;
    if (image.naturalWidth !== width || image.naturalHeight !== height) throw new Error('Invalid poster size');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png?.size || png.type !== 'image/png' || png.size > shareCardPngLimit) throw new Error('PNG unavailable');
    return png;
  } finally {
    URL.revokeObjectURL(source);
    canvas.width = 0;
    canvas.height = 0;
  }
}
