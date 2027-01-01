import { KNOWLEDGE_REFERENCE_LIMIT } from './knowledge-model.ts';

/**
 * The directory visits the terminal first, then aliases in UUID order. Within a
 * later window only the first readable original may supply a document. Count
 * skipped rows toward progress, but never consume a partially checked row.
 */
export async function selectLinkedSubjectPages<Row extends { subject_ids: readonly (string | null)[] | null }>(
  candidates: readonly Row[],
  terminal: string,
  after: string | undefined,
  admittedEarlier: (aliases: string[]) => Promise<ReadonlySet<string>>,
) {
  if (!after) return { rows: candidates, examined: candidates.length };
  const aliases = new Set<string>();
  const eligible: Row[] = [];
  let examined = 0;
  for (const row of candidates) {
    const links = row.subject_ids ?? [];
    // The terminal was already admitted by the caller. Its UUID can sort after every alias.
    if (!links.includes(terminal)) {
      const earlier = new Set(links.filter((id): id is string => id !== null && id <= after && !aliases.has(id)));
      if (aliases.size + earlier.size > KNOWLEDGE_REFERENCE_LIMIT) break;
      for (const id of earlier) aliases.add(id);
      eligible.push(row);
    }
    examined++;
  }
  if (!aliases.size) return { rows: eligible, examined };
  const admitted = await admittedEarlier([...aliases]);
  const rows = eligible.filter((row) => !row.subject_ids?.some((id) => id !== null && admitted.has(id)));
  return { rows, examined };
}
