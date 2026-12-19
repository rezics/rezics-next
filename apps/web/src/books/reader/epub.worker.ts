import { createTextEpub, type EpubPublication } from '@rezics/document/epub-publication';
import { hostedEpubSourceType } from './epub-format';

// One dedicated worker owns the request, decoded sources and archive for one activation.
async function exportBook(href: string) {
  const response = await fetch(href, {
    headers: { accept: hostedEpubSourceType },
    mode: 'same-origin',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) {
    globalThis.postMessage('unavailable');
    return;
  }
  if (response.headers.get('content-type')?.split(';')[0] !== hostedEpubSourceType)
    throw new Error('EPUB source unavailable');
  const publication = (await response.json()) as EpubPublication;
  if (publication.identifier !== 'urn:uuid:' + new URL(href).searchParams.get('release'))
    throw new Error('Publication changed');
  const archive = createTextEpub(publication, true);
  globalThis.postMessage(archive.buffer, { transfer: [archive.buffer] });
}

globalThis.addEventListener(
  'message',
  (event: MessageEvent<string>) => {
    void exportBook(event.data).catch(() => globalThis.postMessage(null));
  },
  { once: true },
);
