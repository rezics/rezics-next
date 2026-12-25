import type { FakeRoute } from '../fake-modules';
import record from '../recorded/subject.json';

let enabled = false;
export function prepareHistoryRecording() {
  enabled = true;
  return () => {
    enabled = false;
  };
}
const subject = record.subject;
const route = '/v1/subjects/' + subject.id + '/revisions';
const date = subject.statements['schema:datePublished'][0]!;
const revision = (number: number) => ({
  revision: number,
  kind:
    number === 1 ? 'create' : number === 23 ? 'propose' : number === 24 ? 'accept' : number === 25 ? 'adopt' : 'terms',
  release: subject.release,
});
const proposal = {
  candidate: date.id,
  property: date.property.id,
  context: subject.context,
  reading: { selected: true, rank: 'normal', decision: { head: 1, verdict: 'accept', revision: 24 } },
};
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: route,
    story: ({ request }) => {
      if (!enabled) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor && cursor !== 'older-entries') return { status: 400 };
      return {
        status: 200,
        revisions: Array.from({ length: cursor ? 5 : 20 }, (_, i) => ({
          ...revision((cursor ? 5 : 25) - i),
          source: null,
        })),
        next: cursor ? null : 'older-entries',
      };
    },
  },
  {
    method: 'GET',
    path: new RegExp('^' + route + '/[0-9]+$'),
    story: ({ request }) => {
      if (!enabled) return;
      const number = Number(new URL(request.url).pathname.split('/').at(-1));
      if (number < 1 || number > 25) return { status: 404 };
      const change =
        number === 25
          ? {
              kind: 'adoption',
              context: subject.context,
              property: date.property.id,
              mode: 'replace',
              head: 1,
              selection: [{ candidate: date.id, rank: 'normal' }],
            }
          : number === 24
            ? { kind: 'decision', ...proposal, head: 1, verdict: 'accept' }
            : number === 23
              ? { kind: 'candidate', ...proposal }
              : number === 1
                ? { kind: 'record' }
                : {
                    kind: 'terms',
                    fields: [{ field: number % 2 ? 'labels' : 'descriptions', languages: [number % 3 ? 'fr' : 'ja'] }],
                  };
      return { status: 200, subject: subject.id, revision: revision(number), change };
    },
  },
];
