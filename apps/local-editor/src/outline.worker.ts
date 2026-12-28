import { indexHeadings, indexSections } from '@rezics/document/markdown-outline';
import { destinationSearch, planMove, type DestinationQuery, type MoveRequest } from './scene-move.ts';

type Request =
  | { source: string; destinations: number }
  | DestinationQuery
  | { source: string; move: MoveRequest }
  | { source: string; fullPreview: boolean }
  | { source: string; proof: true };

let search: ReturnType<typeof destinationSearch>;

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if ('destinations' in data) {
    search = destinationSearch(data.source, data.destinations);
    return;
  }
  if ('query' in data) return self.postMessage(search(data));
  if ('move' in data) return self.postMessage(planMove(data.source, data.move));
  self.postMessage('proof' in data ? indexSections(data.source) : indexHeadings(data.source, data.fullPreview));
};
