import { softwareReleaseType } from '../../features/catalogue/software-releases/model';
import type { FakeRoute } from '../fake-modules';

const id = (n: number) => '0193e111-0000-7000-8000-' + String(n).padStart(12, '0');
export const notebooks = [
  ['Sandpiper', 'Offline notes with photo attachments on Android.'],
  ['Sky Ledger', 'Offline notes for survey crews. Linux export is no longer supported.'],
  ['Sky Ledger', 'Offline notes for iOS.'],
  ['Coast', 'Offline notes and trail markers.'],
  ['Cloudberry', 'Offline notes for botanists.'],
  ['Shoreline', 'Link offline notes to audio clips.'],
  ['Lantern', 'Index offline notes by date.'],
  ['Lark', 'Read offline notes in a browser.'],
  ['Birch', 'Offline notes with map pins and Markdown export for Linux.'],
  ['Tern', 'Collaborative offline notes.'],
].map(([name, description], index) => ({
  id: id(index),
  label: name + ' Desktop',
  version: index === 1 ? '1.8' : index === 2 ? '2.1' : '3.' + index + '.0',
  application: { id: id(100 + index), label: name! },
  date: '2026-10-03',
  description: description!,
  listed: index === 0 || index === 8,
  sparse: index === 9,
  serial: 600 + index * 5,
}));

const cursor = 'notebooks+/more=8';
let interrupt = false;
export function interruptNextPage(value: boolean) {
  interrupt = value;
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const query = (await request.json()) as { limit?: number; text?: string; cursor?: string; filter?: unknown };
      if (query.limit !== 8 || !JSON.stringify(query.filter ?? {}).includes(softwareReleaseType)) return;
      const listed = JSON.stringify(query.filter).includes('rezics:distributedOn');
      if (query.cursor && query.cursor !== cursor) return { status: 409, code: 'search_restart_required' };
      if (query.cursor && interrupt) {
        interrupt = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      const term = (query.text ?? '').toLowerCase();
      const rows = notebooks.filter(
        (row) => (!listed || row.listed) && (row.label + ' ' + row.description).toLowerCase().includes(term),
      );
      const start = query.cursor ? 8 : 0;
      return {
        status: 200,
        subjects: rows.slice(start, start + 8).map((row) => ({
          id: row.id,
          type: softwareReleaseType,
          labels: { en: row.label },
          descriptions: { en: row.description },
          summary: null,
        })),
        next: rows.length > start + 8 ? cursor : null,
        as_of: '2026-11-19T00:00:00Z',
        freshness: { state: 'current' },
      };
    },
  },
];
