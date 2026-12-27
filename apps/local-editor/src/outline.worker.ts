import { indexHeadings, indexSections } from './outline-index.ts';
import { planMove, type MoveRequest } from './scene-move.ts';

type Request =
  | { source: string; move: MoveRequest }
  | { source: string; fullPreview: boolean }
  | { source: string; proof: true };

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if ('move' in data) return self.postMessage(planMove(data.source, data.move));
  self.postMessage('proof' in data ? indexSections(data.source) : indexHeadings(data.source, data.fullPreview));
};
