import { indexHeadings, indexSections } from './outline-index.ts';

type Request = { source: string; fullPreview: boolean } | { source: string; proof: true };

self.onmessage = ({ data }: MessageEvent<Request>) => {
  self.postMessage('proof' in data ? indexSections(data.source) : indexHeadings(data.source, data.fullPreview));
};
