import type { KernelClient, SubjectRead, SubjectReadQuery } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { GameSlot } from '../game-content-visit';
import { gameUuid } from '../game-profile';
import { encodedBytes } from '../release-fidelity/encoding';
import { selectedStatements } from '../release-fidelity/model';
import type { GameStatement } from './model';
import { gameSources } from './external';
import { packageRequirement, readGameContent, versionRequirements } from './contents';

export type PackageAddress = GameSlot & { id: string; context: string };
const packageFields = ['rezics:versionLabel', 'rezics:packageKind', 'schema:inLanguage'] as const;

function evidence(row: GameStatement) {
  return { statement: row.id, revision: row.rezics.revision, sources: gameSources(row).map((url) => url.href) };
}

function packageFacts({ subject, related }: SubjectRead, base: string, locale: string) {
  const fields = packageFields.map((property) => {
    const selected = selectedStatements(subject.statements[property]);
    const values =
      subject.resolution?.[property] !== undefined
        ? []
        : selected.flatMap((row) => {
            if (
              row.property.id !== property ||
              row.property.data_type !== 'string' ||
              row.rezics.release !== subject.release ||
              row.qualifiers.length ||
              row.value.type !== 'value' ||
              typeof row.value.content !== 'string' ||
              !row.value.content.trim()
            )
              return [];
            return [{ value: row.value.content, ...evidence(row) }];
          });
    return { property, values };
  });
  // Only the visible direct preview. Other prerequisites may exist beyond this Subject response.
  let unavailable = false;
  const others = (subject.statements[packageRequirement] ?? []).flatMap((row) => {
    const target = row.value.type === 'value' ? row.value.content : undefined;
    if (
      typeof target !== 'string' ||
      !gameUuid.test(target) ||
      target === base ||
      target === subject.id ||
      !gameUuid.test(row.id) ||
      !Number.isSafeInteger(row.rezics.revision) ||
      row.rezics.revision < 1 ||
      row.property.id !== packageRequirement ||
      row.property.data_type !== 'wikibase-item' ||
      row.rezics.release !== subject.release ||
      (row.rank !== 'normal' && row.rank !== 'preferred')
    )
      return [];
    const versions = versionRequirements(row.qualifiers);
    if (!versions) return [];
    const entry = related[target];
    const label = pickText(entry?.labels ?? {}, locale);
    if (!entry?.type || entry.redirect !== undefined || !label.text.trim()) {
      unavailable = true;
      return [];
    }
    return [{ target, type: entry.type, label, versions, ...evidence(row) }];
  });
  return { fields, others, unavailable };
}

/** A return address or earlier page supplies only intent. Recheck the exact inverse occurrence before reading its holder. */
export async function readPackageChoice(client: KernelClient, address: PackageAddress, locale: string) {
  const { id, context, cursor, holder, statement } = address;
  const page = await readGameContent(client, { id, context, group: 'packages', ...(cursor ? { cursor } : {}) }, locale);
  if (!page.ok) return null;
  const row = page.rows.find((item) => item.summary?.id === holder && item.statement === statement);
  if (!row?.summary?.label || !row.requirement) return null;
  const response = await client.subjects({ id: holder }).get({
    query: { context, language: locale } as SubjectReadQuery,
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (response.status !== 200 || !response.data || encodedBytes(response.data) > 2 * 1024 * 1024) return null;
  const read = response.data as SubjectRead;
  const subject = read.subject;
  if (
    subject.id !== holder ||
    subject.context !== context ||
    subject.type !== row.summary.type ||
    subject.release !== row.requirement.digest ||
    subject.resolution?.[packageRequirement] !== undefined
  )
    return null;
  const preview = subject.statements[packageRequirement] ?? [];
  const fact = preview.find((entry) => entry.id === statement);
  if (fact) {
    if (
      fact.property.id !== packageRequirement ||
      fact.property.data_type !== 'wikibase-item' ||
      fact.rezics.release !== subject.release ||
      (fact.rank !== 'normal' && fact.rank !== 'preferred') ||
      fact.value.type !== 'value' ||
      fact.value.content !== id ||
      JSON.stringify(versionRequirements(fact.qualifiers)) !== JSON.stringify(row.requirement.versions)
    )
      return null;
  } else {
    // The public Subject can omit its total even for an empty preview. The exact inverse occurrence
    // can still identify this choice, but cannot supply the current citation or a version decision.
    const count = subject.relationCounts?.[packageRequirement];
    if (count !== undefined && (!Number.isSafeInteger(count) || count <= preview.length)) return null;
  }
  const result = {
    label: row.summary.label,
    type: subject.type,
    // A link projection may still carry an old citation. Only the current holder can confirm it.
    requirement: {
      digest: row.requirement.digest,
      versions: row.requirement.versions,
      fact: fact ? evidence(fact) : null,
    },
    caughtUp: page.caughtUp,
    ...packageFacts(read, id, locale),
  };
  return encodedBytes(result) <= 131072 ? result : null;
}
