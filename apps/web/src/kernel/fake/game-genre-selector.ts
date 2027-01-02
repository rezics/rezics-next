import { readNativeCalendarDate, type GameGenreFilter } from '@rezics/filter';
import type { Fixtures } from '../fake';
import { storyVisualNovelGenreId } from '../story-subjects';

type Subject = Fixtures['subjects'][number];

export function selected(row: Subject, property: string) {
  const statements = row.statements[property] ?? [];
  const rank = statements.some((statement) => statement.rank === 'preferred') ? 'preferred' : 'normal';
  return statements.filter((statement) => statement.rank === rank);
}

export function releaseDateFacts(row: Subject) {
  return selected(row, 'schema:datePublished')
    .flatMap(({ value }) => {
      const date = value.type === 'value' && readNativeCalendarDate(value.content);
      return date ? [{ kind: 'time' as const, ...date }] : [];
    })
    .slice(0, 3);
}

/** Only selected values on this fixture's visible subjects can prove membership. */
export function visualNovelSubjects({ subjects }: Fixtures, selector: GameGenreFilter): Subject[] {
  if (!subjects.some((row) => row.id === storyVisualNovelGenreId && row.type === 'skos:Concept')) return [];
  const works = subjects.filter(
    (row) =>
      row.type === 'schema:VideoGame' &&
      selected(row, 'schema:genre').some(
        ({ value }) => value.type === 'value' && value.content === storyVisualNovelGenreId,
      ),
  );
  if (selector === 'all') return works;
  const games = new Set<string>(works.map(({ id }) => id));
  return subjects.filter(
    (row) =>
      row.type === 'wd:Q20631656' &&
      selected(row, 'schema:exampleOfWork').some(
        ({ value }) => value.type === 'value' && typeof value.content === 'string' && games.has(value.content),
      ) &&
      (selector === 'releases' ||
        selected(row, 'schema:datePublished').some(
          ({ value }) => value.type === 'value' && (readNativeCalendarDate(value.content)?.year ?? Infinity) < 2000,
        )),
  );
}
