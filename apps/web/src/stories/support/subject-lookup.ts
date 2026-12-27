import { musicSubjects } from '../../kernel/fake/music-showcase';
import { encyclopediaEntries } from '../../kernel/fake/reference-showcase';
import definitions from '../../kernel/recorded/definitions-release.json';
import recording from '../../kernel/recorded/search.json';
import { bookEditions } from '../../kernel/fixtures/book-showcase';
import { classicBook } from '../../kernel/fixtures/classic-books';

const { novel, film, author, concept } = encyclopediaEntries;
export function lookupFixture(
  denied = false,
  additional: readonly { id: string; type: string; labels: Record<string, string> }[] = [],
) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || url.pathname !== '/api/search/suggestions')
      return original(input, init);
    const q = url.searchParams.get('q');
    if (denied && q === recording.query) return Response.json({ code: 'forbidden' }, { status: 403 });
    const entry = ({ id, type, labels }: typeof film, year?: number) => ({
      id,
      type,
      labels,
      summary: null,
      ...(year ? { facts: { 'schema:datePublished': [{ kind: 'time', year }] } } : {}),
    });
    const classic = classicBook('dream-of-the-red-chamber');
    const more = [{ id: classic.id, labels: classic.title, type: 'schema:Book' }, bookEditions[0]!, bookEditions[2]!];
    const subjects = [
      ...additional.map((item) => ({ ...item, summary: null })),
      entry(novel, 1965),
      entry(film, 1984),
      entry(author),
      entry(concept),
      ...more.map(({ id, labels, type }) => ({ id, labels, type, summary: null })),
      ...recording.subjects.map(({ id, labels, type }) => ({ id, labels, type, summary: null })),
    ].filter(
      (item) => q && Object.values(item.labels).some((label) => label.toLowerCase().includes(q.trim().toLowerCase())),
    );
    return Response.json({
      as_of: recording.as_of,
      subjects,
      types: {
        'bf:Instance': definitions.release.types['bf:Instance'].labels,
        'schema:Book': definitions.release.types['schema:Book'].labels,
        'schema:Movie': definitions.release.types['schema:Movie'].labels,
        'schema:MusicAlbum': definitions.release.types['schema:MusicAlbum'].labels,
        'schema:MusicComposition': definitions.release.types['schema:MusicComposition'].labels,
        'schema:MusicEvent': definitions.release.types['schema:MusicEvent'].labels,
        'schema:MusicRecording': definitions.release.types['schema:MusicRecording'].labels,
        'schema:Person': definitions.release.types['schema:Person'].labels,
        'skos:Concept': definitions.release.types['skos:Concept'].labels,
      },
    });
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

export function musicLookup() {
  const { album, event, composition, recording } = musicSubjects;
  return lookupFixture(
    false,
    [album, event, composition, recording].map(({ id, type, labels }) => ({ id, type, labels })),
  );
}
