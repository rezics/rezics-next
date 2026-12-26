import type { FakeRoute } from '../fake-modules';
import record from '../recorded/subject.json';

let latest: 25 | 26 | undefined;
export function prepareHistoryRecording(replaced = false) {
  latest = replaced ? 26 : 25;
  return () => {
    latest = undefined;
  };
}
const subject = record.subject;
const route = '/v1/subjects/' + subject.id + '/revisions';
const date = subject.statements['schema:datePublished'][0]!;
const revision = (number: number) => ({
  revision: number,
  kind:
    number === 1 ? 'create' : number === 23 ? 'propose' : number === 24 ? 'accept' : number >= 25 ? 'adopt' : 'terms',
  release: subject.release,
});
const citation = (hash: string, url: string) => ({
  hash,
  parts: [{ property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: url } }],
});
const correction = {
  ...date,
  id: '00000000-0000-8000-8000-000000000023',
  rezics: { release: subject.release, revision: 23 },
  references: [citation('edition-record', 'https://publisher.example.test/prince/1943')],
};
// Revision 26 restores the earlier statement. Its date is identical but its evidence is different.
const restored = {
  ...date,
  references: [citation('archive-record', 'https://archive.example.test/prince/first-edition')],
};
const proposal = () => ({
  candidate: correction.id,
  property: date.property.id,
  context: subject.context,
  reading: {
    selected: latest === 25,
    rank: latest === 25 ? 'normal' : null,
    decision: { head: 1, verdict: 'accept', revision: 24 },
  },
});
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/' + subject.id,
    story: () => {
      if (!latest) return;
      return {
        ...record,
        related: { ...record.related, 'schema:url': { labels: { en: 'URL' } } },
        subject: {
          ...subject,
          revision: latest,
          statements: { ...subject.statements, [date.property.id]: [latest === 25 ? correction : restored] },
        },
      };
    },
  },
  {
    method: 'GET',
    path: route,
    story: ({ request }) => {
      if (!latest) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor && cursor !== 'older-entries') return { status: 400 };
      const end = cursor ? latest - 20 : latest;
      return {
        status: 200,
        revisions: Array.from({ length: cursor ? end : 20 }, (_, i) => ({
          ...revision(end - i),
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
      if (!latest) return;
      const number = Number(new URL(request.url).pathname.split('/').at(-1));
      if (number < 1 || number > latest) return { status: 404 };
      const change =
        number >= 25
          ? {
              kind: 'adoption',
              context: subject.context,
              property: date.property.id,
              mode: 'replace',
              head: number - 24,
              selection: [{ candidate: number === 25 ? correction.id : date.id, rank: 'normal' }],
            }
          : number === 24
            ? { kind: 'decision', ...proposal(), head: 1, verdict: 'accept' }
            : number === 23
              ? { kind: 'candidate', ...proposal() }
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
