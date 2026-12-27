import { indexHeadings } from './outline-index.ts';

self.onmessage = ({ data }: MessageEvent<{ source: string; fullPreview: boolean }>) => {
  self.postMessage(indexHeadings(data.source, data.fullPreview));
};
