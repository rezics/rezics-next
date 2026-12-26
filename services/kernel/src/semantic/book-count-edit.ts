import type { Pool } from 'pg';
import {
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandEvent,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import type { AccessCheck } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { StaleRevisionAuthorshipError } from './authorship.ts';
import {
  checkMaintenanceInput,
  MAINTAIN_WORD_COUNT,
  requireMaintenanceOwner,
  requireManagedSelection,
  type WordCountMaintenance,
} from './book-count-maintenance.ts';
import { recordGlobalSelection } from './candidate-adoption.ts';
import { checkAuthoredValues } from './candidate-authored.ts';
import { appendEditorialRevision, retryEditorialUniqueness } from './candidate-command.ts';
import type { EditorialWriteOptions } from './candidate-contract.ts';
import { appendProposal } from './candidate-proposal.ts';
import { SubjectNotFoundError } from './contract/subject-errors.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL } from './contract/subject-values.ts';
import type { DefinitionReleaseSelection } from './definition-release-read.ts';
import { readCandidateDisclosure } from './disclosure.ts';
import { SUBJECT_ADOPTED, SUBJECT_REVISED } from './events.ts';
import { withoutFencedEntries } from './fences.ts';
import { SubjectInputError } from './item.ts';
import { beginSemanticRecordSourceSet, sealSemanticRecordSourceSet } from './record-source-set.ts';
import { expandSlot, insertAcceptance, insertAdoption, resolveSlot, slotId, type Adoption } from './slots.ts';
import { recordSubjectPageDiff, subjectPageSlot } from './subject-page-publication-native.ts';
import readOwners from './candidates-read-owners.sql';
import readState from './terms-read-state.sql';

export const EDIT_BOOK_COUNT = 'subject.edit_count';
export const BOOK_COUNTS = ['rezics:characterCount', 'schema:wordCount', 'rezics:chapterCount'] as const;
export class StaleBookCountError extends Error {}

type CountEdit = {
  property: (typeof BOOK_COUNTS)[number];
  expectedCandidate: string | null;
  statement: unknown;
};

type CountTarget = EditorialWriteOptions & {
  routeKey: Uint8Array;
  release: DefinitionReleaseSelection;
  prepareSubject: () => Promise<AccessCheck>;
};
type CountCommand = CountTarget & { input: CountEdit } & (
  | { nextRevision: number; maintenance?: never }
  | { maintenance: WordCountMaintenance; nextRevision?: never }
);

function countRank({ statement, property, expectedCandidate }: CountEdit) {
  if (statement === null) {
    if (expectedCandidate === null) throw new SubjectInputError([{ pointer: '/expectedCandidate', code: 'required' }]);
    return null;
  }
  const entry = statement as { property?: { id?: unknown }; value?: { type?: unknown }; rank?: unknown };
  if (entry?.property?.id !== property)
    throw new SubjectInputError([{ pointer: '/statement/property/id', code: 'unsupported' }]);
  if (entry.value?.type !== 'value')
    throw new SubjectInputError([{ pointer: '/statement/value/type', code: 'unsupported' }]);
  if (entry.rank === 'deprecated') throw new SubjectInputError([{ pointer: '/statement/rank', code: 'unsupported' }]);
  return entry.rank === 'preferred' ? 'preferred' : 'normal';
}

type CurrentCount = { revision: number; adoption: Adoption | null };
type CountValue = { subject: string; property: CountEdit['property']; candidate: string | null; revision: number };
type MaintenanceValue = CountValue & { head: number; sourceRevision: string; active: boolean };

/** A withheld selection is never an empty field. Recheck visibility before every receipt lookup. */
function countAuthorization(
  options: CountCommand,
  route: number,
  slot: string,
  observe: (value: CurrentCount) => void,
): CommandAuthorization {
  const { authorization, subject, input, release } = options;
  return {
    ...authorization,
    async prepare(attempt) {
      return { grant: await authorization.prepare?.(attempt), read: await options.prepareSubject() };
    },
    async authorize(tx, attempt, evidence) {
      const proof = evidence as { grant: unknown; read: AccessCheck };
      const mode = await authorization.authorize(tx, attempt, proof.grant);
      const state = await readState.run(tx, { route, subject_id: subject });
      if (!state?.revision || state.visibility !== 'visible' || state.redirect || !(await proof.read(tx, attempt.time)))
        throw new SubjectNotFoundError();
      if (options.maintenance) {
        if (state.type !== 'schema:Book' || state.derived) throw new SubjectNotFoundError();
        await requireMaintenanceOwner(tx, options, options.maintenance.source);
      }
      const field = release.release.properties[input.property];
      if (
        (state.type !== 'schema:Book' && state.type !== 'bf:Instance') ||
        !BOOK_COUNTS.includes(input.property) ||
        !release.release.types[state.type]?.properties.includes(input.property) ||
        field?.datatype !== 'quantity' ||
        field.minimum !== 0 ||
        field.units?.length !== 1 ||
        field.units[0] !== '1' ||
        field.multivalued ||
        field.disclosure ||
        field.relation
      )
        throw new SubjectInputError([{ pointer: '/property', code: 'unsupported' }]);
      const { adoption, expanded } = await resolveSlot(tx, subject, input.property, GLOBAL, slot);
      const selected = adoption?.selection ?? [];
      if (selected.length > 1 || (adoption && adoption.mode !== 'replace')) throw new SubjectNotFoundError();
      const candidate = selected[0]?.candidate;
      if (candidate) {
        const entry = { route, subject_id: subject, slot_id: slot, candidate_id: candidate };
        if (
          !(await readCandidateDisclosure(tx, { subject, candidate }))?.disclosed ||
          !(await withoutFencedEntries(tx, options.routeKey, [entry], 65_536)).length
        )
          throw new SubjectNotFoundError();
        // Compact assertions use the recording fact, before a candidate revision exists.
        if (!expanded) {
          const owners = await readOwners.run(tx, { route, subject_id: subject, candidate_ids: [candidate] });
          const owner = Array.isArray(owners) ? owners[0] : owners;
          if (
            !owner ||
            (owner.principal_kind === 'account' && (owner.account_state !== 'active' || owner.account_fenced !== false))
          )
            throw new SubjectNotFoundError();
        }
      }
      observe({ revision: state.revision, adoption });
      return mode;
    },
    async finalize(tx, attempt, evidence) {
      await authorization.finalize?.(tx, attempt, (evidence as { grant: unknown }).grant);
    },
  };
}

async function writeCount(
  tx: CommandTransaction,
  transactionId: string,
  options: CountCommand,
  slot: string,
  current: CurrentCount,
): Promise<CommandResult<CountValue | MaintenanceValue>> {
  const { subject, input, release, routeKey, maintenance } = options;
  const revision = options.nextRevision ?? current.revision + 1;
  const { property, statement, expectedCandidate } = input;
  const rank = countRank(input);
  const route = routeOf(subject)!;
  const { adoption } = current;
  const previous = adoption?.selection ?? [];
  if ((previous[0]?.candidate ?? null) !== expectedCandidate) throw new StaleBookCountError();
  if (maintenance) await requireManagedSelection(tx, maintenance, options, slot, adoption);
  if (revision > 2147483647) throw new StaleBookCountError();
  // Rebuild only the server's revision declaration. Never advance the caller's expected candidate.
  if (current.revision + 1 !== revision) throw new StaleRevisionAuthorshipError();
  const sources = await beginSemanticRecordSourceSet(tx);
  const before = await subjectPageSlot(tx, subject, property, slot, release.release, routeKey);
  if (expectedCandidate && !before.get(`fact:${expectedCandidate}`)?.state.shown) throw new SubjectNotFoundError();
  const events: CommandEvent[] = [];
  const selection: Adoption['selection'] = [];
  if (rank === null) {
    // Stopping records the same selection under a new editorial head. A manual clear selects nothing.
    if (maintenance?.action === 'stop') selection.push(...previous);
    await expandSlot(tx, subject, property, transactionId, slot, false);
    await appendEditorialRevision(tx, {
      subject,
      route,
      revision,
      baseDigest: release.baseDigest ?? release.digest,
      kind: 'adopt',
      transactionId,
    });
    events.push({ type: SUBJECT_REVISED, subject, data: { id: subject, revision, kind: 'adopt' } });
  } else {
    const proposal = await appendProposal(tx, transactionId, {
      subject,
      statement,
      release,
      routeKey,
      expectedRevision: revision,
      ...(maintenance && { source: maintenance.source }),
    });
    const { candidate } = proposal.value;
    events.push(...proposal.events);
    const head = await insertAcceptance(tx, subject, candidate, GLOBAL, null, 'accept', revision, slot);
    events.push({
      type: 'com.rezics.statement.accepted.v1',
      subject,
      data: { candidate, context: GLOBAL, revision, head },
    });
    selection.push({ candidate, rank });
  }
  const head = await insertAdoption(
    tx,
    subject,
    property,
    GLOBAL,
    adoption?.head ?? null,
    'replace',
    selection,
    revision,
    slot,
  );
  await recordGlobalSelection(tx, { subject, property, slot, relation: false, previous, selection });
  // A direct assertion keeps its real proposal revision. Signal the selection separately for card publication.
  if (selection.length)
    events.push({
      type: SUBJECT_ADOPTED,
      subject,
      data: { context: GLOBAL, property, mode: 'replace', revision, head },
    });
  const after = await subjectPageSlot(tx, subject, property, slot, release.release, routeKey);
  await recordSubjectPageDiff(tx, subject, transactionId, before, after, events);
  await sealSemanticRecordSourceSet(tx, sources);
  await declareCommandHistory(tx, maintenance ? MAINTAIN_WORD_COUNT : EDIT_BOOK_COUNT, {
    response: { artifactType: 'command-receipt/v1', accounts: [] },
    events: events.map(() => ({ artifactType: 'outbox-event/v1', accounts: [] })),
  });
  const value = { subject, property, candidate: selection[0]?.candidate ?? null, revision };
  return {
    value: maintenance
      ? { ...value, head, sourceRevision: maintenance.source.record_revision, active: maintenance.action !== 'stop' }
      : value,
    events,
  };
}

export function editBookCount(pool: Pool, options: CountTarget & { input: CountEdit; nextRevision: number }) {
  return runCountCommand(pool, options);
}

export async function maintainWordCount(pool: Pool, options: CountTarget & { maintenance: WordCountMaintenance }) {
  const { maintenance } = options;
  checkMaintenanceInput(maintenance);
  const result = await runCountCommand(pool, {
    ...options,
    input: {
      property: 'schema:wordCount',
      expectedCandidate: maintenance.expected?.candidate ?? null,
      statement: maintenance.statement,
    },
  });
  const { value } = result;
  if (!('head' in value) || !value.candidate) throw new Error('Invalid word count receipt');
  return { ...result, value: { ...value, candidate: value.candidate, property: 'schema:wordCount' as const } };
}

async function runCountCommand(pool: Pool, options: CountCommand) {
  const route = routeOf(options.subject);
  if (route === null) throw new SubjectNotFoundError();
  const slot = slotId(options.subject, options.input.property);
  checkAuthoredValues(options.input.statement, options.release.release);
  let current: CurrentCount | undefined;
  const result = await runCommand(
    pool,
    {
      partition: partitionOf(route),
      deadline: options.deadline,
      clock: options.clock,
      ...principalCommandIdentity(options.actor),
      receipt: {
        kind: options.maintenance ? MAINTAIN_WORD_COUNT : EDIT_BOOK_COUNT,
        key: options.idempotencyKey,
        digest: options.digest,
      },
      authorization: countAuthorization(options, route, slot, (snapshot) => {
        current = snapshot;
      }),
    },
    async (tx, { transactionId }) => {
      try {
        if (!current) throw new SubjectNotFoundError();
        return await writeCount(tx, transactionId, options, slot, current);
      } catch (error) {
        retryEditorialUniqueness(error);
        throw error;
      }
    },
  );
  return {
    value: result.value,
    component: { partition: result.partition, epoch: result.epoch, position: result.position },
  };
}
