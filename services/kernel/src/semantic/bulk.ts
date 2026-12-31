import { declareSemanticCommandHistory, declareRevisionHistory } from './account-erasure-roles.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { runIdentityTerminalCommand } from './identity-terminal-closure-command.ts';
import { beginSemanticRecordSourceSet, sealSemanticRecordSourceSet } from './record-source-set.ts';
import { collectSemanticCandidateSource, recordSemanticDocumentSource } from './record-source-set.ts';
import readVisibleSubject from './candidates-read-adoption-subject.sql';
import { withdrawRelationCandidate } from './candidate-visibility-publication.ts';
import { readRelease } from './definition-release-read.ts';
import { subjectPageSlot, recordSubjectPageDiff } from './subject-page-publication-native.ts';
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';

import { parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import type { BatchCommand, Source } from '@rezics/definitions/bulk';
import type { Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import {
  CommandCommitUncertainError,
  CommandResultErasedError,
  CommandUnavailableError,
  noEffect,
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
  type CommandResult,
  type CommandTransaction,
} from '../command/command.ts';
import { appendImportedField } from '../content/imported-fields.ts';
import { importedTupleRouteOf } from './adapters/imported-route.ts';
import { claimMedia } from '../content/media.ts';
import { requestDigest } from '../http/request.ts';
import type { AccountActor, ReadDecisions } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { EditorialConflictError, SubjectNotFoundError } from './contract/subject-errors.ts';
import { asUniqueContention, BULK_UNIQUE_CONTENTION_CONSTRAINTS } from './candidate-command.ts';
import { writeProposal } from './candidate-proposal.ts';
import { SUBJECT_IMPORT_BOUND, SUBJECT_REVISED } from './events.ts';
import { isGameWorkAddress, verifyReviewedGameClaim } from './reviewed-game-claim.ts';
import insertReviewedGameClaim from './bulk-insert-reviewed-game-claim.sql';
import { SubjectInputError } from './item.ts';
import { redirectOf } from './subject-redirect.ts';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { writeSubject, type SubjectComponent } from './subject.ts';
import { isArtworkProperty } from './subject-artwork.ts';
import { reconcileWikiArtwork } from './wiki-storage.ts';
import updateSubjectRelease from './update-subject-release.sql';
import deleteSourceCandidate from './bulk-delete-source-candidate.sql';
import insertClaim from './bulk-insert-claim.sql';
import insertRetractRevision from './bulk-insert-retract-revision.sql';
import { touchFollowsVertices } from './selected-follows-checkpoint.ts';
import insertRetraction from './bulk-insert-retraction.sql';
import insertSourceCandidate from './bulk-insert-source-candidate.sql';
import readClaim from './bulk-read-claim.sql';
import readCompactCandidate from './bulk-read-compact-candidate.sql';
import readProposedSource from './bulk-read-proposed-source.sql';
import readSourceCandidate from './bulk-read-source-candidate.sql';

export type BulkValue =
  | { id: string; revision: number }
  | { candidate: string; revision: number }
  | { revision: number };
type Value = { status: 200 | 201; value: BulkValue };

export function batchRoute(routeKey: Uint8Array, command: BatchCommand): number | null {
  const tuple = importedTupleRouteOf()(routeKey, command.source.source, command.source.external_id);
  return command.op === 'create' ? tuple : routeOf(command.subject);
}

/** The canonical semantic statement identity excludes evidence and editorial rank. */
export function statementDigest(statement: Extract<BatchCommand, { op: 'propose' }>['statement']): string {
  return createHash('sha256')
    .update(
      canonicalize({ property: statement.property, value: statement.value, qualifiers: statement.qualifiers ?? [] })!,
    )
    .digest('hex');
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

class SourceClaimRaceError extends Error {
  constructor() {
    super('Imported source claim changed during subject creation');
    this.name = 'SourceClaimRaceError';
  }
}

function isSourceClaimRace(error: unknown): boolean {
  if (!record(error) || typeof error.code !== 'string') return false;
  return (
    error.code === '40001' ||
    error.code === '55P03' ||
    error.code === '40P01' ||
    (error.code === '23505' && error.constraint === 'external_claim_pkey')
  );
}

type DocumentNode = { attrs?: { id?: unknown }; content?: DocumentNode[] };

/** Block ids are generated per snapshot. The summary identity keeps document order, not those ids. */
function identityDocument(document: DocumentSnapshot): DocumentSnapshot {
  const clone = structuredClone(document);
  let ordinal = 0;
  const visit = (node: DocumentNode): void => {
    if (node.attrs && typeof node.attrs.id === 'string') node.attrs.id = `block-${++ordinal}`;
    for (const child of node.content ?? []) if (child && typeof child === 'object') visit(child);
  };
  visit(clone.doc);
  return clone;
}

/** A summary's source identity is the property, language, and document bytes, before content stores them. */
export function importedStatementDigest(
  statement: Extract<BatchCommand, { op: 'propose' }>['statement'],
  fieldGroup: Source['field_group'],
): string {
  if (fieldGroup === 'summary' && statement.value.type === 'value' && record(statement.value.content)) {
    const content = statement.value.content;
    if (typeof content.language === 'string' && content.document !== undefined) {
      const documentDigest = createHash('sha256')
        .update(serializeDocument(identityDocument(parseDocument(content.document))))
        .digest('hex');
      return createHash('sha256')
        .update(canonicalize({ property: statement.property, language: content.language, digest: documentDigest })!)
        .digest('hex');
    }
  }
  return statementDigest(statement);
}

/** Imported content retains the original Global formula anchor and proves same-partition custody in its native hook. */
export function guardBatchAuthorization(
  authorization: CommandAuthorization,
  command: BatchCommand,
  route: number,
  enforce: (tx: CommandTransaction) => Promise<void>,
): CommandAuthorization {
  const bound = authorization;
  return {
    action: bound.action,
    resource: bound.resource,
    denied: () => bound.denied(),
    ...(bound.prepare ? { prepare: (attempt: CommandAttempt) => bound.prepare!(attempt) } : {}),
    authorize: async (tx, attempt, proof) => {
      const mode = await bound.authorize(tx, attempt, proof);
      await enforce(tx);
      return mode;
    },
    ...(bound.finalize ? { finalize: (tx, attempt, proof) => bound.finalize!(tx, attempt, proof) } : {}),
  };
}

async function visibleSubject(tx: CommandTransaction, route: number, id: string) {
  const subject = await readVisibleSubject.run(tx, { route, subject_id: id });
  if (!subject) throw new SubjectNotFoundError();
  const redirect = await redirectOf(tx, id);
  if (redirect) throw new SubjectRedirectError(id, redirect);
  return subject;
}

export async function batchCommand(
  pool: Pool,
  options: {
    command: BatchCommand;
    route: number;
    actor: AccountActor;
    authorization: CommandAuthorization;
    release: { digest: string; release: Release };
    deadline: number;
    clock: () => Date;
    routeKey?: Uint8Array;
    gameRead?: ReadDecisions;
  },
): Promise<Value & { component: SubjectComponent }> {
  const { command, actor, route } = options;
  if (command.op === 'propose' && command.source.field_group === 'summary') {
    const value = command.statement.value;
    const content = value.type === 'value' && record(value.content) ? value.content : null;
    try {
      parseDocument(content?.document);
    } catch {
      throw new SubjectInputError([{ pointer: '/statement/value/content/document', code: 'invalid_format' }]);
    }
  }
  const partition = partitionOf(route);
  const kind = `subject.batch_${command.op}`;
  const digest = requestDigest(kind, actor, command);
  const identity = principalCommandIdentity(actor);
  const commandOptions = {
    partition,
    deadline: options.deadline,
    clock: options.clock,
    authorization: options.authorization,
    ...identity,
    receipt: { kind, key: command.key, digest },
  };
  const body = async (
    tx: CommandTransaction,
    { transactionId }: { transactionId: string },
  ): Promise<CommandResult<Value>> => {
    try {
      const resolve = async (value: BulkValue) => {
        await declareSemanticCommandHistory(tx, kind, {
          response: { artifactType: 'command-receipt/v1', accounts: [] },
          events: [],
        });
        return noEffect<Value>({ status: 200, value });
      };
      const source = command.source;
      if (command.op === 'create') {
        const address = { route, source: source.source, external_id: source.external_id };
        const claim = await readClaim.run(tx, address);
        if (command.reviewedGame || claim?.reviewed_game_id) {
          if (
            !options.routeKey ||
            !options.gameRead ||
            command.subject.type !== 'schema:VideoGame' ||
            (command.reviewedGame && options.authorization.action !== 'subject:merge')
          )
            throw new EditorialConflictError();
          const { id, revision, peerId } = await verifyReviewedGameClaim(
            tx,
            options.routeKey,
            address,
            claim,
            command.reviewedGame,
            options.gameRead,
          );
          if (claim) return resolve({ id, revision });
          // Compete on the same tuple primary key as ordinary create. A loser never
          // falls through to birth or replaces an independently claimed Subject.
          try {
            await insertReviewedGameClaim.run(tx, {
              ...address,
              subject_id: id,
              peer_id: peerId,
              transaction_id: transactionId,
            });
          } catch (error) {
            if (isSourceClaimRace(error)) throw new SourceClaimRaceError();
            throw error;
          }
          const events = [{ type: SUBJECT_IMPORT_BOUND, subject: id, data: { id } }];
          await declareRevisionHistory(tx, kind, events);
          return { value: { status: 200, value: { id, revision } }, events };
        }
        const id = claim?.subject_id;
        if (id) {
          const subject = await visibleSubject(tx, route, id);
          if (subject.type !== command.subject.type) throw new EditorialConflictError();
          return resolve({ id, revision: subject.revision });
        }
        const target = { route, id: newId(route) };
        const written = await writeSubject(tx, transactionId, {
          target,
          item: command.subject,
          release: options.release,
          ...(options.routeKey ? { routeKey: options.routeKey } : {}),
          source,
        });
        try {
          await insertClaim.run(tx, {
            route,
            source: source.source,
            external_id: source.external_id,
            subject_id: target.id,
            transaction_id: transactionId,
          });
        } catch (error) {
          if (isSourceClaimRace(error)) throw new SourceClaimRaceError();
          throw error;
        }
        await declareRevisionHistory(tx, kind, written.events);
        return { value: { status: 201, value: { id: written.value.id, revision: 1 } }, events: written.events };
      }
      const subject = await visibleSubject(tx, route, command.subject);
      if (command.op === 'propose') {
        // A local journal or old bootstrap receipt cannot authorize new facts after
        // the reviewed pair was withdrawn. Retraction remains possible.
        if (
          options.routeKey &&
          subject.type === 'schema:VideoGame' &&
          isGameWorkAddress(source.source, source.external_id)
        ) {
          const address = {
            route: importedTupleRouteOf()(options.routeKey, source.source, source.external_id),
            source: source.source,
            external_id: source.external_id,
          };
          const claim = await readClaim.run(tx, address);
          if (claim?.reviewed_game_id === command.subject)
            await verifyReviewedGameClaim(tx, options.routeKey, address, claim);
        }
        const imported = source.field_group === 'summary' || source.field_group === 'cover';
        const hash = importedStatementDigest(command.statement, source.field_group);
        const key = {
          route,
          subject_id: command.subject,
          source: source.source,
          external_id: source.external_id,
          field_group: source.field_group,
          statement_digest: hash,
        };
        const existing = await readSourceCandidate.run(tx, key);
        if (existing) return resolve({ candidate: existing.candidate_id, revision: subject.revision });
        let written: Awaited<ReturnType<typeof writeProposal>>;
        const proposal = {
          subject: command.subject,
          // Content installation rewrites the candidate body. Keep the
          // original snapshot available to a transaction retry.
          statement: imported ? structuredClone(command.statement) : command.statement,
          release: options.release,
          ...(options.routeKey ? { routeKey: options.routeKey } : {}),
          source,
          allowContent: imported,
        };
        try {
          written = await writeProposal(
            tx,
            transactionId,
            imported
              ? {
                  ...proposal,
                  install: async ({ candidate, revision, body }) => {
                    if (!record(body) || !record(body.value)) throw new TypeError('Invalid imported statement');
                    if (source.field_group === 'summary') {
                      const content = body.value.content;
                      if (!command.rights || !record(content) || typeof content.language !== 'string')
                        throw new TypeError('Invalid imported summary');
                      const stored = await appendImportedField(tx, {
                        subject: command.subject,
                        candidate,
                        revision,
                        language: content.language,
                        document: content.document,
                        source: {
                          source: source.source,
                          external_id: source.external_id,
                          record_revision: source.record_revision,
                          digest: source.digest,
                          converter_revision: source.converter_revision,
                          field_group: 'summary',
                          references: command.statement.references,
                        },
                        rights: {
                          license: command.rights.license,
                          obligations: command.rights.obligations,
                          attribution: command.rights.attribution,
                        },
                      });
                      await recordSemanticDocumentSource(tx, {
                        kind: 'contribution',
                        subjectId: command.subject,
                        candidateId: candidate,
                        revision,
                        documentId: stored.id,
                      });
                      return {
                        language: content.language,
                        document: stored.id,
                        digest: stored.digest,
                      };
                    }
                    if (typeof body.value.content !== 'string') throw new TypeError('Invalid cover media');
                    await claimMedia(tx, {
                      mediaIds: [body.value.content],
                      containerId: command.subject,
                      author: actor,
                      reference: {
                        kind: 'semantic_candidate',
                        subjectId: command.subject,
                        candidateId: candidate,
                        revision,
                      },
                    });
                  },
                }
              : proposal,
          );
        } catch (error) {
          if (imported && (error instanceof TypeError || error instanceof RangeError))
            throw new SubjectInputError([{ pointer: '/statement/value/content', code: 'out_of_range' }]);
          throw error;
        }
        await insertSourceCandidate.run(tx, { ...key, candidate_id: written.value.candidate });
        await declareRevisionHistory(tx, kind, written.events);
        return { value: { status: 201, value: written.value }, events: written.events };
      }
      const proposed = await readProposedSource.run(tx, {
        route,
        subject_id: command.subject,
        candidate_id: command.candidate,
      });
      if (!proposed) {
        // Compact single-route candidates exist virtually before slot expansion.
        // Their proposing revision has no imported source, so they cannot be retracted here.
        const compact = await readCompactCandidate.run(tx, {
          route,
          subject_id: command.subject,
          candidate_id: command.candidate,
        });
        if (compact) throw new EditorialConflictError();
        throw new SubjectNotFoundError();
      }
      const origin = proposed.source as Source | null;
      if (
        proposed.outside_word_import ||
        !origin ||
        origin.source !== source.source ||
        origin.external_id !== source.external_id ||
        origin.field_group !== source.field_group
      )
        throw new EditorialConflictError();
      const sourceSet = await beginSemanticRecordSourceSet(tx);
      await collectSemanticCandidateSource(tx, command.subject, command.candidate);
      const pageSlot = () =>
        subjectPageSlot(
          tx,
          command.subject,
          proposed.property,
          proposed.slot_id,
          options.release.release,
          options.routeKey,
        );
      const publicationBefore = await pageSlot();
      const revision = subject.revision + 1;
      await insertRetractRevision.run(tx, {
        route,
        subject_id: command.subject,
        revision,
        release: options.release.digest,
        transaction_id: transactionId,
        source,
      });
      await updateSubjectRelease.run(tx, {
        route,
        subject_id: command.subject,
        release: options.release.digest,
      });
      await insertRetraction.run(tx, {
        route,
        subject_id: command.subject,
        candidate_id: command.candidate,
        revision,
        references: jsonArrayParameter(command.references),
      });
      if (proposed.property === 'wdt:P155') await touchFollowsVertices(tx, [command.subject]);
      await deleteSourceCandidate.run(tx, {
        route,
        subject_id: command.subject,
        source: source.source,
        external_id: source.external_id,
        field_group: source.field_group,
        candidate_id: command.candidate,
      });
      if (isArtworkProperty(proposed.property))
        await reconcileWikiArtwork(tx, command.subject, subject.type, options.release.release);
      const publicationEvents: { type: string; subject: string; data: unknown }[] = [];
      await recordSubjectPageDiff(
        tx,
        command.subject,
        transactionId,
        publicationBefore,
        await pageSlot(),
        publicationEvents,
      );
      // A Context can select this candidate without a Global Page change. Preserve
      // adoption history and remove only this assertion's published addresses.
      if (proposed.withdraw_relation) {
        const release =
          proposed.release === options.release.digest
            ? options.release.release
            : await readRelease(tx, proposed.release);
        if (!release) throw new Error('Missing retracted candidate release');
        publicationEvents.push(
          ...(await withdrawRelationCandidate(tx, {
            subject: command.subject,
            slot: proposed.slot_id,
            property: proposed.property,
            candidate: command.candidate,
            release,
            revision,
            securityRevision: Number(subject.security_revision),
          })),
        );
      }
      await sealSemanticRecordSourceSet(tx, sourceSet);
      const events = [
        ...publicationEvents,
        {
          type: SUBJECT_REVISED,
          subject: command.subject,
          data: { id: command.subject, revision, kind: 'retract' },
        },
        {
          type: 'com.rezics.statement.retracted.v1',
          subject: command.subject,
          data: { candidate: command.candidate, revision },
        },
      ];
      await declareRevisionHistory(tx, kind, events);
      return { value: { status: 200, value: { revision } }, events };
    } catch (error) {
      if (error instanceof SourceClaimRaceError) throw error;
      throw asUniqueContention(error, BULK_UNIQUE_CONTENTION_CONSTRAINTS);
    }
  };
  // Create admits identity-terminal capture inside writeSubject. Propose and retract
  // keep Core contention retry until the original deadline, actor, capabilities and key.
  const create = async () => {
    try {
      return await runIdentityTerminalCommand<Value>(pool, commandOptions, body);
    } catch (error) {
      if (!(error instanceof SourceClaimRaceError)) throw error;
      try {
        // The failed transaction rolled back the new birth. Re-enter the full
        // terminal command so current authorization and the original receipt
        // are checked before resolving the now-claimed source tuple.
        return await runIdentityTerminalCommand<Value>(pool, commandOptions, body);
      } catch (retryError) {
        if (retryError instanceof SourceClaimRaceError) throw new CommandUnavailableError('contention', partition);
        throw retryError;
      }
    }
  };
  const recoverReceipt = async (error: unknown) => {
    if (!(error instanceof CommandCommitUncertainError) || Date.now() >= commandOptions.deadline) throw error;
    // The original permit still covers this lookup. Absence cannot settle an in-flight COMMIT.
    try {
      const receipt = await preflightCommandReceipt<Value>(pool, commandOptions);
      if (receipt) return receipt;
    } catch (lookupError) {
      if (lookupError instanceof CommandResultErasedError) throw lookupError;
    }
    throw error;
  };
  const execution = command.op === 'create' ? create() : runCommand<Value>(pool, commandOptions, body);
  const outcome = await execution.catch(recoverReceipt);
  return {
    ...outcome.value,
    component: { partition: outcome.partition, epoch: outcome.epoch, position: outcome.position },
  };
}
