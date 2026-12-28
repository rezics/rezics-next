import type { SubjectRead } from '@rezics/client';
import { gameDestinationProperties, catalogueDestinationUrl, type Release } from '@rezics/definitions/contract';
import { gameReleaseType } from '../work-release-cards';
import { selectedStatements } from '../release-fidelity/model';
import type { GameStatement } from './model';

type Subject = SubjectRead['subject'];
const versionProperty = 'schema:softwareVersion';

/** Only properties declared on this holder can be promoted to actions. */
export function gameDestinationFields(definitions: Pick<Release, 'types' | 'properties'>, type: string) {
  const fields = definitions.types[type]?.properties;
  if (!fields || !['schema:VideoGame', 'wd:Q689445', gameReleaseType].includes(type)) return [];
  const available = (id: string, datatype: string) =>
    fields.includes(id) && definitions.properties[id]?.datatype === datatype && !definitions.properties[id]?.relation;
  const keys: string[] = gameDestinationProperties.filter((id) => available(id, 'url'));
  if (type === gameReleaseType && available(versionProperty, 'string')) keys.push(versionProperty);
  return keys;
}

// Keep gated evidence in the facts reader. No action or source preview can disclose it before reveal.
function unspoiled(statement: GameStatement) {
  return (
    Array.isArray(statement.qualifiers) &&
    statement.qualifiers.every((part) => {
      if (part?.property?.id !== 'rezics:spoilerLevel' || part.property.data_type !== 'quantity') return false;
      const value = part.value?.type === 'value' ? part.value.content : undefined;
      return (
        typeof value === 'object' &&
        value !== null &&
        'amount' in value &&
        'unit' in value &&
        value.unit === '1' &&
        typeof value.amount === 'string' &&
        /^[+-]?0(?:\.0+)?$/u.test(value.amount)
      );
    })
  );
}

export function gameSources(statement: GameStatement) {
  const addresses = new Map<string, URL>();
  for (const reference of statement.references) {
    if (!Array.isArray(reference?.parts)) continue;
    for (const part of reference.parts) {
      if (part?.property?.id !== 'schema:url' || part.property.data_type !== 'url' || part.value?.type !== 'value')
        continue;
      const source = catalogueDestinationUrl(part.value.content);
      if (source) addresses.set(source.href, source);
    }
  }
  return [...addresses.values()];
}

export function gameExternalReading(subject: Subject, fields: readonly string[]) {
  // The holder pins accepting meaning independently of the catalogue supplying the current field list.
  const digest = subject.release;
  const facts = (id: string, datatype: string) => {
    const rows = subject.statements[id];
    if (!digest || !fields.includes(id) || !Array.isArray(rows) || rows.some((row) => !row)) return [];
    // Select rank first. A concealed or unavailable preferred value never promotes a lower-ranked URL.
    const selected = selectedStatements(rows);
    if (id === versionProperty && (selected.length !== 1 || subject.resolution?.[id] !== undefined)) return [];
    return selected.flatMap((row) => {
      if (
        !row.id ||
        row.property?.id !== id ||
        row.property.data_type !== datatype ||
        row.rezics?.release !== digest ||
        row.value?.type !== 'value' ||
        typeof row.value.content !== 'string' ||
        !Array.isArray(row.references) ||
        !unspoiled(row)
      )
        return [];
      return [{ statement: row, value: row.value.content }];
    });
  };
  const published = subject.type === gameReleaseType ? facts(versionProperty, 'string')[0] : undefined;
  const version = published?.value.trim();
  const links = gameDestinationProperties.flatMap((property) =>
    facts(property, 'url').flatMap(({ statement, value }) => {
      const url = catalogueDestinationUrl(value);
      if (!url) return [];
      const citations = gameSources(statement).filter((source) => source.href !== url.href);
      return [{ property, id: statement.id, url, sources: citations }];
    }),
  );
  // Count only eligible destinations. A hidden sibling must never change a visible label.
  const counts = new Map<string, number>();
  const choices = links.map((link) => {
    const host = `${link.property} ${link.url.host}`;
    const path = host + link.url.pathname;
    const ordinal = (counts.get(path) ?? 0) + 1;
    counts.set(host, (counts.get(host) ?? 0) + 1);
    counts.set(path, ordinal);
    return { link, host, path, ordinal };
  });
  return {
    version,
    versionSources: published && version ? gameSources(published.statement) : [],
    links: choices.map(({ link, host, path, ordinal }) => ({
      ...link,
      path: counts.get(host)! > 1 ? link.url.pathname : undefined,
      ordinal: counts.get(path)! > 1 ? ordinal : undefined,
    })),
  };
}
