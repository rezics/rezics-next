import type { CommandTransaction } from '../command/command.ts';
import type { ContentImportedFieldGroup as ImportedFieldGroup } from './contract/domain-ports.ts';
import { readFences } from '../content/source-fences.ts';
import { readRelease } from './definition-release-read.ts';
import { readSubjectPageLabel, readSubjectPageSlots } from './subject-page-publication-native.ts';
import {
  readSubjectPageOwnerTime,
  type ComponentKey,
  type ComponentTransition,
  type EvidenceTime,
  type SubjectKey,
} from './subject-page-publication-store.ts';
import descriptive from './subject-page-publication-phase-descriptive.sql';
import relations from './subject-page-publication-phase-relations.sql';
import evidence from './subject-page-publication-phase-evidence.sql';
import subjectRelease from './subject-page-publication-phase-release.sql';
import locate from './moderation-read-live-candidate.sql';
const ZERO = '00000000-0000-0000-0000-000000000000';
function rows<T>(value: T | T[] | null): T[] {
  return value === null ? [] : Array.isArray(value) ? value : [value];
}
export async function readSubjectPageNativeWindow(
  tx: CommandTransaction,
  input: {
    subject: SubjectKey;
    phase: 'descriptive' | 'relations' | 'evidence';
    after: string[];
    limit: number;
    sentinel: boolean;
  },
) {
  if (!Number.isInteger(input.limit) || input.limit < 0 || input.limit > 32)
    throw new RangeError('Native source budget exceeds 32');
  const params = {
    route: input.subject.route,
    subject_id: input.subject.id,
    limit: input.limit + Number(input.sentinel),
  };
  if (input.phase === 'evidence') {
    const found = rows(await evidence.run(tx, { ...params, after_id: input.after[0] ?? ZERO }));
    return {
      keys: found.slice(0, input.limit).map((row) => ({
        sourceKey: [row.candidate_id],
        candidateSlot: { property: row.property, slot: row.slot_id },
        component: {
          kind: (row.relation
            ? 'relation'
            : row.property === 'schema:image'
              ? 'cover'
              : 'fact') as ComponentKey['kind'],
          key: row.candidate_id,
        },
      })),
      hasMore: found.length > input.limit,
    };
  }
  const found = rows(
    await (input.phase === 'descriptive' ? descriptive : relations).run(tx, {
      ...params,
      after_slot: input.after[0] ?? ZERO,
      after_seq: Number(input.after[1] ?? 0),
    }),
  );
  return {
    keys: found.slice(0, input.limit).map((row) => ({
      // View metadata is nullable to the compiler; the underlying fact key is NOT NULL.
      sourceKey: [row.slot_id!, String(row.log_seq)],
      component: {
        kind: (row.kind === 'label'
          ? 'label'
          : input.phase === 'relations'
            ? 'relation'
            : row.property === 'schema:image'
              ? 'cover'
              : 'fact') as ComponentKey['kind'],
        key: row.kind === 'label' ? row.language! : (row.statement_id ?? ''),
      },
    })),
    hasMore: found.length > input.limit,
  };
}
type NativeKey = {
  component: ComponentKey;
  candidateSlot?: { property: string; slot: string };
};
type PublicTransition = ComponentTransition & EvidenceTime;

/** Resolve a charged native page in its owning transaction, preserving key order and multiplicity. */
export function createSubjectPageComponentReader(tx: CommandTransaction, subject: SubjectKey, routeKey: Uint8Array) {
  let release: Awaited<ReturnType<typeof readRelease>> | undefined;
  return async (keys: readonly NativeKey[]): Promise<PublicTransition[]> => {
    if (keys.length > 32) throw new RangeError('Native source budget exceeds 32');
    const absent = { shown: false, digest: null };
    const results: PublicTransition[] = keys.map(({ component }) => ({
      component,
      before: absent,
      after: absent,
      dependencies: [],
      effectiveAt: null,
      evidence: 'missing',
    }));
    if (!keys.length) return results;
    if (release === undefined) {
      const releaseRow = rows(await subjectRelease.run(tx, { route: subject.route, subject_id: subject.id }))[0];
      release = releaseRow?.current_release ? await readRelease(tx, releaseRow.current_release) : null;
    }
    if (!release) return results;
    const slots: { property: string; slot: string }[] = [];
    const requests = new Map<number, number>();
    for (const [index, { component, candidateSlot }] of keys.entries()) {
      if (component.kind === 'label') {
        const current = await readSubjectPageLabel(tx, subject, component.key, routeKey);
        if (current) {
          results[index]!.after = current.state;
          results[index]!.dependencies = current.dependencies;
          await readOwnerEvidence(tx, results[index]!);
        }
        continue;
      }
      if (!component.key) continue;
      // Only native evidence has a unique candidate row in this snapshot.
      // Historical fact and replay addresses always need the live locator.
      let address = candidateSlot;
      if (!address) {
        const located = rows(
          await locate.run(tx, {
            route: subject.route,
            subject_id: subject.id,
            candidate_id: component.key,
          }),
        )[0];
        if (!located) continue;
        address = { property: located.property!, slot: located.slot_id! };
      }
      const previous = slots.findIndex((s) => s.property === address.property && s.slot === address.slot);
      requests.set(index, previous === -1 ? slots.push(address) - 1 : previous);
    }
    const views = await readSubjectPageSlots(tx, subject.id, slots, release, routeKey);
    for (const [index, slot] of requests) {
      const result = results[index]!;
      const current = views[slot]!.get(`${result.component.kind}:${result.component.key}`);
      if (!current) continue;
      result.after = current.state;
      result.dependencies = current.dependencies;
      await readOwnerEvidence(tx, result);
    }
    return results;
  };
}

async function readOwnerEvidence(tx: CommandTransaction, result: PublicTransition) {
  for (const owner of result.dependencies) {
    let time = await readSubjectPageOwnerTime(tx, owner);
    if (owner.kind === 'source-fence') {
      const [route, source, external_id, field_group] = JSON.parse(owner.key) as [
        number,
        string,
        string,
        ImportedFieldGroup,
      ];
      const fence = (await readFences(tx, [{ route, source, external_id, field_group }]))[0];
      if (fence?.takenDown && fence.takenDownAt && fence.takedownId)
        time = { effectiveAt: fence.takenDownAt, evidence: 'known' };
    }
    if (time.effectiveAt && (!result.effectiveAt || Date.parse(time.effectiveAt) > Date.parse(result.effectiveAt))) {
      result.effectiveAt = time.effectiveAt;
      result.evidence = 'known';
    }
  }
}
