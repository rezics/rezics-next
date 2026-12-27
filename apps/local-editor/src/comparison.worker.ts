import { changesSinceSave, manuscriptChanges } from './manuscript-changes.ts';

self.onmessage = ({ data }: MessageEvent<{ edits: string; external: string; saved?: string }>) => {
  const { saved, edits, external } = data;
  const aligned = saved === undefined ? null : changesSinceSave(saved, edits, external);
  self.postMessage(aligned ?? manuscriptChanges(edits, external));
};
