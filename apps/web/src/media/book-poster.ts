import { rasterizePoster } from '../shell/local-download';
import { shareCardPngLimit, type ShareCardOutput } from './share-card';
import { bookPosterSize } from './share-card-projection';

async function requestPoster(url: string, signal: AbortSignal, accept: ShareCardOutput): Promise<Blob> {
  const response = await fetch(url, { mode: 'same-origin', credentials: 'omit', signal, headers: { accept } });
  if (!response.ok || response.headers.get('content-type') !== accept) throw new Error('Poster unavailable');
  return response.blob();
}

export async function bookPosterPng(url: string, signal: AbortSignal): Promise<Blob> {
  const svg = await requestPoster(url, signal, 'image/svg+xml');
  signal.throwIfAborted();
  try {
    return await rasterizePoster(svg, signal, bookPosterSize, shareCardPngLimit);
  } catch {
    // Only a local export failure warrants a fresh PNG request with its own disclosure check.
    signal.throwIfAborted();
    return requestPoster(url, signal, 'image/png');
  }
}
