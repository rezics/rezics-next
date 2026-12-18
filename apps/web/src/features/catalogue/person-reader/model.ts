import { encyclopediaProperty } from '../encyclopedia-sections';
import type { SubjectRead } from '@rezics/client';
import { pageDocumentReferences, pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { peopleBiographyRequested } from '../people-biography';

export type PersonDefinitions = Pick<Release, 'types' | 'properties'>;
export type PersonStatement = SubjectRead['subject']['statements'][string][number];
export type PersonField = {
  id: string;
  label: ReturnType<typeof pickText>;
  facts: PersonStatement[];
  more: boolean;
  presentable: boolean;
  admitted: boolean;
};
export type PersonGroup = {
  kind: keyof typeof peopleBiographyRequested;
  fields: PersonField[];
  more: boolean;
};
export const personBounds = { fields: 15, facts: 20, qualifiers: 32, references: 32, parts: 32 };

/** The same native selection is used by the compact profile and its local continuation. */
export function profileFieldFacts(release: PersonDefinitions, read: SubjectRead, id: string, locale: string) {
  if (!release.types[read.subject.type]?.properties.includes(id) || !release.properties[id]) return [];
  const all = read.subject.statements[id] ?? [];
  const rank = all.some((row) => row.rank === 'preferred') ? 'preferred' : 'normal';
  const rows = all.filter((row) => row.rank === rank);
  if (release.properties[id]?.datatype !== 'document') return rows;
  const selected = pageDocumentReferences(read.subject, [id], locale)[0]?.candidate;
  return selected ? rows.filter((row) => row.id === selected) : [];
}

/** Explicit profile scalar fields; occupations never come from directed credit roles. */
export function personScalarFields(release: PersonDefinitions, read: SubjectRead) {
  return [
    ...new Set([
      'schema:alternateName',
      'wdt:P1559',
      'schema:birthDate',
      'schema:deathDate',
      'schema:gender',
      'schema:height',
      'schema:weight',
      'schema:url',
      'schema:sameAs',
      ...(release.types[read.subject.type]?.properties ?? []).filter(
        (id) => release.properties[id]?.datatype === 'external-id',
      ),
    ]),
  ];
}

/** Select current native rank and document language once for each displayed field. */
export function profileFields(
  release: PersonDefinitions,
  read: SubjectRead,
  ids: readonly string[],
  locale: string,
): PersonField[] {
  const admitted = release.types[read.subject.type]?.properties ?? [];
  return ids
    .filter((id) => admitted.includes(id) && release.properties[id])
    .slice(0, personBounds.fields)
    .map((id) => {
      const facts = profileFieldFacts(release, read, id, locale);
      return {
        id,
        label: pickText(release.properties[id]?.labels ?? {}, locale),
        presentable: true,
        admitted: true,
        facts: facts.slice(0, personBounds.facts),
        more: facts.length > personBounds.facts,
      };
    });
}

/** Requested biography fields stay named even when this release does not admit them. Credits never supply occupation facts. */
export function personGroups(release: PersonDefinitions, read: SubjectRead, locale: string): PersonGroup[] {
  if (read.subject.type !== 'schema:Person') return [];
  const admitted = release.types[read.subject.type]?.properties ?? [];
  const kinds: PersonGroup['kind'][] = ['biography', 'occupations', 'languages'];
  return kinds.map((kind) => {
    const requested: readonly string[] = peopleBiographyRequested[kind];
    const extra =
      kind === 'biography'
        ? admitted.filter((id) => !encyclopediaProperty(id) && release.properties[id]?.datatype === 'document')
        : [];
    const ids = [...new Set([...requested, ...extra])];
    const supported = ids.filter((id) => admitted.includes(id) && release.properties[id]);
    return {
      kind,
      more: supported.length > personBounds.fields,
      fields: ids.slice(0, personBounds.fields).map((id) => {
        const definition = admitted.includes(id) ? release.properties[id] : undefined;
        if (!definition) {
          return {
            id,
            label: pickText(release.properties[id]?.labels ?? {}, locale),
            presentable: false,
            admitted: false,
            facts: [],
            more: false,
          };
        }
        const [field] = profileFields(release, read, [id], locale);
        return {
          ...field!,
          presentable:
            field!.id === 'wdt:P106' || definition.datatype === (kind === 'biography' ? 'document' : 'wikibase-item'),
        };
      }),
    };
  });
}

export function personEvidenceFits(statement: PersonStatement): boolean {
  return (
    statement.qualifiers.length <= personBounds.qualifiers &&
    statement.references.length <= personBounds.references &&
    statement.references.every((reference) => reference.parts.length <= personBounds.parts)
  );
}

/** Current identifiers describe this read; retained inverse credits cannot supply a missing identifier. */
export function personCrossSourceIdentity(read: SubjectRead): 'current' | 'unconfirmed' | 'conflicting' {
  const providers = [
    ['wdt:P6298', /^[1-9][0-9]*$(?![\s\S])/],
    ['wdt:P3180', /^s[1-9][0-9]*$(?![\s\S])/],
  ] as const;
  let missing = read.subject.type !== 'schema:Person';
  for (const [property, syntax] of providers) {
    const selected = (read.subject.statements[property] ?? []).filter((statement) => statement.rank !== 'deprecated');
    if (selected.some((statement) => statement.value.type !== 'value' || typeof statement.value.content !== 'string'))
      return 'conflicting';
    const values = new Set(
      selected.flatMap((statement) =>
        statement.value.type === 'value' && typeof statement.value.content === 'string'
          ? [statement.value.content]
          : [],
      ),
    );
    if (values.size > 1) return 'conflicting';
    if (values.size === 0 || !syntax.test([...values][0]!)) missing = true;
  }
  return missing ? 'unconfirmed' : 'current';
}
