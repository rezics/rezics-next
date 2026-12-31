import { declareSemanticCommandHistory } from './account-erasure-roles.ts';
import { isPostPlacement, aboutPostStatement } from '@rezics/definitions/about-post';
import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import {
  beginSemanticRecordSourceSet,
  collectSemanticCandidateSource,
  sealSemanticRecordSourceSet,
} from './record-source-set.ts';
import { subjectPageSlot, recordSubjectPageDiff } from './subject-page-publication-native.ts';
import { principalCommandIdentity, currentCommand, runCommand, type CommandTransaction } from '../command/command.ts';
import type { Pool } from 'pg';
import type { CandidateAdoptionOptions } from './candidate-contract.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { redirectOf } from './subject-redirect.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { SUBJECT_REVISED } from './events.ts';
import { recordPrivacyReduction } from './public-filter-source.ts';
import { reconcileWikiArtwork } from './wiki-storage.ts';
import { isArtworkProperty } from './subject-artwork.ts';
import { factDataTypes, isRelationProperty, SubjectInputError } from './item.ts';
import { holderFacts } from './link-keys.ts';
import { contextLinkChanges, linkChangeEvents, linkChanges } from './link-changes.ts';
import { contextSnapshot } from './context.ts';
import { recordRelationPublication, type RelationRepairMarker } from './relation-publication.ts';
import registerRelationContext from './relation-context-register.sql';
import changeCurrentFacts from './change-current-facts.sql';
import readAdoptionSubject from './candidates-read-adoption-subject.sql';
import { withPublicStatementReader } from './statement-reader.ts';
import readHiddenIds from './candidates-read-hidden-ids.sql';
import readSlotCandidate from './candidates-read-slot-candidate.sql';
import {
  reserveSelectedFollowsAdoption,
  stagedFollowsReservationEnabled,
} from './selected-follows-adoption-reservation.ts';
import {
  currentAcceptance,
  expandSlot,
  hiddenCandidateKeys,
  insertAdoption,
  resolveSlot,
  candidateSlot,
  slotView,
  type Adoption,
} from './slots.ts';
import { appendEditorialRevision, retryEditorialUniqueness } from './candidate-command.ts';
import { EditorialConflictError, SubjectNotFoundError } from './contract/subject-errors.ts';

const listed = <T>(result: T[] | T | null): T[] => (result == null ? [] : Array.isArray(result) ? result : [result]);

export async function adoptCandidates(pool: Pool, options: CandidateAdoptionOptions) {
  const route = routeOf(options.subject);
  if (route === null) throw new SubjectNotFoundError();
  const defaults =
    options.context === GLOBAL_CONTEXT ? {} : ((await contextSnapshot(pool, options.context))?.defaults ?? {});
  const command = await runCommand(
    pool,
    {
      partition: partitionOf(route),
      deadline: options.deadline,
      receipt: {
        kind: 'subject.adopt',
        key: options.idempotencyKey,
        digest: options.digest,
      },
      ...principalCommandIdentity(options.actor),
      authorization: options.authorization,
      clock: options.clock,
    },
    async (tx, { transactionId }) => {
      const initialSourceSet = stagedFollowsReservationEnabled(pool) ? null : await beginSemanticRecordSourceSet(tx);
      const subject = listed(await readAdoptionSubject.run(tx, { route, subject_id: options.subject }))[0];
      if (!subject) throw new SubjectNotFoundError();
      if (await redirectOf(tx, options.subject)) throw new EditorialConflictError();
      const type = options.release.release.types[subject.type];

      if (options.context === GLOBAL_CONTEXT && options.mode !== 'replace')
        throw new SubjectInputError([{ pointer: '/mode', code: 'unsupported' }]);
      if ((options.mode === 'inherit' || options.mode === 'suppress') && options.selection.length)
        throw new SubjectInputError([{ pointer: '/selection', code: 'out_of_range' }]);
      const definition = options.release.release.properties[options.property];
      if (!type || !type.properties.includes(options.property) || !definition)
        throw new SubjectInputError([{ pointer: '/property', code: 'unsupported' }]);
      const slot = candidateSlot(options, subject.type);
      const relation = isRelationProperty(options.release.release, options.property);

      if (options.selection.length > MAX_SLOT_SELECTION)
        throw new SubjectInputError([{ pointer: '/selection', code: 'out_of_range' }]);
      const state = await resolveSlot(tx, options.subject, options.property, options.context, slot);
      const compact = new Set(state.compact.map((candidate) => candidate.candidate_id));
      for (const [index, entry] of options.selection.entries()) {
        let supported = compact.has(entry.candidate);
        if (!supported) {
          const result = await readSlotCandidate.run(tx, {
            route,
            subject_id: options.subject,
            slot_id: slot,
            candidate_id: entry.candidate,
          });
          supported = listed(result).length > 0;
        }
        if (routeOf(entry.candidate) !== route || !supported)
          throw new SubjectInputError([{ pointer: `/selection/${index}/candidate`, code: 'unsupported' }]);
      }
      const seen = new Set<string>();
      for (const [index, entry] of options.selection.entries()) {
        if (seen.has(entry.candidate))
          throw new SubjectInputError([{ pointer: `/selection/${index}/candidate`, code: 'invalid_format' }]);
        seen.add(entry.candidate);
      }
      const deprecated = options.selection.findIndex((entry) => entry.rank === 'deprecated');
      if (deprecated >= 0)
        throw new SubjectInputError([{ pointer: `/selection/${deprecated}/rank`, code: 'unsupported' }]);
      if (!definition.multivalued && options.selection.length > 1)
        throw new SubjectInputError([{ pointer: '/selection', code: 'out_of_range' }]);

      // Acceptance survives withdrawal. Check the same public visibility predicate as the resulting slot.
      const hidden = await withPublicStatementReader(() =>
        hiddenCandidateKeys(
          tx,
          [...seen].map((candidate_id) => ({ route, subject_id: options.subject, candidate_id })),
        ),
      );
      if (hidden.size) {
        // Preserve the existing refusal for concealed and undisclosed ids, irrespective of their lifecycle.
        const concealed = await readHiddenIds.run(tx, {
          route,
          subject_id: options.subject,
          candidate_ids: [...seen],
          viewer_account: '00000000-0000-0000-0000-000000000000',
          viewer_moderator: false,
        });
        const index = options.selection.findIndex((entry) => concealed.includes(entry.candidate));
        if (index >= 0)
          throw new SubjectInputError([{ pointer: `/selection/${index}/candidate`, code: 'unsupported' }]);
        throw new EditorialConflictError();
      }

      const finishFollowsReservation = await reserveSelectedFollowsAdoption(tx, options, slot);
      const sourceSet = initialSourceSet ?? (await beginSemanticRecordSourceSet(tx));
      for (const candidate of seen) await collectSemanticCandidateSource(tx, options.subject, candidate);
      const publicationBefore =
        options.context === GLOBAL_CONTEXT
          ? await subjectPageSlot(
              tx,
              options.subject,
              options.property,
              slot,
              options.release.release,
              options.routeKey,
            )
          : null;
      const beforeFacts = (await slotView(tx, options.subject, options.property, options.context, defaults, slot))
        .facts;
      const globalFacts =
        options.context === GLOBAL_CONTEXT
          ? beforeFacts
          : (await slotView(tx, options.subject, options.property, GLOBAL_CONTEXT, {}, slot)).facts;
      const identity = await holderFacts(tx, options.subject, options.release.release);
      const registered =
        relation &&
        options.context !== GLOBAL_CONTEXT &&
        Boolean(
          await registerRelationContext.run(tx, {
            route,
            subject_id: options.subject,
            slot_id: slot,
            context_id: options.context,
          }),
        );
      await expandSlot(tx, options.subject, options.property, transactionId, slot, relation);
      const revision = subject.revision + 1;
      const selection = options.selection as Adoption['selection'];
      try {
        await appendEditorialRevision(tx, {
          subject: options.subject,
          route,
          revision,
          baseDigest: options.release.baseDigest ?? options.release.digest,
          kind: 'adopt',
          transactionId,
        });
        const head = await insertAdoption(
          tx,
          options.subject,
          options.property,
          options.context,
          options.expectedHead,
          options.mode,
          selection,
          revision,
          slot,
        );
        if (options.context === GLOBAL_CONTEXT)
          await recordGlobalSelection(tx, {
            subject: options.subject,
            property: options.property,
            slot,
            relation,
            previous: state.adoption?.selection ?? [],
            selection,
          });
        for (const entry of selection) {
          const local = await currentAcceptance(tx, options.subject, entry.candidate, options.context);
          const effective =
            local ??
            (options.context === GLOBAL_CONTEXT
              ? null
              : await currentAcceptance(tx, options.subject, entry.candidate, GLOBAL_CONTEXT));
          if (effective?.verdict !== 'accept') throw new EditorialConflictError();
        }
        await finishFollowsReservation?.();
        const events: { type: string; subject: string; data: unknown }[] = [
          {
            type: SUBJECT_REVISED,
            subject: options.subject,
            data: { id: options.subject, revision, kind: 'adopt' },
          },
        ];
        if (publicationBefore)
          await recordSubjectPageDiff(
            tx,
            options.subject,
            transactionId,
            publicationBefore,
            await subjectPageSlot(
              tx,
              options.subject,
              options.property,
              slot,
              options.release.release,
              options.routeKey,
            ),
            events,
          );
        if (beforeFacts) {
          const afterFacts = (await slotView(tx, options.subject, options.property, options.context, defaults, slot))
            .facts;
          if (options.context === GLOBAL_CONTEXT && isArtworkProperty(options.property)) {
            await reconcileWikiArtwork(tx, options.subject, subject.type, options.release.release, {
              property: options.property,
              candidates: seen,
            });
          }
          if (isPostPlacement(options.property) && options.mode === 'replace') {
            // The existing slot read also carries rejected history. Check only the exact replacement.
            const selected = new Map(afterFacts.map((fact) => [fact.statement_id, fact.body]));
            const languages = new Set<string>();
            for (const [index, entry] of selection.entries()) {
              const target = aboutPostStatement(selected.get(entry.candidate));
              if (!target || languages.has(target.language))
                throw new SubjectInputError([{ pointer: `/selection/${index}/candidate`, code: 'invalid_format' }]);
              languages.add(target.language);
            }
          }
          const metadata = {
            subject: options.subject,
            release: options.release.release,
            type: subject.type,
            ...(identity?.facts === undefined ? {} : { identityFacts: identity.facts }),
          };
          const dataTypes = factDataTypes(options.release.release, [...globalFacts, ...beforeFacts, ...afterFacts]);
          const changes =
            options.context === GLOBAL_CONTEXT
              ? linkChanges(beforeFacts, afterFacts, dataTypes, metadata)
              : contextLinkChanges(
                  registered ? [] : globalFacts,
                  registered ? [] : beforeFacts,
                  afterFacts,
                  dataTypes,
                  metadata,
                  options.context,
                  globalFacts,
                );
          let contextRepair: RelationRepairMarker | undefined;
          if (relation && options.context === GLOBAL_CONTEXT && state.expanded && changes.length)
            contextRepair = await recordRelationPublication(tx, {
              subject: options.subject,
              slot,
              revision,
              securityRevision: Number(subject.security_revision),
              changes,
            });
          events.push(
            ...linkChangeEvents(options.subject, revision, Number(subject.security_revision), changes, contextRepair),
          );
        }
        await sealSemanticRecordSourceSet(tx, sourceSet);
        await declareSemanticCommandHistory(tx, 'subject.adopt', {
          response: { artifactType: 'command-receipt/v1', accounts: [] },
          events: events.map(() => ({ artifactType: 'outbox-event/v1', accounts: [] })),
        });
        return {
          value: {
            adoption: {
              context: options.context,
              property: options.property,
              mode: options.mode,
              selection,
              head,
            },
            revision,
          },
          events,
        };
      } catch (error) {
        retryEditorialUniqueness(error);
        throw error;
      }
    },
  );
  return {
    ...command.value,
    component: { partition: command.partition, epoch: command.epoch, position: command.position },
  };
}

/** A compact Global slot already exposes its virtual replacement through resolveSlot. */
export async function recordGlobalSelection(
  tx: CommandTransaction,
  input: {
    subject: string;
    property: string;
    slot: string;
    relation: boolean;
    previous: Adoption['selection'];
    selection: Adoption['selection'];
  },
) {
  const { subject, property, slot, relation, previous, selection } = input;
  const route = routeOf(subject)!;
  if (!relation) {
    const updated = await changeCurrentFacts.run(tx, {
      route,
      subject_id: subject,
      delta: selection.length - previous.length,
    });
    if (!updated) throw new EditorialConflictError();
  }
  const nextRanks = new Map(selection.map(({ candidate, rank }) => [candidate, rank]));
  const removed = previous.filter((entry) => nextRanks.get(entry.candidate) !== entry.rank);
  if (!removed.length) return;
  const { transactionId, time } = currentCommand(tx);
  await recordPrivacyReduction(tx, {
    partition: partitionOf(route),
    transactionId,
    time,
    cause: 'selection',
    affected: removed.map(({ candidate }) => ({ kind: 'selection' as const, route, subject, slot, candidate })),
    impacts: [{ kind: 'keys', route, subject, keys: [{ kind: 'property', property }] }],
  });
}
