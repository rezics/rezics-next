import { manuscriptChanges } from './manuscript-changes.ts';

self.onmessage = ({ data }: MessageEvent<{ edits: string; external: string }>) => {
  self.postMessage(manuscriptChanges(data.edits, data.external));
};
