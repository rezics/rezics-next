import type { CommandTransaction } from '../command/command.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { readContextDefaults, type ContextRecord } from './context.ts';
import { readRelease } from './definition-release-read.ts';
import { factDataTypes, type FactRow } from './item.ts';
import { contextLinkChanges, linkChanges, type LinkChange } from './link-changes.ts';
import { holderFacts } from './link-keys.ts';
import { effectiveGlobalSlotFactsBatch, effectiveSlotFacts } from './slots.ts';

const UNFILTERED = '00000000-0000-0000-0000-000000000000';

type Member = {
  property: string;
  context_id: string;
  slot_id: string;
  statement_id: string;
  filter_value: string;
  target: string | null;
  character_target: string | null;
  external: string | null;
  value: string;
};

/** A slot can straddle filter pages. Admit only the requested copies of its current assertions.
 * An inverse-only Character travels with the unfiltered cast member, never with a role filter.
 */
function admittedChanges(members: readonly Member[], changes: LinkChange[]) {
  const admitted = new Map(members.map((row) => [row.statement_id + '/' + row.filter_value, row]));
  const characters = new Map<string, LinkChange>();
  for (const change of changes) {
    if (change.present && change.project_outbound === false && change.target && change.filter_value === change.target)
      characters.set(change.statement, change);
  }
  const result: LinkChange[] = [];
  for (const change of changes) {
    if (!change.present || !change.project_outbound) continue;
    const row = admitted.get(change.statement + '/' + (change.filter_value ?? UNFILTERED));
    if (
      !row ||
      row.property !== change.property ||
      row.slot_id !== change.slot_id ||
      row.target !== change.target ||
      row.external !== (change.external ?? null) ||
      row.value !== change.value
    )
      continue;
    const character = row.filter_value === UNFILTERED ? characters.get(row.statement_id) : undefined;
    if ((character?.target ?? null) !== row.character_target) continue;
    result.push(change);
    if (character) result.push(character);
  }
  return result;
}

/** Read the admitted slots, their current disclosure and the holder keys in one snapshot. */
export async function restoreLinkMembers(
  client: CommandTransaction,
  subject: string,
  digest: string,
  page: readonly Member[],
) {
  const release = await readRelease(client, digest);
  if (!release) throw new Error('Subject revision release is missing');
  const identity = await holderFacts(client, subject, release);
  const metadata = { subject, release, type: identity.type, identityFacts: identity.facts };
  const defaults = new Map<string, ContextRecord['defaults']>();
  const groups = [...Map.groupBy(page, (row) => row.property + '\0' + row.slot_id).values()];
  const slots = groups.map(([row]) => ({ subject, property: row!.property, slot: row!.slot_id }));
  const views = await effectiveGlobalSlotFactsBatch(client, slots);
  const restored: LinkChange[] = [];
  for (const [index, rows] of groups.entries()) {
    const { property, slot } = slots[index]!;
    for (const [context, members] of Map.groupBy(rows, (row) => row.context_id)) {
      const statements = new Set(members.map((row) => row.statement_id));
      const requested = (fact: FactRow) => fact.statement_id !== null && statements.has(fact.statement_id);
      const global = views[index]!.facts.filter(requested);
      if (context === GLOBAL_CONTEXT) {
        const changes = linkChanges([], global, factDataTypes(release, global), metadata);
        restored.push(...admittedChanges(members, changes));
      } else {
        if (!defaults.has(context)) defaults.set(context, await readContextDefaults(client, context));
        const local = await effectiveSlotFacts(client, subject, property, context, defaults.get(context)!, slot);
        const selected = local.facts.filter(requested);
        const types = factDataTypes(release, [...global, ...selected]);
        const changes = contextLinkChanges([], [], selected, types, metadata, context, global);
        restored.push(...admittedChanges(members, changes));
      }
    }
  }
  return restored.map((change) => ({ ...change, source_key_revision: identity.revision }));
}
