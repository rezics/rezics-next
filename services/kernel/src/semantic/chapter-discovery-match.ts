import {
  chapterPlacementMatch,
  sameChapterReading,
  type ChapterFacetQuery,
  type ChapterQuery,
  type ChapterSearchPage,
} from '@rezics/composition/chapter-discovery';
import { chapterSelection, publishedChapter } from '../content/chapter-discovery.ts';
import { ProblemError } from '../http/problem.ts';
import { routeOf } from '../route/route.ts';
import {
  type DiscoveryReader,
  type Locator,
  type Placement,
  appearance,
  chapterFacts,
  chapters,
  keyword,
  kind,
  placements,
  qualifiers,
  reading,
  summaries,
  value,
  withinCheckpoint,
} from './chapter-discovery-source.ts';
import type { Statement } from './item.ts';

export type Choice = ChapterSearchPage['labels'][number];
export type Field = ChapterFacetQuery['facets'][number]['property'];
export type Match = Placement & { options: Record<Field, Choice[]> };

function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}
export function contains(label: string, text?: string) {
  return !text || normalized(label).includes(normalized(text));
}

function keywordClauses(filter: ChapterQuery['filter']) {
  if (!filter) return [];
  if ('and' in filter) return filter.and;
  if ('or' in filter) return filter.or;
  return [filter];
}

function matchesSelection(query: ChapterQuery, options: Match['options'], canonical: (id: string) => string) {
  if (query.placementKinds && !options[kind].some((x) => query.placementKinds!.some((id) => canonical(id) === x.id)))
    return false;
  const { characters, filter } = query;
  if (characters) {
    const appears = (id: string) => options[appearance].some((x) => x.id === canonical(id));
    if (characters.match === 'all' && new Set(characters.ids.map(canonical)).size !== characters.ids.length)
      return false;
    if (!(characters.match === 'all' ? characters.ids.every(appears) : characters.ids.some(appears))) return false;
  }
  if (!filter) return true;
  const clauses = keywordClauses(filter);
  const has = (clause: (typeof clauses)[number]) =>
    options[keyword].some((x) => clause.statement.in.some((id) => canonical(id) === x.id));
  return 'and' in filter ? clauses.every(has) : clauses.some(has);
}

function related(facts: Map<string, Statement[]>, { row }: Placement) {
  const id = row.chapter.id;
  const direct = facts.get(id) ?? [];
  const holder = facts.get(row.placement.holder) ?? [];
  // The part qualifier and the character must belong to the same assertion.
  // A work's unscoped cast cannot establish a chapter appearance.
  const characters = (statements: Statement[], local: boolean) =>
    statements.filter((s) => {
      if (s.property.id !== appearance) return false;
      const parts = qualifiers(s, 'wdt:P518');
      return parts.includes(id) || (local && parts.length === 0);
    });
  return {
    characters: [
      ...characters(direct, true).map((statement) => ({ holder: id, statement })),
      ...characters(holder, false).map((statement) => ({ holder: row.placement.holder, statement })),
    ],
    tags: direct.filter((s) => s.property.id === keyword),
  };
}

async function linkPublication(reader: DiscoveryReader, item: Placement, facts: Map<string, Statement[]>) {
  const { scope } = reader.query;
  if (scope.kind !== 'hosted') return true;
  const exact = 'exactReading' in reader.query ? reader.query.exactReading : undefined;
  const { chapter, placement } = item.row;
  const members =
    facts.get(placement.holder)?.filter((s) => s.property.id === chapters && value(s) === chapter.id) ?? [];
  const unique = members.length === 1 && members[0]?.id === placement.statement;
  const links = (facts.get(chapter.id) ?? []).flatMap((statement) => {
    if (statement.property.id !== reading || statement.property.data_type !== 'string') return [];
    const match = chapterPlacementMatch(statement.qualifiers, { statement: placement.statement, unique });
    if (!match) return [];
    const href = value(statement);
    if (!href) return [];
    const selection = chapterSelection(href, scope);
    // Language preference must not hide a second occurrence or revision on this same placement.
    if (!selection || (exact && !sameChapterReading(selection, exact))) return [];
    const language = selection.language ? reader.query.languages.indexOf(selection.language) : -1;
    return [
      {
        href,
        selection,
        explicit: Number(match === 'explicit'),
        priority: language < 0 ? reader.query.languages.length : language,
      },
    ];
  });
  // Prefer an explicit placement, then the selected language. Storage order cannot choose a reading.
  links.sort((a, b) => b.explicit - a.explicit || a.priority - b.priority || a.href.localeCompare(b.href));
  for (const { href, selection } of links) {
    const current = await publishedChapter(reader, scope, selection);
    if (!current && exact) throw new ProblemError('not_found');
    if (!current) continue;
    item.row.hostedHref = href;
    chapter.label = { value: current.title, language: current.language ?? chapter.label.language };
    return true;
  }
  return false;
}

export async function evaluate(reader: DiscoveryReader, points: Locator[]) {
  const { query } = reader;
  const through = 'through' in query ? query.through : undefined;
  const fields = new Set<string>('facets' in query ? query.facets.map((f) => f.property) : []);
  if (query.filter) fields.add(keyword);
  if (query.characters) fields.add(appearance);
  if (query.scope.kind === 'hosted') fields.add(reading);
  const batch = await placements(reader, points);
  const rows = batch.rows.filter(({ row }) =>
    through
      ? withinCheckpoint(row, through)
      : query.scope.kind === 'hosted' || contains(row.chapter.label.value, query.text),
  );
  const facts = await chapterFacts(reader, rows, fields);
  const ids = new Set<string>();
  const candidates = rows.map((item) => {
    const { characters, tags } = related(facts, item);
    if (item.chapterKind) ids.add(item.chapterKind);
    for (const statement of [...characters.map((entry) => entry.statement), ...tags]) {
      const id = value(statement);
      if (id && routeOf(id) !== null) ids.add(id);
    }
    return { item, characters, tags };
  });
  const requestedTags = keywordClauses(query.filter).flatMap((c) => c.statement.in);
  const requestedCharacters = query.characters?.ids ?? [];
  for (const id of [...requestedTags, ...requestedCharacters, ...(query.placementKinds ?? [])])
    if (routeOf(id) !== null) ids.add(id);
  const targets = await summaries(reader, ids);
  // Canonicalize both sides after disclosure. A merged alias never counts as a second person.
  const canonical = (id: string) => targets.values.get(id)?.id ?? id;
  function choices(expected: string, ids: (string | undefined)[]) {
    const distinct = new Map<string, Choice>();
    for (const id of ids) {
      const subject = id ? targets.values.get(id) : undefined;
      if (subject?.label && (subject.type === expected || subject.types.includes(expected)))
        distinct.set(subject.id, { id: subject.id, label: subject.label });
    }
    return [...distinct.values()];
  }
  const selectedTags = new Set(requestedTags.map(canonical));
  const selectedCharacters = new Set(requestedCharacters.map(canonical));
  const matches: Match[] = [];
  for (const { item, characters, tags } of candidates) {
    const options = {
      [kind]: choices('skos:Concept', [item.chapterKind]),
      [appearance]: choices(
        'wd:Q95074',
        characters.map(({ statement }) => value(statement)),
      ),
      [keyword]: choices('skos:Concept', tags.map(value)),
    };
    if (
      !matchesSelection(query, options, canonical) ||
      !(await linkPublication(reader, item, facts)) ||
      !contains(item.row.chapter.label.value, query.text)
    )
      continue;
    const role = options[kind][0];
    // Give one exact source for each selected person. Prefer a cited statement, then the
    // chapter's own assertion. Reading a reference never establishes a shared scene.
    const matched = options[appearance].map((x) => x.id).filter((id) => selectedCharacters.has(id));
    const appearances = new Map<string, { character: string; holder: string; statement: string; cited: boolean }>();
    for (const { holder, statement } of characters) {
      const target = value(statement);
      if (!target) continue;
      const character = canonical(target);
      if (!matched.includes(character) || (through && character !== target)) continue;
      const prior = appearances.get(character);
      const cited = statement.references.some((ref) => ref.parts.length > 0);
      if (!prior || (cited && !prior.cited))
        appearances.set(character, { character, holder, statement: statement.id, cited });
    }
    if (through) {
      // A redirect or a changed label must not divulge an identity in a checkpoint recap.
      if (!requestedCharacters.every((id) => appearances.has(id))) continue;
      item.row.chapter.label = { value: '', language: 'und' };
      options[appearance] = [];
      options[kind] = [];
      options[keyword] = [];
    }
    item.row.matched = {
      ...(role && !through ? { placementKind: role.id } : {}),
      tags: options[keyword].map((x) => x.id).filter((id) => selectedTags.has(id)),
      characters: matched,
      ...(appearances.size ? { appearances: [...appearances.values()] } : {}),
    };
    matches.push({ ...item, options });
    if ('exactReading' in query && query.exactReading) break;
  }
  await targets.verify();
  await batch.verify();
  return matches;
}
