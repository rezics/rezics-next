import { preparedStatementClient } from '../database/native-source-query.ts';
import globalInboundLinksByProperty from './global-inbound-links-by-property.sql';
import globalEmptyInversePeers from './global-empty-inverse-peers.sql';
import { takePublicInverseSet } from './public-inverse.ts';
import globalOutboundLinksByProperty from './global-outbound-links-by-property.sql';
import precedingOutboundLinks from './preceding-outbound-links.sql';
import {
  linksUnaffected,
  mayHaveMinimizedRelationPublication,
  relationRelayFootprint,
} from './link-projection-inputs.ts';
import {
  initialLink,
  initialLinkPage,
  receiveInitialHolder,
  type InitialHolderCommit,
  type InitialTarget,
} from './initial-link-page.ts';
import { createRelationDestinations, type RelationDestinations } from './relation-destinations.ts';
import { applySubjectPageDependencyPage, type ReceivedDependency } from './subject-page-publication-store.ts';
import type { Source } from '@rezics/definitions/bulk';
import { statementAudience } from './statement-disclosure.ts';
import currentRelations from './current-relations-read.sql';
import { candidateSources, fencedIds, fenceKey, sourceTuple, readAnchoredFences } from './fences.ts';
import { runSemanticCopyCommand, type SemanticCopyRole } from './erasure-producer.ts';
import {
  inPublicStatementScope,
  privateLinks,
  refreshStatementReaderAuthorization,
  withPublicStatementReader,
} from './statement-disclosure.ts';
import { currentRelationFacts, currentRelationKey } from './current-relations.ts';
import { readWorkReleaseCards, workReleaseCardLimit, type WorkReleaseCards } from './work-release-cards.ts';
import { readSoftwareReleaseHistory, type SoftwareReleaseInfo } from './software-release-history.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { releaseDigest, type Release } from '@rezics/definitions';
import { linkPageBinding } from './link-page-binding.ts';
import { activeRelease, readBaseReleases, readRelease, verifiedBaseReleaseBody } from './definition-release-read.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { readItemTypes, readLinkTargetNames, readSubjectPageStates } from './public-subject-facts.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { languageRanges } from './language.ts';
import checkLinkDate from './link-date-check.sql';
import { installedDate, readLinkDate, type DateCopy } from './link-date.ts';
import { holderFacts, holderKeys, labelOrderKey, positionKey, readHolderKeys } from './link-keys.ts';
import { factDataTypes, resolveItem, type Statement, type FactRow } from './item.ts';
import { contextLinkChanges, contextRelationMembership, linkChanges, relationRepairPayload } from './link-changes.ts';
import { hiddenCandidateKeys, slotView } from './slots.ts';
import { readContextDefaults, readContextDefaultsSnapshot, type ContextRecord } from './context.ts';
import {
  readSubjectSummaries,
  type DisplaySummary,
  type RelatedSubjectSummary,
  type SubjectSummary,
  type SummaryDependencies,
} from './summaries.ts';
import { matchesTarget } from './targets.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import type { Pool, PoolClient } from 'pg';
import { runCommand, type CommandTransaction } from '../command/command.ts';
import { hasQueryAccounting, partitionReadClients, withConnection } from '../database/pool.ts';
import { partitionReadClientObservation } from '../database/read-snapshot.ts';
import { projectBatch, type Envelope } from '../events/log.ts';
import type { Relay } from '../events/relays.ts';
import { readAuthorizedSubjectIdentity } from './eligibility.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorKey } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { AccessCheck } from '../request/access.ts';
import {
  SubjectNotFoundError,
  SubjectProjectionPreparingError,
  SubjectRedirectError,
} from './contract/subject-errors.ts';
import { contextAccess } from './context-access-port.ts';
import { moveMergePage } from './merge-moves.ts';
import readLinkRedirects from './read-link-redirects.sql';
import { accountAgentsForSubjects } from './agents.ts';
import {
  LINK_KEYS_CHANGED,
  LINKS_MOVING,
  LINKS_VISIBILITY_CHANGED,
  SUBJECT_MERGED,
  LINKS_CHANGED,
  LINKS_PROJECTED,
} from './events.ts';
import listInboundLinksByProperty from './list-inbound-links-by-property.sql';
import listInboundLinks from './list-inbound-links.sql';
import { PageCursorError } from './page.ts';
import {
  pendingRelationRanges,
  relationReceiverMemberships,
  requireCurrentRelationReceiver,
  requireRelationRanges,
  type ReceiverMemberKey,
  type RelationPublication,
  type RelationRange,
} from './relation-receiver-coverage.ts';
import {
  isRelationPublicationEvent,
  lockRelationPublicationSources,
  readRelationPublicationSources,
  relationPublicationIndex,
  relationPublicationTargets,
  relationPublicationMemberKeys,
  RelationPublicationSourceUnavailableError,
  stepRelationPublication,
  type RelationPublicationAttempt,
  type RelationPublicationSource,
  type RelationRepairChange,
  type RelationRepairPage,
  type RepairProjectedRelation,
  type SparseRelationDispatch,
} from './relation-publication.ts';
import readRepairPayloads from './read-relation-repair-payloads.sql';
import readRepairContexts from './read-relation-repair-contexts.sql';
import readLocalReplacements from './relation-context-replacements.sql';
import supersededRestore from './local-credit-restore-superseded.sql';
import {
  pendingMergeSources,
  readRelatedLinkCoverage,
  waitForRelatedSubjectLinks,
  type RelatedLinkCoverage,
} from './link-freshness.ts';
export { waitForSubjectLinks } from './link-freshness.ts';
import readVisibility from './read-visibility.sql';
import upsertInboundLinks from './upsert-inbound-links.sql';
import quotationOriginalPublication from './quotation-original-publication.sql';
import upsertOutboundLinks from './upsert-outbound-links.sql';
import listOutboundLinksByProperty from './list-outbound-links-by-property.sql';
import listOutboundKeyReemit from './list-outbound-key-reemit.sql';
import listInboundKeyReemit from './list-inbound-key-reemit.sql';
import readOutboundForTargetReemit from './read-outbound-for-target-reemit.sql';
import listOutboundVisibility from './list-outbound-visibility.sql';
import scanLinkReadDemand from './links-scan-read-demand.sql';
import { readRelationWaits, scanRelationPublications } from './relation-publication-scan.ts';
import {
  completeOrdinaryLinkDelivery,
  ordinaryLinkPageClaim,
  ordinaryLinkPages,
  ordinaryReceiverReady,
  readOrdinaryLinkDeliveries,
  wantsOrdinaryLinkPage,
  type OrdinaryLinkPages,
} from './ordinary-link-delivery.ts';

export const LINKS_CONSUMER = 'semantic_links';
const FRESHNESS_TARGET_SECONDS = 10;
const LINK_PROJECTION_CLIENT = 'internal-semantic-links';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type LinkChangeRow = {
  context_id?: string;
  suppressed?: boolean;
  property: string;
  statement: string;
  target: string | null;
  present: boolean;
  project_outbound?: boolean;
  relation?: boolean;
  slot_id?: string;
  external?: string | null;
  value?: 'value' | 'somevalue' | 'novalue';
  outbound_order?: 'position' | 'date' | 'name' | null;
  outbound_order_key?: string;
  source_type?: string;
  source_key_revision?: number;
  order_key?: string;
  filter_value?: string;
};
type LinksChanged = { subject: string; revision: number; security_revision: number; changes: LinkChangeRow[] };
type RepairReceiver = 'inbound' | 'outbound' | 'both';
type RelationProjectionInput = {
  position: bigint;
  events: readonly Pick<Envelope['events'][number], 'type' | 'data'>[];
  repairReceivers?: readonly RepairReceiver[];
};
type LinkKeysChanged = {
  subject: string;
  direction: 'holder' | 'target';
  cause: 'name' | 'date' | 'type';
  installed?: DateCopy;
  revision: number;
  security_revision: number;
  cursor: (string | number)[];
};
type LinksVisibilityChanged = {
  subject: string;
  revision: number;
  security_revision: number;
  release: string;
  visible: boolean;
  cursor: (string | number)[];
};
type StoredChange = {
  context_id?: string;
  suppressed?: boolean;
  route: number;
  subjectId: string;
  property: string;
  sourceSubjectId: string;
  statementId: string;
  sourceRevision: number;
  sourceSecurityRevision: number;
  sourceKeyRevision?: number;
  outboundOrder?: LinkChangeRow['outbound_order'];
  sourceDateVersion?: string;
  refreshKeys?: boolean;
  present: boolean;
  position: bigint;
  sourceType: string;
  orderKey: string;
  filterValue: string;
};
type StoredOutboundChange = {
  context_id?: string;
  suppressed?: boolean;
  route: number;
  subjectId: string;
  property: string;
  statementId: string;
  target: string | null;
  targetOrderKey?: string;
  targetRevision?: number;
  targetType?: string;
  slotId: string;
  relation: boolean;
  external: string | null;
  value: 'value' | 'somevalue' | 'novalue';
  outboundOrder: 'position' | 'date' | 'name' | null;
  outboundOrderKey: string;
  sourceType: string;
  sourceOrderKey: string;
  sourceRevision: number;
  sourceSecurityRevision: number;
  sourceKeyRevision?: number;
  sourceDateVersion?: string;
  targetDateVersion?: string;
  refreshKeys?: 'holder' | 'target';
  present: boolean;
  position: bigint;
  filterValue: string;
};

function olderChange(revision: number, security: number, position: bigint, current: StoredChange): boolean {
  if (revision !== current.sourceRevision) return revision < current.sourceRevision;
  if (security !== current.sourceSecurityRevision) return security < current.sourceSecurityRevision;
  return position < current.position;
}

function preferredChange(change: StoredChange, current: StoredChange): boolean {
  if (change.sourceRevision !== current.sourceRevision) return change.sourceRevision > current.sourceRevision;
  if (change.sourceSecurityRevision !== current.sourceSecurityRevision)
    return change.sourceSecurityRevision > current.sourceSecurityRevision;
  return change.position >= current.position;
}

function newestChanges(envelopes: readonly RelationProjectionInput[]): StoredChange[] {
  const newest = new Map<string, StoredChange>();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type !== LINKS_CHANGED) continue;
      const data = event.data as LinksChanged;
      const security = Number(data.security_revision);
      for (const [index, change] of data.changes.entries()) {
        if (change.target === null || envelope.repairReceivers?.[index] === 'outbound') continue;
        const route = routeOf(change.target);
        if (route === null) continue;
        const key = `${change.context_id ?? GLOBAL_CONTEXT}\0${route}\0${change.target}\0${change.property}\0${data.subject}\0${change.statement}\0${change.filter_value ?? NIL_UUID}`;
        const current = newest.get(key);
        if (current && olderChange(data.revision, security, envelope.position, current)) continue;
        newest.set(key, {
          context_id: change.context_id ?? GLOBAL_CONTEXT,
          suppressed: change.suppressed ?? false,
          route,
          subjectId: change.target,
          property: change.property,
          sourceSubjectId: data.subject,
          outboundOrder: change.outbound_order ?? null,
          statementId: change.statement,
          sourceRevision: data.revision,
          sourceSecurityRevision: security,
          present: change.present,
          position: envelope.position,
          sourceType: change.source_type ?? '',
          ...(change.source_key_revision === undefined ? {} : { sourceKeyRevision: change.source_key_revision }),
          orderKey: change.order_key ?? '',
          filterValue: change.filter_value ?? NIL_UUID,
        });
      }
    }
  }
  return [...newest.values()];
}

function newestOutboundChanges(envelopes: readonly RelationProjectionInput[]): Map<number, StoredOutboundChange[]> {
  const newest = new Map<string, StoredOutboundChange>();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type !== LINKS_CHANGED) continue;
      const data = event.data as LinksChanged;
      const holder = routeOf(data.subject);
      if (holder === null) continue;
      const security = Number(data.security_revision);
      for (const [index, change] of data.changes.entries()) {
        if (!change.project_outbound || !change.slot_id || envelope.repairReceivers?.[index] === 'inbound') continue;
        const key = `${change.context_id ?? GLOBAL_CONTEXT}\0${data.subject}\0${change.property}\0${change.statement}\0${change.target ?? ''}\0${change.external ?? ''}\0${change.filter_value ?? NIL_UUID}`;
        const current = newest.get(key);
        if (
          current &&
          olderChange(data.revision, security, envelope.position, {
            route: holder,
            subjectId: data.subject,
            property: change.property,
            sourceSubjectId: data.subject,
            statementId: change.statement,
            sourceRevision: current.sourceRevision,
            sourceSecurityRevision: current.sourceSecurityRevision,
            present: current.present,
            position: current.position,
            sourceType: current.sourceType,
            orderKey: current.sourceOrderKey,
            filterValue: current.filterValue,
          })
        )
          continue;
        newest.set(key, {
          context_id: change.context_id ?? GLOBAL_CONTEXT,
          suppressed: change.suppressed ?? false,
          route: holder,
          subjectId: data.subject,
          property: change.property,
          statementId: change.statement,
          target: change.target,
          slotId: change.slot_id,
          relation: change.relation === true,
          external: change.external ?? null,
          value: change.value ?? (change.target === null ? 'somevalue' : 'value'),
          outboundOrder: change.outbound_order ?? null,
          outboundOrderKey: change.outbound_order_key ?? '',
          sourceType: change.source_type ?? '',
          ...(change.source_key_revision === undefined ? {} : { sourceKeyRevision: change.source_key_revision }),
          sourceOrderKey: change.order_key ?? '',
          sourceRevision: data.revision,
          sourceSecurityRevision: security,
          present: change.present,
          position: envelope.position,
          filterValue: change.filter_value ?? NIL_UUID,
        });
      }
    }
  }
  const grouped = new Map<number, StoredOutboundChange[]>();
  for (const change of newest.values()) {
    const partition = partitionOf(change.route);
    const list = grouped.get(partition) ?? [];
    list.push(change);
    grouped.set(partition, list);
  }
  return grouped;
}

type RelationProjectionClaim = RelationPublication & {
  source?: Pick<RelationPublicationSource, 'subject' | 'slot'>;
  localAbsence?: string;
  authorizeSources?: RepairProjectedRelation['authorizeSources'];
  authorizeSparseDispatch?: RelationPublicationAttempt['authorizeSparseDispatch'];
};

async function requireProjectionSources(
  tx: CommandTransaction,
  publication: RelationProjectionClaim | undefined,
  changes: readonly Pick<StoredChange, 'statementId' | 'present' | 'context_id'>[],
) {
  if (publication?.authorizeSparseDispatch && !(await publication.authorizeSparseDispatch(tx)))
    throw new RelationPublicationSourceUnavailableError();
  if (!publication?.source || !changes.length) return;
  const absence = publication.localAbsence;
  if (
    absence &&
    changes.some(
      (row) => row.present || !row.context_id || row.context_id === GLOBAL_CONTEXT || row.statementId !== absence,
    )
  )
    throw new Error('A local credit withdrawal only admits absences for its candidate');
  const ids = [...new Set(changes.map(({ statementId }) => statementId))];
  await lockRelationPublicationSources(tx, publication.source, ids, absence);
  if (publication.authorizeSources && !(await publication.authorizeSources(tx, publication.source, ids)))
    throw new RelationPublicationSourceUnavailableError();
}

async function applyChanges(
  pool: Pool,
  changes: StoredChange[],
  publication?: RelationProjectionClaim,
  ordinary?: OrdinaryLinkPages,
): Promise<void> {
  // Relay batches, key re-emissions, visibility changes, and redirects can all span receiving homes.
  const grouped = new Map<number, StoredChange[]>();
  for (const change of changes) {
    const partition = partitionOf(change.route);
    const list = grouped.get(partition) ?? [];
    list.push(change);
    grouped.set(partition, list);
  }
  for (const partition of [...grouped.keys()].sort((a, b) => a - b))
    await applyChangesAtHome(pool, partition, grouped.get(partition)!, publication, ordinary);
}

async function applyChangesAtHome(
  pool: Pool,
  partition: number,
  changes: StoredChange[],
  publication?: RelationProjectionClaim,
  ordinary?: OrdinaryLinkPages,
  direct?: InitialTarget & { dependencies: ReceivedDependency[] },
): Promise<void> {
  const newest = new Map<string, StoredChange>();
  for (const change of changes) {
    const key = JSON.stringify([
      change.subjectId,
      change.context_id ?? GLOBAL_CONTEXT,
      change.property,
      change.sourceSubjectId,
      change.statementId,
      change.filterValue,
    ]);
    const current = newest.get(key);
    if (!current || preferredChange(change, current)) newest.set(key, change);
  }
  changes = [...newest.values()];
  // A command checks each target under the same partition fence as its upserts.
  for (let offset = 0; offset < changes.length; offset += 100) {
    const page = changes.slice(offset, offset + 100);
    const pageKey = `in:${partition}:${offset}`;
    if (ordinary && !wantsOrdinaryLinkPage(ordinary, pageKey)) continue;
    const dates = new Map<string, LinkDate>();
    for (const change of page) {
      if (!change.present || change.refreshKeys || change.outboundOrder !== 'date') continue;
      const date = dates.get(change.sourceSubjectId) ?? await readLinkDate(pool, change.sourceSubjectId);
      dates.set(change.sourceSubjectId, date);
      change.sourceDateVersion = date.version;
      change.sourceKeyRevision = date.revision;
      change.sourceType = date.type;
      change.orderKey = date.date;
    }
    const quotations = new Map<string, string>();
    const quotationIds = [
      ...new Set(
        page
          .filter(
            (change) =>
              change.present &&
              change.sourceType === 'schema:Quotation' &&
              (change.property === 'schema:about' || change.property === 'schema:spokenByCharacter'),
          )
          .map((change) => change.sourceSubjectId),
      ),
    ];
    for (const id of quotationIds) {
      const source = await quotationOriginalPublication.run(pool, { route: routeOf(id)!, subject_id: id });
      if (source?.published_at) quotations.set(id, source.published_at);
    }
    const roleSources = page.map(({ sourceSubjectId, statementId }) => ({
      subjectId: sourceSubjectId,
      candidateId: statementId,
    }));
    const options = {
      partition,
      clientId: LINK_PROJECTION_CLIENT,
      roleSources,
      ...(ordinary && {
        claim: ordinaryLinkPageClaim(
          ordinary,
          pageKey,
          page.map(({ subjectId }) => subjectId),
          [] as StoredChange[],
        ),
      }),
    };
    const command = await runSemanticCopyCommand(pool, options, async (tx, transactionId, roles) => {
      const forwarded: StoredChange[] = [];
      const local: StoredChange[] = [];
      const subjects = [...new Set(page.map((change) => change.subjectId))];
      if (direct) {
        if (!(await ordinaryReceiverReady(tx, partition, subjects)))
          throw new RelationPublicationSourceUnavailableError();
        const current = (await readLinkTargetNames(tx, [direct.id])).get(direct.id);
        if (
          !current ||
          ('order' in direct && (current.type !== direct.type || labelOrderKey(current.labels) !== direct.order))
        )
          throw new RelationPublicationSourceUnavailableError();
      }
      const heads = direct
        ? []
        : await readLinkRedirects.run(tx, {
            routes: subjects.map((id) => routeOf(id)!),
            subjects,
          });
      const redirects = new Map(heads.map((row) => [row.subject_id, row.target]));
      for (const change of page) {
        const redirect = redirects.get(change.subjectId);
        if (redirect) forwarded.push({ ...change, subjectId: redirect, route: routeOf(redirect)! });
        else local.push(change);
      }
      if (ordinary?.sparse && forwarded.length) throw new RelationPublicationSourceUnavailableError();
      if (publication)
        await requireCurrentRelationReceiver(
          tx,
          publication,
          local.map(({ route, subjectId: subject, property }) => ({ route, subject, property, inbound: true })),
        );
      if (publication?.source) await requireProjectionSources(tx, publication, local);
      // One upsert per target route: the statement binds a single route parameter.
      for (const route of [...new Set(local.map((change) => change.route))].sort((a, b) => a - b))
        await upsertInboundLinks.run(tx, {
          route,
          transaction_id: transactionId,
          changes: local
            .filter((change) => change.route === route)
            .map((change) => ({
              erasure_roles: roles[page.indexOf(change)] ?? [],
              subject_id: change.subjectId,
              context_id: change.context_id ?? GLOBAL_CONTEXT,
              suppressed: change.suppressed ?? false,
              property: change.property,
              source_subject_id: change.sourceSubjectId,
              statement_id: change.statementId,
              source_revision: change.sourceRevision,
              source_security_revision: change.sourceSecurityRevision,
              source_key_revision: change.sourceKeyRevision,
              outbound_order: change.outboundOrder,
              source_date_version: change.sourceDateVersion,
              refresh_keys: change.refreshKeys,
              present: change.present,
              source_type: change.sourceType,
              source_published_at: quotations.get(change.sourceSubjectId) ?? null,
              order_key: change.orderKey,
              filter_value: change.filterValue,
            })),
        });
      const dependencies = direct && ('claim' in direct ? await direct.claim(tx, transactionId) : direct.dependencies);
      if (dependencies?.length) {
        // Never close a copy command as a role-free Page command. A changed
        // owner keeps its independent repair and original-time evidence.
        const result = await applySubjectPageDependencyPage(tx, dependencies, { unchangedOwnersOnly: true });
        if (result.outbox.length) throw new RelationPublicationSourceUnavailableError();
      }
      return {
        value: forwarded,
        events: local.length
          ? [
              {
                type: LINKS_PROJECTED,
                data: { subjects: [...new Set(local.map((change) => change.subjectId))].sort() },
              },
              ...local.flatMap(dateInstall),
            ]
          : [{ type: LINKS_PROJECTED, data: { subjects: [...new Set(page.map((change) => change.subjectId))] } }],
      };
    });
    await applyChanges(pool, command.value, publication);
    ordinary?.pages.add(pageKey);
  }
}

async function applyOutboundChanges(
  pool: Pool,
  changes: StoredOutboundChange[],
  publication?: RelationProjectionClaim,
  delivery?: OrdinaryLinkPages | { reconcile: SparseRelationDispatch },
  initial?: ReturnType<typeof initialLink>,
  join?: (holder: Promise<InitialHolderCommit>) => Promise<void>,
): Promise<void> {
  const ordinary = delivery && 'pages' in delivery ? delivery : undefined;
  const reconcile = delivery && 'reconcile' in delivery ? delivery.reconcile : undefined;
  const routes = new Map<number, StoredOutboundChange[]>();
  for (const change of changes) {
    const group = routes.get(change.route) ?? [];
    group.push(change);
    routes.set(change.route, group);
  }
  for (const [route, routeChanges] of routes) {
    for (let offset = 0; offset < routeChanges.length; offset += 100) {
      const page = routeChanges.slice(offset, offset + 100);
      const pageKey = `out:${route}:${offset}`;
      if (ordinary && !wantsOrdinaryLinkPage(ordinary, pageKey)) continue;
      const dates = new Map<string, LinkDate>();
      for (const change of page) {
        if (!change.present || change.refreshKeys || change.outboundOrder !== 'date') continue;
        const holder = dates.get(change.subjectId) ?? await readLinkDate(pool, change.subjectId);
        dates.set(change.subjectId, holder);
        setHolderDate(change, holder);
        if (change.target) {
          const target = dates.get(change.target) ?? await readLinkDate(pool, change.target);
          dates.set(change.target, target);
          setTargetDate(change, target);
        }
      }
      const typeTargets = page.flatMap((change) =>
        change.target && change.targetType === undefined ? [change.target] : [],
      );
      const nameTargets = new Set(
        page.flatMap((change) =>
          change.target && change.targetOrderKey === undefined && change.outboundOrder === 'name'
            ? [change.target]
            : [],
        ),
      );
      const [types, namedTargets] = await Promise.all([
        readItemTypes(pool, [...new Set(typeTargets.filter((target) => !nameTargets.has(target)))]),
        readLinkTargetNames(pool, [...nameTargets]),
      ]);
      const roleSources = page.map(({ subjectId, statementId }) => ({ subjectId, candidateId: statementId }));
      const partition = partitionOf(route);
      const options = {
        partition,
        clientId: LINK_PROJECTION_CLIENT,
        roleSources,
        ...(ordinary && {
          claim: ordinaryLinkPageClaim(
            ordinary,
            pageKey,
            page.map(({ subjectId }) => subjectId),
            null,
          ),
        }),
      };
      const install = async (tx: CommandTransaction, transactionId: string, roles: SemanticCopyRole[][]) => {
        // A sparse key repair has no second membership receipt. Require
        // the same live scan and direct receiver as its physical page.
        if (
          reconcile &&
          (!(await reconcile.authorize(tx)) ||
            !(await ordinaryReceiverReady(
              tx,
              partition,
              page.map(({ subjectId }) => subjectId),
            )))
        )
          throw new RelationPublicationSourceUnavailableError();
        if (publication)
          await requireCurrentRelationReceiver(
            tx,
            publication,
            page.map(({ subjectId: subject, property }) => ({ route, subject, property, inbound: false })),
          );
        if (publication?.source) await requireProjectionSources(tx, publication, page);
        // The common one-edge write has a stable input shape. Keep larger
        // pages independent of this connection's plan history.
        const writer =
          page.length === 1
            ? preparedStatementClient(tx, upsertOutboundLinks['~standard'].query.text, 'semantic_link_one_outbound_v1')
            : tx;
        await upsertOutboundLinks.run(writer, {
          route,
          transaction_id: transactionId,
          changes: page.map((change) => {
            const target = change.target;
            const namedTarget = target === null ? undefined : namedTargets.get(target);
            const unresolved = target === null;
            const external = change.external;
            const targetOrder =
              change.targetOrderKey ??
              (unresolved
                ? `Z${change.outboundOrderKey}\u0001${external ?? ''}`
                : change.outboundOrder === 'name'
                  ? labelOrderKey(namedTarget?.labels ?? {})
                  : change.outboundOrder === 'position'
                    ? change.outboundOrderKey
                    : change.outboundOrder === 'date'
                      ? '1'
                      : target);
            return {
              erasure_roles: roles[page.indexOf(change)] ?? [],
              subject_id: change.subjectId,
              context_id: change.context_id ?? GLOBAL_CONTEXT,
              suppressed: change.suppressed ?? false,
              property: change.property,
              filter_value: change.filterValue,
              order_key: targetOrder,
              target_subject_id: target ?? NIL_UUID,
              statement_id: change.statementId,
              slot_id: change.slotId,
              relation: change.relation,
              source_type: change.sourceType,
              source_order_key: change.sourceOrderKey,
              outbound_order: change.outboundOrder,
              source_revision: change.sourceRevision,
              source_security_revision: change.sourceSecurityRevision,
              source_key_revision: change.sourceKeyRevision,
              refresh_keys: change.refreshKeys,
              source_date_version: change.sourceDateVersion,
              target_date_version: change.targetDateVersion,
              target_revision: change.targetRevision ?? 0,
              target_type: change.targetType ?? namedTarget?.type ?? (target === null ? '' : (types.get(target) ?? '')),
              external,
              value: change.value,
              present: change.present,
            };
          }),
        });
        return {
          value: null,
          events: [
            { type: LINKS_PROJECTED, data: { subjects: [...new Set(page.map((change) => change.subjectId))] } },
            ...page.flatMap(dateInstall),
          ],
        };
      };
      const receive = () => runSemanticCopyCommand(pool, options, install);
      const target = initial && namedTargets.get(initial.target);
      const writing = initial && target ? receiveInitialHolder(pool, initial, target, receive) : receive();
      if (join) await join(writing);
      else await writing;
      ordinary?.pages.add(pageKey);
    }
  }
}

function dateInstall(change: StoredChange | StoredOutboundChange) {
  if (!change.present || change.refreshKeys || change.outboundOrder !== 'date') return [];
  const inbound = 'sourceSubjectId' in change;
  return [
    installedDate(
      {
        holder: inbound ? change.sourceSubjectId : change.subjectId,
        target: inbound ? change.subjectId : change.target,
        property: change.property,
        statement: change.statementId,
        context: change.context_id ?? GLOBAL_CONTEXT,
        filter: change.filterValue,
        suppressed: change.suppressed ?? false,
      },
      inbound ? 'inbound' : 'outbound',
      change.sourceRevision,
      change.sourceSecurityRevision,
    ),
  ];
}

type OutboundProjectionRow = {
  context_id: string;
  suppressed: boolean;
  route: number;
  subject_id: string;
  property: string;
  statement_id: string;
  slot_id: string;
  target: string | null;
  filter_value: string;
  order_key: string;
  relation: boolean;
  source_type: string;
  source_order_key: string;
  outbound_order: string | null;
  source_revision: number;
  source_security_revision: string;
  source_key_revision?: number;
  target_revision: number;
  target_type: string;
  external: string | null;
  value: string;
};

function outboundProjectionRow(row: OutboundProjectionRow): StoredOutboundChange {
  return {
    context_id: String(row.context_id ?? GLOBAL_CONTEXT),
    suppressed: row.suppressed === true,
    route: Number(row.route),
    subjectId: String(row.subject_id),
    property: String(row.property),
    statementId: String(row.statement_id),
    target: typeof row.target === 'string' ? row.target : null,
    slotId: String(row.slot_id),
    relation: row.relation === true,
    external: typeof row.external === 'string' ? row.external : null,
    value: row.value === 'novalue' || row.value === 'somevalue' ? row.value : 'value',
    outboundOrder:
      row.outbound_order === 'name' || row.outbound_order === 'date' || row.outbound_order === 'position'
        ? row.outbound_order
        : null,
    outboundOrderKey: String(row.outbound_order === 'position' ? (row.source_order_key ?? '') : ''),
    sourceType: String(row.source_type ?? ''),
    sourceOrderKey: String(row.source_order_key ?? ''),
    sourceRevision: Number(row.source_revision),
    sourceSecurityRevision: Number(row.source_security_revision ?? 0),
    ...(row.source_key_revision === undefined ? {} : { sourceKeyRevision: row.source_key_revision }),
    targetRevision: Number(row.target_revision ?? 0),
    targetType: String(row.target_type ?? ''),
    targetOrderKey: String(row.order_key ?? ''),
    present: true,
    position: 0n,
    filterValue: String(row.filter_value),
  };
}

type LinkDate = Awaited<ReturnType<typeof readLinkDate>>;

function setHolderDate(row: StoredOutboundChange, date: LinkDate) {
  row.sourceOrderKey = date.date;
  row.sourceDateVersion = date.version;
  row.sourceKeyRevision = date.revision;
  row.sourceType = date.type;
}

function setTargetDate(row: StoredOutboundChange, date: LinkDate) {
  row.targetOrderKey = date.date;
  row.targetDateVersion = date.version;
  row.targetRevision = date.revision;
  row.targetType = date.type;
}

/** A walk can pass before its reverse path exists. Whichever receiver commits last
 * must also notice a stale first copy. Neither probe grants a membership write. */
async function reconcileInstalledDate(pool: Pool, data: LinkKeysChanged, copy: DateCopy) {
  if (data.subject !== (data.direction === 'holder' ? copy.target : copy.holder))
    throw new Error('Wrong date receiver');
  const stale = await checkLinkDate.run(pool, {
    holder_route: routeOf(copy.holder)!,
    holder: copy.holder,
    target_route: copy.target ? routeOf(copy.target)! : 0,
    target: copy.target ?? NIL_UUID,
    context_id: copy.context,
    property: copy.property,
    statement_id: copy.statement,
    filter_value: copy.filter,
    revision: data.revision,
    security: String(data.security_revision),
    suppressed: copy.suppressed,
  });
  if (!stale.length) return;
  const date = stale.some((row) => row.refresh_holder) ? await readLinkDate(pool, copy.holder) : null;
  if (date && copy.target && stale.some((row) => row.side === 'inbound')) {
    await applyChanges(pool, [{
      route: routeOf(copy.target)!,
      subjectId: copy.target,
      sourceSubjectId: copy.holder,
      context_id: copy.context,
      suppressed: copy.suppressed,
      property: copy.property,
      statementId: copy.statement,
      filterValue: copy.filter,
      sourceRevision: data.revision,
      sourceSecurityRevision: data.security_revision,
      sourceKeyRevision: date.revision,
      sourceDateVersion: date.version,
      sourceType: date.type,
      outboundOrder: 'date',
      orderKey: date.date,
      refreshKeys: true,
      position: 0n,
      present: true,
    }]);
  }
  const forward = stale.find((row) => row.side === 'outbound');
  if (!forward) return;
  const [raw] = (await readOutboundForTargetReemit.run(pool, {
    route: routeOf(copy.holder)!,
    links: [{
      subject_id: copy.holder,
      context_id: copy.context,
      property: copy.property,
      statement_id: copy.statement,
      filter_value: copy.filter,
    }],
  })) as OutboundProjectionRow[];
  if (
    !raw || raw.outbound_order !== 'date' || raw.target !== copy.target ||
    raw.source_revision !== data.revision || Number(raw.source_security_revision) !== data.security_revision ||
    raw.suppressed !== copy.suppressed
  ) return;
  const change = outboundProjectionRow(raw);
  if (date && forward.refresh_holder) {
    change.refreshKeys = 'holder';
    setHolderDate(change, date);
    await applyOutboundChanges(pool, [change]);
  }
  if (copy.target && forward.refresh_target) {
    change.refreshKeys = 'target';
    setTargetDate(change, await readLinkDate(pool, copy.target));
    await applyOutboundChanges(pool, [change]);
  }
}

async function enqueueKeyContinuation(pool: Pool, data: LinkKeysChanged): Promise<void> {
  const route = routeOf(data.subject);
  if (route === null) return;
  await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async () => ({
    value: null,
    events: [{ type: LINK_KEYS_CHANGED, subject: data.subject, data }],
  }));
}

async function reemitHolderKeys(pool: Pool, data: LinkKeysChanged): Promise<void> {
  const route = routeOf(data.subject)!;
  const [afterProperty, afterTarget, afterStatement, afterFilter] = data.cursor;
  const rows = (await listOutboundKeyReemit.run(pool, {
    route,
    subject_id: data.subject,
    cause: data.cause,
    after_property: typeof afterProperty === 'string' ? afterProperty : '',
    after_target: typeof afterTarget === 'string' ? afterTarget : NIL_UUID,
    after_statement: typeof afterStatement === 'string' ? afterStatement : NIL_UUID,
    after_filter: typeof afterFilter === 'string' ? afterFilter : NIL_UUID,
    after_context: typeof data.cursor[4] === 'string' ? data.cursor[4] : NIL_UUID,
  })) as Omit<OutboundProjectionRow, 'route' | 'subject_id'>[];
  const page = rows.slice(0, 100);
  if (page.length === 0) return;
  const date = page.some((row) => row.outbound_order === 'date') ? await readLinkDate(pool, data.subject) : null;
  const keys = data.cause === 'date' ? null : await readHolderKeys(pool, data.subject);
  const outbound = page.map((raw) => {
    const row = outboundProjectionRow({ ...raw, subject_id: data.subject, route });
    // Match the membership we actually observed. Security-only changes advance the
    // public date version, never the installed relation's membership version.
    if (date && row.outboundOrder === 'date') setHolderDate(row, date);
    else if (keys) {
      row.sourceKeyRevision = data.revision;
      row.sourceType = keys.source_type;
      if (row.outboundOrder === 'name') row.sourceOrderKey = keys.name;
    }
    row.refreshKeys = 'holder';
    return row;
  });
  await applyOutboundChanges(pool, outbound);
  await applyChanges(
    pool,
    outbound.flatMap((change): StoredChange[] =>
      change.target === null
        ? []
        : [
            {
              route: routeOf(change.target)!,
              subjectId: change.target,
              context_id: change.context_id ?? GLOBAL_CONTEXT,
              suppressed: change.suppressed ?? false,
              property: change.property,
              sourceSubjectId: data.subject,
              statementId: change.statementId,
              sourceRevision: change.sourceRevision,
              sourceSecurityRevision: change.sourceSecurityRevision,
              sourceKeyRevision: change.sourceKeyRevision!,
              ...(change.sourceDateVersion !== undefined && { sourceDateVersion: change.sourceDateVersion }),
              outboundOrder: change.outboundOrder,
              refreshKeys: true,
              present: true,
              position: 0n,
              sourceType: change.sourceType,
              orderKey: change.sourceOrderKey,
              filterValue: change.filterValue,
            },
          ],
    ),
  );
  if (rows.length > page.length) {
    const last = page.at(-1)!;
    await enqueueKeyContinuation(pool, {
      ...data,
      cursor: [
        String(last.property),
        typeof last.target === 'string' ? last.target : NIL_UUID,
        String(last.statement_id),
        String(last.filter_value),
        String(last.context_id),
      ],
    });
  }
}

async function reemitTargetKeys(pool: Pool, data: LinkKeysChanged): Promise<void> {
  const route = routeOf(data.subject)!;
  const [afterProperty, afterSource, afterStatement, afterFilter] = data.cursor;
  const inboundRows = await listInboundKeyReemit.run(pool, {
    route,
    subject_id: data.subject,
    cause: data.cause,
    after_property: typeof afterProperty === 'string' ? afterProperty : '',
    after_source: typeof afterSource === 'string' ? afterSource : NIL_UUID,
    after_statement: typeof afterStatement === 'string' ? afterStatement : NIL_UUID,
    after_filter: typeof afterFilter === 'string' ? afterFilter : NIL_UUID,
    after_context: typeof data.cursor[4] === 'string' ? data.cursor[4] : NIL_UUID,
  });
  const page = inboundRows.slice(0, 100) as {
    property: string;
    source: string;
    context_id: string;
    statement: string;
    filter_value: string;
  }[];
  if (page.length === 0) return;
  const keys = data.cause === 'date' ? null : await readHolderKeys(pool, data.subject);
  const byRoute = new Map<number, typeof page>();
  for (const row of page) {
    const holderRoute = routeOf(row.source);
    if (holderRoute === null) continue;
    const group = byRoute.get(holderRoute) ?? [];
    group.push(row);
    byRoute.set(holderRoute, group);
  }
  const found = (
    await Promise.all(
      [...byRoute].map(([holderRoute, rows]) =>
        readOutboundForTargetReemit.run(pool, {
          route: holderRoute,
          links: rows.map((row) => ({
            subject_id: row.source,
            context_id: row.context_id,
            property: row.property,
            statement_id: row.statement,
            filter_value: row.filter_value,
          })),
        }),
      ),
    )
  ).flat() as OutboundProjectionRow[];
  const current = found.filter(
    (row) => row.target === data.subject && (data.cause === 'type' || row.outbound_order === data.cause),
  );
  const date = current.some((row) => row.outbound_order === 'date') ? await readLinkDate(pool, data.subject) : null;
  const outbound = current.map((raw) => {
    const row = outboundProjectionRow(raw);
    row.refreshKeys = 'target';
    if (date && row.outboundOrder === 'date') setTargetDate(row, date);
    else if (keys) {
      row.targetType = keys.source_type;
      row.targetRevision = data.revision;
      row.targetOrderKey =
        row.outboundOrder === 'name' ? keys.name : row.outboundOrder === 'position' ? row.outboundOrderKey : data.subject;
    }
    return row;
  });
  await applyOutboundChanges(pool, outbound);
  if (inboundRows.length > page.length) {
    const last = page.at(-1)!;
    await enqueueKeyContinuation(pool, {
      ...data,
      cursor: [last.property, last.source, last.statement, last.filter_value, last.context_id],
    });
  }
}

async function enqueueVisibilityContinuation(pool: Pool, data: LinksVisibilityChanged): Promise<void> {
  const route = routeOf(data.subject);
  if (route === null) return;
  await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async () => ({
    value: null,
    events: [{ type: LINKS_VISIBILITY_CHANGED, subject: data.subject, data }],
  }));
}

async function applyVisibilityPage(pool: Pool, data: LinksVisibilityChanged): Promise<void> {
  const route = routeOf(data.subject)!;
  const [afterProperty, afterTarget, afterStatement, afterFilter] = data.cursor;
  const rows = (await listOutboundVisibility.run(pool, {
    route,
    subject_id: data.subject,
    visible: data.visible,
    after_property: typeof afterProperty === 'string' ? afterProperty : '',
    after_target: typeof afterTarget === 'string' ? afterTarget : NIL_UUID,
    after_statement: typeof afterStatement === 'string' ? afterStatement : NIL_UUID,
    after_filter: typeof afterFilter === 'string' ? afterFilter : NIL_UUID,
    after_context: typeof data.cursor[4] === 'string' ? data.cursor[4] : NIL_UUID,
  })) as (Omit<OutboundProjectionRow, 'route' | 'subject_id' | 'statement_id' | 'slot_id'> & {
    statement: string;
    slot: string;
  })[];
  const page = rows.slice(0, 100);
  if (page.length === 0) return;
  const release = await readRelease(pool, data.release);
  if (!release) throw new Error('Subject revision release is missing');
  const keys = await readHolderKeys(pool, data.subject);
  let changes: StoredOutboundChange[];
  if (!data.visible) {
    changes = page.map((raw) => {
      const row = outboundProjectionRow({
        ...raw,
        subject_id: data.subject,
        route,
        statement_id: raw.statement,
        slot_id: raw.slot,
      });
      row.sourceRevision = data.revision;
      row.sourceSecurityRevision = data.security_revision;
      row.present = false;
      return row;
    });
  } else {
    const slots = new Map<string, { property: string; slot: string; context: string }>();
    for (const row of page) {
      const entry = { property: String(row.property), slot: String(row.slot), context: String(row.context_id) };
      slots.set(`${entry.property}\0${entry.slot}\0${entry.context}`, entry);
    }
    const identity = await withConnection(pool, (client) => holderFacts(client, data.subject, release));
    const metadata = { subject: data.subject, release, type: identity.type, identityFacts: identity.facts };
    const links = await withConnection(pool, async (client) => {
      const result = [];
      const defaults = new Map<string, ContextRecord['defaults']>();
      for (const { context } of slots.values())
        if (!defaults.has(context)) defaults.set(context, await readContextDefaults(client, context));
      for (const { property, slot, context } of slots.values()) {
        const global = (await slotView(client, data.subject, property, GLOBAL_CONTEXT, {}, slot)).facts;
        if (context === GLOBAL_CONTEXT) {
          result.push(...linkChanges([], global, factDataTypes(release, global), metadata));
        } else {
          const selected = (await slotView(client, data.subject, property, context, defaults.get(context)!, slot))
            .facts;
          result.push(
            ...contextLinkChanges(
              global,
              global,
              selected,
              factDataTypes(release, [...global, ...selected]),
              metadata,
              context,
            ),
          );
        }
      }
      return result;
    });
    changes = links.map((link) => ({
      route,
      subjectId: data.subject,
      context_id: link.context_id ?? GLOBAL_CONTEXT,
      suppressed: link.suppressed ?? false,
      property: link.property,
      statementId: link.statement,
      target: link.target,
      slotId: link.slot_id ?? '',
      relation: link.relation === true,
      external: link.external ?? null,
      value: link.value ?? (link.target === null ? 'somevalue' : 'value'),
      outboundOrder: link.outbound_order ?? null,
      outboundOrderKey: link.outbound_order_key ?? '',
      sourceType: keys.source_type,
      sourceOrderKey: link.order_key ?? '',
      sourceRevision: data.revision,
      sourceSecurityRevision: data.security_revision,
      present: true,
      position: 0n,
      filterValue: link.filter_value ?? NIL_UUID,
    }));
  }
  await applyOutboundChanges(pool, changes);
  await applyChanges(
    pool,
    changes.flatMap((change): StoredChange[] =>
      change.target === null
        ? []
        : [
            {
              route: routeOf(change.target)!,
              subjectId: change.target,
              context_id: change.context_id ?? GLOBAL_CONTEXT,
              suppressed: change.suppressed ?? false,
              property: change.property,
              sourceSubjectId: data.subject,
              statementId: change.statementId,
              sourceRevision: data.revision,
              sourceSecurityRevision: data.security_revision,
              outboundOrder: change.outboundOrder,
              present: change.present,
              ...(change.sourceKeyRevision === undefined ? {} : { sourceKeyRevision: change.sourceKeyRevision }),
              position: 0n,
              sourceType: change.sourceType,
              orderKey: change.sourceOrderKey,
              filterValue: change.filterValue,
            },
          ],
    ),
  );
  if (rows.length > page.length) {
    const last = page.at(-1)!;
    await enqueueVisibilityContinuation(pool, {
      ...data,
      cursor: [
        String(last.property),
        typeof last.target === 'string' ? last.target : NIL_UUID,
        String(last.statement),
        String(last.filter_value),
        String(last.context_id),
      ],
    });
  }
}

/** Apply a link publication through the existing receiver upserts and receiving custody. */
export async function applyRelationProjection(
  pool: Pool,
  envelopes: readonly RelationProjectionInput[],
  publication?: RelationProjectionClaim,
  ordinary?: OrdinaryLinkPages,
): Promise<void> {
  const outbound = newestOutboundChanges(envelopes);
  for (const partition of [...outbound.keys()].sort((a, b) => a - b))
    await applyOutboundChanges(pool, outbound.get(partition)!, publication, ordinary);
  await applyChanges(pool, newestChanges(envelopes), publication, ordinary);
}

function repairInput(
  envelope: Envelope,
  source: RelationPublicationSource,
  changes: RelationRepairChange[],
  repairReceivers?: readonly RepairReceiver[],
): RelationProjectionInput {
  return {
    position: envelope.position,
    ...(repairReceivers && { repairReceivers }),
    events: [
      {
        type: LINKS_CHANGED,
        data: {
          subject: source.subject,
          revision: source.revision,
          security_revision: source.securityRevision,
          changes,
        },
      },
    ],
  };
}

/** Compare full mirror keys. A qualifying outward row keeps the original target address. */
async function unappliedRelationChanges(
  client: PoolClient,
  source: RelationPublicationSource,
  terminals: ReadonlyMap<string, string>,
  changes: readonly RelationRepairChange[],
) {
  const probes: { key: ReceiverMemberKey; change: RelationRepairChange }[] = [];
  for (const change of changes) {
    const terminal = change.target ? terminals.get(change.target)! : undefined;
    for (const key of relationPublicationMemberKeys(source, change, terminal)) probes.push({ key, change });
  }
  const unapplied = new Map<RelationRepairChange, RepairReceiver>();
  const securityRevision = BigInt(source.securityRevision);
  for (let offset = 0; offset < probes.length; offset += 100) {
    const page = probes.slice(offset, offset + 100);
    const received = await relationReceiverMemberships(
      client,
      page.map(({ key }) => key),
    );
    for (const [index, { key, change }] of page.entries()) {
      const member = received[index];
      const matches = change.present
        ? member !== undefined &&
          member.suppressed === (change.suppressed ?? false) &&
          (key.context !== GLOBAL_CONTEXT ||
            (member.revision === source.revision && member.securityRevision === securityRevision))
        : member === undefined;
      if (!matches) {
        const receiver = key.inbound ? 'inbound' : 'outbound';
        const other = unapplied.get(change);
        unapplied.set(change, other && other !== receiver ? 'both' : receiver);
      }
    }
  }
  return [...unapplied].map(([change, receiver]) => ({ change, receiver }));
}

/** Apply one isolated Global cut and observe its actual membership on both receiving homes. */
async function applyGlobalRelationCut(
  pool: Pool,
  envelope: Envelope,
  source: RelationPublicationSource,
  attempt: RelationPublication,
  withdrawn: ReadonlySet<string>,
  repair: RepairProjectedRelation,
): Promise<boolean> {
  const changes = source.changes.filter(({ statement }) => !withdrawn.has(statement));
  if (!changes.length) return true;
  const delivery = await repair.readPayloads(source, changes);
  if (!delivery) return false;
  await applyRelationProjection(pool, [repairInput(envelope, source, delivery)], {
    ...attempt,
    source: { subject: source.subject, slot: source.slot },
    ...(source.needsPayloads ? { authorizeSources: repair.authorizeSources } : {}),
  });
  return withReadTransaction(pool, async (client) => {
    const terminals = await relationPublicationTargets(client, { ...source, changes });
    return (await unappliedRelationChanges(client, source, terminals, changes)).length === 0;
  });
}

async function currentRelationRepairSources(
  client: Pick<PoolClient, 'query'>,
  routeKey: Uint8Array,
  source: Pick<RelationPublicationSource, 'subject' | 'slot'>,
  candidates: readonly string[],
) {
  const route = routeOf(source.subject)!;
  const { partition } = await partitionReadClientObservation(client, partitionOf(route));
  if (partition.writeState !== 'active') return false;
  for (let offset = 0; offset < candidates.length; offset += 100) {
    const page = candidates.slice(offset, offset + 100);
    const states = await readRelationPublicationSources(client, source, page);
    if (states.length !== page.length || states.some(({ state }) => state !== 'available')) return false;
    const keys = page.map((candidate_id) => ({
      route,
      subject_id: source.subject,
      slot_id: source.slot,
      candidate_id,
    }));
    if ((await withPublicStatementReader(() => hiddenCandidateKeys(client, keys))).size) return false;
    const sources = await candidateSources(client, keys);
    if (keys.some(({ subject_id, candidate_id }) => !sources.has(`${subject_id}\n${candidate_id}`))) return false;
    const proofs = page.map((id) => ({ id, source: sources.get(`${source.subject}\n${id}`) ?? null }));
    if ((await fencedIds(client, routeKey, proofs, true)).size) return false;
  }
  return true;
}

/** Freeze choices from retained Context policy and reconcile both mirrors against the parked Global cut. */
export function contextRelationRepair(pool: Pool, routeKey: Uint8Array): RepairProjectedRelation {
  const authorizeSources: RepairProjectedRelation['authorizeSources'] = (client, source, candidates) =>
    currentRelationRepairSources(client, routeKey, source, candidates);

  async function readPayloads(source: RelationPublicationSource, changes: RelationRepairChange[]) {
    if (!source.needsPayloads) return changes;
    return withReadTransaction(pool, async (client) => {
      const candidates = [...new Set(changes.map(({ statement }) => statement))];
      if (!(await authorizeSources(client, source, candidates))) return;
      const identity = await holderFacts(client, source.subject);
      const holder = holderKeys(identity.facts, identity.type);
      const payloads = new Map<string, object>();
      for (let offset = 0; offset < candidates.length; offset += 100) {
        const rows = await readRepairPayloads.run(client, {
          route: routeOf(source.subject)!,
          subject_id: source.subject,
          slot_id: source.slot,
          candidates: candidates.slice(offset, offset + 100),
        });
        for (const { candidate_id, statement } of rows)
          if (statement && typeof statement === 'object' && !Array.isArray(statement))
            payloads.set(candidate_id!, statement);
      }
      const delivery: RelationRepairChange[] = [];
      for (const change of changes) {
        const statement = payloads.get(change.statement);
        if (!statement) return;
        const payload = relationRepairPayload(change, statement, holder);
        if (!payload) return;
        delivery.push({ ...change, ...payload, source_key_revision: identity.revision });
      }
      return delivery;
    });
  }

  async function readUnapplied(
    source: RelationPublicationSource,
    page: RelationRepairPage,
    withdrawn: ReadonlySet<string>,
  ) {
    return withReadTransaction(pool, async (client) => {
      const changes = source.changes.filter(({ statement }) => !withdrawn.has(statement));
      const candidates = [...new Set(changes.map(({ statement }) => statement))];
      if (source.localCredit?.action !== 'withdraw' && !(await authorizeSources(client, source, candidates))) {
        // A later native withdrawal owns removal of every previously sent
        // page. Never infer supersession from lost authority or a missing row.
        if (
          source.localCredit?.action === 'restore' &&
          (
            await supersededRestore.run(client, {
              route: routeOf(source.subject)!,
              subject_id: source.subject,
              slot_id: source.slot,
              candidate_id: candidates[0]!,
              security_revision: String(source.securityRevision),
            })
          )?.candidate_id === candidates[0]
        )
          return [];
        return;
      }
      const terminals = await relationPublicationTargets(client, { ...source, changes });
      const overlay = page.contexts.flatMap(({ context, membership }) =>
        source.changes.flatMap((change, index) =>
          withdrawn.has(change.statement)
            ? []
            : [
                {
                  ...change,
                  context_id: context,
                  present: membership[index] !== 'A',
                  suppressed: membership[index] === 'S',
                },
              ],
        ),
      );
      if (source.localCredit) return unappliedRelationChanges(client, source, terminals, overlay);
      const unapplied = await unappliedRelationChanges(client, source, terminals, [...changes, ...overlay]);
      if (unapplied.some(({ change }) => change.context_id === undefined || change.context_id === GLOBAL_CONTEXT))
        return;
      return unapplied;
    });
  }
  return {
    authorizeSources,
    readPayloads,
    plan: (source, afterContext) =>
      withReadTransaction(pool, async (client) => {
        const route = routeOf(source.subject)!;
        const candidates = [...new Set(source.changes.map(({ statement }) => statement))];
        const { partition } = await partitionReadClientObservation(client, partitionOf(route));
        if (partition.writeState !== 'active') return;
        const pageSize = Math.max(1, Math.min(64, Math.floor(64 / source.changes.length)));
        if (source.localCredit) {
          const restoring = source.localCredit.action === 'restore';
          const rows = await readLocalReplacements.run(client, {
            route,
            subject_id: source.subject,
            slot_id: source.slot,
            candidate_id: candidates[0]!,
            global_context: GLOBAL_CONTEXT,
            after: afterContext,
            through: source.localCredit.through,
            page_size: pageSize,
          });
          if (!rows.length) return null;
          const page: RelationRepairPage = { through: rows.at(-1)!.context_id!, contexts: [] };
          for (const row of rows) {
            if (!row.registered) continue;
            if (restoring) {
              if (!row.selected || row.state === 'gone') continue;
              if (row.state !== 'retained') return;
            }
            // A local pin may have been removed while hidden, producing
            // no further link event. Probe both old mirrors even then.
            page.contexts.push({
              context: row.context_id!,
              membership: (restoring ? 'P' : 'A').repeat(source.changes.length),
            });
          }
          return page;
        }
        const contexts = await readRepairContexts.run(client, {
          route,
          subject_id: source.subject,
          slot_id: source.slot,
          property: source.changes[0]!.property,
          after: afterContext ?? NIL_UUID,
          candidates,
          page_size: pageSize,
        });
        if (!contexts.length) return null;
        const page: RelationRepairPage = { through: contexts.at(-1)!.context_id!, contexts: [] };
        for (const row of contexts) {
          if (row.state === 'unavailable') return;
          if (row.state !== 'retained') continue;
          const replacement = new Set(
            ((row.selection ?? []) as { candidate: string; rank: string }[])
              .filter(({ rank }) => rank === 'normal' || rank === 'preferred')
              .map(({ candidate }) => candidate),
          );
          const rejected = new Set(row.rejected ?? []);
          const suppressed = row.mode === 'suppress' || (row.mode === null && row.default_suppressed);
          const context = row.context_id!;
          const membership = source.changes
            .map((change) => {
              const selected =
                row.mode === 'replace'
                  ? replacement.has(change.statement)
                  : change.present && !suppressed && !rejected.has(change.statement);
              const desired = contextRelationMembership(change, context, change.present, selected);
              return !desired.present ? 'A' : desired.suppressed ? 'S' : 'P';
            })
            .join('');
          page.contexts.push({ context, membership });
        }
        return page;
      }),
    async apply(envelope, source, attempt, page, withdrawn) {
      if (!page.contexts.length || source.changes.every(({ statement }) => withdrawn.has(statement))) return true;
      const missing = await readUnapplied(source, page, withdrawn);
      if (!missing || !missing.length) return missing !== undefined;
      const delivery = await readPayloads(
        source,
        missing.map(({ change }) => change),
      );
      if (!delivery) return false;
      await applyRelationProjection(
        pool,
        [
          repairInput(
            envelope,
            source,
            delivery,
            missing.map(({ receiver }) => receiver),
          ),
        ],
        {
          ...attempt,
          source: { subject: source.subject, slot: source.slot },
          ...(source.localCredit?.action === 'withdraw' && { localAbsence: source.changes[0]!.statement }),
          ...(source.needsPayloads ? { authorizeSources } : {}),
        },
      );
      return (await readUnapplied(source, page, withdrawn))?.length === 0;
    },
  };
}

async function applyLinkBatch(pool: Pool, envelopes: readonly Envelope[]): Promise<void> {
  await applyRelationProjection(pool, envelopes);
  const merges = envelopes.flatMap((envelope) =>
    envelope.events.flatMap((event) => {
      if (event.type !== SUBJECT_MERGED) return [];
      const data = event.data as { id: string; survivor: string };
      return [data];
    }),
  );
  const agentLinks = await accountAgentsForSubjects(
    pool,
    merges.map((event) => event.survivor),
  );
  const verificationBySubject = new Map<string, { account: string; receipt: string }>();
  for (const event of merges) {
    const link = agentLinks.get(event.survivor);
    if (link?.verified && link.receipt_id && link.agent_id === event.id)
      verificationBySubject.set(event.survivor, { account: link.account, receipt: link.receipt_id });
  }
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type === LINK_KEYS_CHANGED) {
        const data = event.data as LinkKeysChanged;
        if (data.installed) await reconcileInstalledDate(pool, data, data.installed);
        else if (data.direction === 'holder') await reemitHolderKeys(pool, data);
        else await reemitTargetKeys(pool, data);
      } else if (event.type === LINKS_VISIBILITY_CHANGED) {
        await applyVisibilityPage(pool, event.data as LinksVisibilityChanged);
      }
    }
  }
  const moved = new Set<string>();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type === SUBJECT_MERGED) {
        const data = event.data as { id: string; survivor: string };
        if (moved.has(data.id)) continue;
        const verification = verificationBySubject.get(data.survivor);
        if (await moveMergePage(pool, data.id, data.survivor, undefined, verification)) moved.add(data.id);
      } else if (event.type === LINKS_MOVING) {
        const data = event.data as {
          id: string;
          survivor: string;
          cursor: string[];
          verification?: { account: string; receipt: string };
        };
        if (moved.has(data.id)) continue;
        if (await moveMergePage(pool, data.id, data.survivor, data.cursor, data.verification)) moved.add(data.id);
      }
    }
  }
}

// A target key change can run before the inverse exists and therefore miss
// this holder. Ordered recovery checks after the inverse commits, when any
// later rename can find the edge. Refresh cannot recreate a withdrawn edge.
async function reconcileInitialTarget(pool: Pool, envelope: Envelope, sparse?: SparseRelationDispatch) {
  const link = initialLink([envelope]);
  if (!link) return;
  const [row] = (await readOutboundForTargetReemit.run(pool, {
    route: link.route,
    links: [
      {
        subject_id: link.subject,
        context_id: GLOBAL_CONTEXT,
        property: link.edge.property,
        statement_id: link.edge.statement,
        filter_value: NIL_UUID,
      },
    ],
  })) as OutboundProjectionRow[];
  if (
    !row ||
    row.target !== link.target ||
    row.outbound_order !== 'name' ||
    row.source_revision !== 1 ||
    Number(row.source_security_revision) !== 0
  )
    return;
  const current = await withReadTransaction(pool, async (client) => {
    const target = (await readLinkTargetNames(client, [link.target])).get(link.target);
    if (!target || (row.target_type === target.type && row.order_key === labelOrderKey(target.labels))) return;
    const [state] = await readSubjectPageStates(client, partitionOf(routeOf(link.target)!), [link.target]);
    if (state?.visibility === 'visible' && !state.redirect && state.revision > row.target_revision)
      return { type: target.type, order: labelOrderKey(target.labels), revision: state.revision };
  });
  if (!current) return;
  await applyOutboundChanges(
    pool,
    [
      {
        ...outboundProjectionRow(row),
        refreshKeys: 'target',
        targetRevision: current.revision,
        targetOrderKey: current.order,
        targetType: current.type,
      },
    ],
    undefined,
    sparse && { reconcile: sparse },
  );
}

/** Preserve ordinary prefix coalescing between independently delivered envelopes. */
async function applyOrderedLinkBatch(
  pool: Pool,
  envelopes: readonly Envelope[],
  destinations: RelationDestinations,
  initial?: ReturnType<typeof initialLinkPage>,
  invitation?: string,
): Promise<number> {
  if (
    !envelopes.some(
      (envelope) =>
        mayHaveMinimizedRelationPublication(envelope) || envelope.events.some((event) => event.type === LINKS_CHANGED),
    )
  ) {
    await applyLinkBatch(pool, envelopes);
    return envelopes.length;
  }
  const delivered = await readOrdinaryLinkDeliveries(pool, envelopes[0]!, envelopes.at(-1)!);
  if (initial && !delivered.size) {
    const link = initialLink(envelopes);
    if (link && partitionOf(routeOf(link.target)!) !== link.origin.partition) {
      const outbound = newestOutboundChanges([link.origin]).get(link.origin.partition);
      if (outbound?.length === 1) {
        const invited = link.eventId === invitation;
        // A pre-commit refusal can race an earlier receiver or checkpoint.
        // Keep its ordinary fallback behind the same page claim.
        const pages = { ...ordinaryLinkPages(link.origin), requireDirect: invited };
        const joined: { status?: 'joined' | 'solo' | 'retry'; private?: boolean } = {};
        try {
          await applyOutboundChanges(pool, outbound, undefined, pages, link, async (holder) => {
            joined.status = await initial.join(link, holder, invited);
            joined.private = 'through' in (await holder);
          });
          if (joined.status === 'joined') return envelopes.length;
          // Only an existing discovery invitation can split this grant.
          if (invited) return 0;
          await destinations.run(partitionOf(routeOf(link.target)!), () =>
            applyChanges(pool, newestChanges([link.origin])),
          );
          if (joined.status === 'retry' || joined.private) await reconcileInitialTarget(pool, link.origin);
          return envelopes.length;
        } catch (error) {
          if (!invited || !(error instanceof RelationPublicationSourceUnavailableError)) throw error;
        }
      }
    }
  }
  let start = 0;
  for (let index = 0; index < envelopes.length; index++) {
    const envelope = envelopes[index]!;
    const receipt = delivered.get(String(envelope.position));
    if (!receipt) continue;
    if (start < index) await applyLinkBatch(pool, envelopes.slice(start, index));
    const already = ordinaryLinkPages(envelope, receipt);
    if (!already.pages.has('complete')) {
      if (!relationRelayFootprint(envelope)?.ordinary) return index;
      const link = initial && index === 0 && initialLink(envelopes);
      if (
        link &&
        link.origin === envelope &&
        already.pages.size === 1 &&
        already.pages.has(`in:${partitionOf(routeOf(link.target)!)}:0`)
      ) {
        // Inverse-first discovery installed just the other home. Recover
        // the sole outstanding holder under this source's own grant.
        const outbound = newestOutboundChanges([envelope]).get(envelope.partition);
        if (outbound?.length !== 1) throw new RelationPublicationSourceUnavailableError();
        await applyOutboundChanges(pool, outbound, undefined, already, link);
      } else await applyRelationProjection(pool, [envelope], undefined, already);
      await reconcileInitialTarget(pool, envelope);
    }
    start = index + 1;
  }
  if (start < envelopes.length) await applyLinkBatch(pool, envelopes.slice(start));
  return envelopes.length;
}

async function applySparseOrdinaryLinkBatch(pool: Pool, envelope: Envelope, dispatch: SparseRelationDispatch) {
  const delivered = await readOrdinaryLinkDeliveries(pool, envelope, envelope);
  const pages = ordinaryLinkPages(envelope, delivered.get(String(envelope.position)), dispatch);
  try {
    await applyRelationProjection(pool, [envelope], undefined, pages);
    // A later birth can already hold its old target name while an earlier
    // publication is parked. No ordered replay revisits a complete page.
    if (pages.expected.every((page) => pages.pages.has(page))) await reconcileInitialTarget(pool, envelope, dispatch);
    await completeOrdinaryLinkDelivery(pool, pages);
  } catch (error) {
    if (!(error instanceof RelationPublicationSourceUnavailableError)) throw error;
  }
}

/** The sparse repair owns completion once a deferred projection has applied the Global cut. */
export function linkProjection(
  pool: Pool,
  repair?: RepairProjectedRelation,
  {
    repairSteps = 1,
    receivePageDependencies = false,
    destinations = createRelationDestinations(),
  }: { repairSteps?: number; receivePageDependencies?: boolean; destinations?: RelationDestinations } = {},
): Relay {
  const unaffected = (envelopes: readonly Envelope[]) =>
    linksUnaffected(envelopes) && !envelopes.some(mayHaveMinimizedRelationPublication);
  const initial = initialLinkPage(
    pool,
    async (target, origins, dependencies) => {
      const partition = partitionOf(routeOf(target.id)!);
      const inbound = newestChanges(origins);
      if (inbound.length !== origins.length || inbound.some((change) => change.subjectId !== target.id)) return false;
      try {
        await destinations.run(partition, () =>
          applyChangesAtHome(pool, partition, inbound, undefined, undefined, {
            ...target,
            dependencies: receivePageDependencies ? dependencies : [],
          }),
        );
        return true;
      } catch (error) {
        if (!(error instanceof RelationPublicationSourceUnavailableError)) throw error;
        return false;
      }
    },
    receivePageDependencies,
  );
  return {
    consumer: LINKS_CONSUMER,
    projectionPage: { unaffected, receive: initial.receive },
    async scanPriority(client) {
      try {
        const demand = await scanLinkReadDemand.run(client, { consumer: LINKS_CONSUMER });
        initial.priority(demand.length > 0);
        return demand;
      } catch (error) {
        initial.priority(true);
        throw error;
      }
    },
    async blockedHomes(client, homes) {
      const waits = await readRelationWaits(client, LINKS_CONSUMER, homes);
      return new Set(
        waits
          .filter(
            (wait) =>
              wait.barrier ||
              wait.basis_state === 'unavailable' ||
              (!wait.pending_through && !wait.deferred_position && wait.basis_state !== 'changed'),
          )
          .map(({ partition_no }) => partition_no),
      );
    },
    run: (partition, trace) =>
      projectBatch(pool, {
        consumer: LINKS_CONSUMER,
        partition,
        noEffects: unaffected,
        apply: async (envelopes) => {
          const invitation = initial.take(partition);
          const next = await relationPublicationIndex(pool, envelopes);
          if (next !== 0)
            return {
              appliedEnvelopes: await applyOrderedLinkBatch(
                pool,
                next === -1 ? envelopes : envelopes.slice(0, next),
                destinations,
                next === -1 ? initial : undefined,
                invitation,
              ),
            };
          if (!repair) throw new Error('Context relation projection requires a repair worker');
          const origin = envelopes[0]!;
          const deadline = performance.now() + 50;
          const advance = (envelope: Envelope, sparseDispatch?: SparseRelationDispatch) =>
            stepRelationPublication(
              pool,
              envelope,
              (source, attempt, withdrawn) =>
                applyGlobalRelationCut(pool, envelope, source, attempt, withdrawn, repair),
              repair,
              sparseDispatch,
            );
          for (let step = 0; step < repairSteps; step++) {
            const result = await advance(origin);
            if (result === 'complete') {
              await applyLinkBatch(pool, [
                { ...origin, events: origin.events.filter((event) => !isRelationPublicationEvent(event)) },
              ]);
              return { appliedEnvelopes: 1 };
            }
            if (performance.now() >= deadline) break;
            if (result === 'waiting') {
              let sparse = await scanRelationPublications(pool, LINKS_CONSUMER, envelopes);
              while (sparse && performance.now() < deadline) {
                if (sparse.ordinary) {
                  await applySparseOrdinaryLinkBatch(pool, sparse.envelope, sparse);
                  break;
                }
                let stalled = false;
                for (let remaining = step; remaining < repairSteps; remaining++) {
                  const progress = await advance(sparse.envelope, sparse);
                  if (progress === 'waiting' || progress === 'withheld') {
                    if (progress === 'withheld') await sparse.defer();
                    stalled = true;
                  }
                  if (progress !== 'advanced' || performance.now() >= deadline) break;
                }
                if (!stalled || !sparse.deferred || performance.now() >= deadline) break;
                sparse = await scanRelationPublications(pool, LINKS_CONSUMER, envelopes, { resumeDeferred: false });
              }
              break;
            }
          }
          return { appliedEnvelopes: 0 };
        },
        ...(trace ? { trace } : {}),
      }),
  };
}

/** Keep the receiver decision behind Subject authorization and redirects, even when the
 * Context owner observed both on the same snapshot. Each closing read observes them again. */
async function relationContext(
  client: PoolClient,
  context: string,
  range: RelationRange,
): Promise<{ defaults: ContextRecord['defaults']; assertReady?: () => Promise<void> }> {
  if (context === GLOBAL_CONTEXT) return { defaults: {} };
  const read = contextAccess().readRelationContext;
  if (read) {
    const proof = await read(client, context, range);
    if (!proof) throw new SubjectNotFoundError();
    if (!proof.pending) return { defaults: proof.defaults };
    return {
      defaults: proof.defaults,
      assertReady() {
        throw new SubjectProjectionPreparingError('subject', 'initial', 'context-relation-publication');
      },
    };
  }
  const defaults = await readContextDefaultsSnapshot(client, context);
  if (defaults === null) throw new SubjectNotFoundError();
  return { defaults, assertReady: () => requireRelationRanges(client, [range]) };
}

type EmptyInverseRanges = { ranges: readonly RelationRange[]; properties: Set<string> };

async function excludePendingPeers(client: PoolClient, peers: EmptyInverseRanges) {
  const ranges = peers.ranges.filter(({ property }) => property !== null && peers.properties.has(property));
  for (const { property } of await pendingRelationRanges(client, ranges)) {
    if (property === null) peers.properties.clear();
    else peers.properties.delete(property);
  }
}

type CurrentRelationRow = {
  subject: string;
  property: string;
  candidate: string;
  body: unknown;
  release: string;
  revision: number;
  source: Source | null;
};

type InverseClose = {
  scanned: readonly string[];
  pending: string[];
  observe?: (statements: ReadonlyMap<string, Statement>, terminalHolders: ReadonlySet<string>) => Promise<void>;
};

/** Current selected statements, keyed across source homes and never copied from link projections. */
export async function currentRelationStatements(
  pool: Pool,
  entries: readonly { subject: string; property: string; statement: string }[],
  context: string,
  routeKey: Uint8Array,
  deadline: number,
  range: RelationRange,
  emptyGroup?: EmptyInverseRanges,
  close?: InverseClose,
): Promise<Map<string, Statement>> {
  const result = new Map<string, Statement>();
  if (entries.length === 0 && context === GLOBAL_CONTEXT && !close?.scanned.length) return result;
  function add(row: CurrentRelationRow, release: Release) {
    const fact: FactRow = {
      kind: 'statement',
      property: row.property,
      language: null,
      statement_id: row.candidate,
      operation: 'assert',
      body: row.body,
      fact_release: row.release,
      fact_revision: row.revision,
    };
    const statement = resolveItem(row.subject, [fact], '', factDataTypes(release, [fact]), {
      revision: row.revision,
      release: row.release,
      context,
    }).statements[row.property]?.[0];
    if (statement) result.set(`${row.subject}/${row.candidate}`, statement);
  }
  const homes = new Set(entries.map((entry) => partitionOf(routeOf(entry.subject)!)));
  const releases = new Map<string, Release>();
  const pageRead = range.inbound && inPublicStatementScope() && !hasQueryAccounting(pool) && !currentReadSnapshot(pool);
  const rows = await withReadTransaction(
    pool,
    async (client) => {
      // The scan is already released. On a public page, check every scanned
      // holder on this fresh snapshot before accepting even an empty selection.
      if (close?.scanned.length) {
        close.pending = await pendingMergeSources(pool, close.scanned, deadline);
        if (close.pending.length) return [];
      }
      const { defaults, assertReady } = await relationContext(client, context, range);
      if (assertReady) await assertReady();
      // Keep each peer's second receiver observation. Pending work invalidates
      // only the shortcut, leaving the first property's own outcome intact.
      if (emptyGroup) await excludePendingPeers(client, emptyGroup);
      if (entries.length === 0) return [];
      // Bind every addressed source home on one snapshot before probing current native facts.
      await partitionReadClients(client, [...homes]);
      const current = (await currentRelations.run(client, {
        context_id: context,
        defaults,
        entries: entries.map((entry) => ({
          route: routeOf(entry.subject)!,
          home: partitionOf(routeOf(entry.subject)!),
          id: entry.subject,
          property: entry.property,
          candidate: entry.statement,
        })),
        ...(await statementAudience(client)),
      })) as CurrentRelationRow[];
      // Verify the exact published base rows on the current fact snapshot.
      // Never fetch cold bodies or resolve a composition while holding it.
      if (pageRead && !current.some(({ source }) => source && 'field_group' in source)) {
        const warm = [...new Set(current.map(({ release }) => release))].filter(verifiedBaseReleaseBody);
        for (const [digest, release] of await readBaseReleases(client, warm, false, 0))
          if (release) releases.set(digest, release);
        // Resolve only a complete native set here. Cold or imported facts
        // must release this checkout before any further reads.
        if (close?.observe && current.every((row) => releases.has(row.release))) {
          for (const row of current) add(row, releases.get(row.release)!);
          await close.observe(result, new Set(current.map((row) => row.subject)));
          return [];
        }
      }
      return current;
    },
    deadline,
    { batchTransactionSetup: !!close },
  );
  const tuples = new Map<string, ReturnType<typeof sourceTuple>>();
  for (const row of rows)
    if (row.source && 'field_group' in row.source) {
      const tuple = sourceTuple(routeKey, row.source);
      tuples.set(fenceKey(tuple), tuple);
    }
  const tupleHomes = new Map<number, ReturnType<typeof sourceTuple>[]>();
  for (const tuple of tuples.values()) {
    const home = partitionOf(tuple.route);
    const group = tupleHomes.get(home) ?? [];
    group.push(tuple);
    tupleHomes.set(home, group);
  }
  const gone = new Set<string>();
  for (const [home, group] of tupleHomes)
    for (let offset = 0; offset < group.length; offset += 100) {
      requireAccessDeadline(deadline);
      for (const fence of await readAnchoredFences(pool, home, group.slice(offset, offset + 100), deadline))
        if (fence.takenDown) gone.add(fenceKey(fence));
    }
  for (const row of rows) {
    if (row.source && 'field_group' in row.source && gone.has(fenceKey(sourceTuple(routeKey, row.source)))) continue;
    let release = releases.get(row.release);
    if (!release) {
      release = (await withReadTransaction(pool, (client) => readRelease(client, row.release), deadline)) ?? undefined;
      if (!release) continue;
      releases.set(row.release, release);
    }
    add(row, release);
  }
  requireAccessDeadline(deadline);
  return result;
}

/** Visible merged originals and the survivor each one redirects to; a hidden original names nothing. */
async function relatedSurvivors(pool: Pool, ids: readonly string[], deadline: number): Promise<Map<string, string>> {
  const subjects = ids.filter((id) => routeOf(id) !== null);
  const survivors = new Map<string, string>();
  if (subjects.length === 0) return survivors;
  // Keep both ends of a redirect on one snapshot. The authorized Summary
  // reader owns the requested labels, so this probe only needs identity.
  return withReadTransaction(
    pool,
    async (client) => {
      const originals = await loadRelatedIdentities(client, subjects);
      const pending = new Set<string>();
      for (const { visibility, redirect } of originals.values())
        if (visibility === 'visible' && redirect && !originals.has(redirect)) pending.add(redirect);
      const targets = pending.size ? await loadRelatedIdentities(client, [...pending]) : originals;
      for (const [id, { visibility, redirect }] of originals)
        if (
          visibility === 'visible' &&
          redirect &&
          (originals.get(redirect) ?? targets.get(redirect))?.visibility === 'visible'
        )
          survivors.set(id, redirect);
      return survivors;
    },
    deadline,
  );
}

function relationDateEligible(release: Release, property: string | null, context: string): boolean {
  const group = property === null ? undefined : release.properties[property]?.relation?.group;
  return (
    context === GLOBAL_CONTEXT &&
    (group === 'order' ||
      group === 'derivation' ||
      group === 'world' ||
      group === 'membership' ||
      group === 'association')
  );
}

/** Keep the selected date on the relation row, outside all related/qualifier summaries. */
function takeRelationDates(summaries: Map<string, DisplaySummary | null>): Map<string, string> {
  const dates = new Map<string, string>();
  for (const [id, summary] of summaries) {
    if (!summary?.date) continue;
    const { date, ...display } = summary;
    summaries.set(id, display);
    dates.set(id, date);
  }
  return dates;
}

/** A merged original keeps its id and carries the survivor's authorized summary, naming that survivor. */
function relatedEntries(
  ids: readonly string[],
  summaries: ReadonlyMap<string, SubjectSummary | null>,
  survivors: ReadonlyMap<string, string>,
): Record<string, RelatedSubjectSummary> {
  return Object.fromEntries(
    ids.flatMap((id): [string, RelatedSubjectSummary][] => {
      const survivor = survivors.get(id);
      const summary = summaries.get(survivor ?? id);
      if (!summary) return [];
      return [[id, survivor === undefined ? summary : { ...summary, redirect: survivor }]];
    }),
  );
}

function statementItems(statement: Statement): string[] {
  return [statement, ...statement.qualifiers, ...statement.references.flatMap((reference) => reference.parts)].flatMap(
    (snak) =>
      snak.property.data_type === 'wikibase-item' &&
      snak.value.type === 'value' &&
      typeof snak.value.content === 'string'
        ? [snak.value.content]
        : [],
  );
}

function externalRelationValue(statement: Statement): string | null {
  const value = statement.qualifiers.find(
    (qualifier) =>
      qualifier.property.id === 'schema:sameAs' &&
      qualifier.value.type === 'value' &&
      typeof qualifier.value.content === 'string' &&
      /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(qualifier.value.content),
  )?.value;
  return value?.type === 'value' && typeof value.content === 'string' ? value.content : null;
}

function localRelationTarget(statement: Statement): string | null {
  const value = statement.value;
  return value.type === 'value' && typeof value.content === 'string' && routeOf(value.content) !== null
    ? value.content
    : null;
}

/** A concealed related value is omitted together with its label; it never becomes a readable raw id. */
export function disclosedRelationStatement(
  statement: Statement,
  summaries: ReadonlyMap<string, SubjectSummary | null>,
): Statement | null {
  const disclosed = (snak: Pick<Statement, 'property' | 'value'>) =>
    snak.property.data_type !== 'wikibase-item' ||
    snak.value.type !== 'value' ||
    typeof snak.value.content !== 'string' ||
    !!summaries.get(snak.value.content);
  if (!disclosed(statement)) return null;
  return {
    ...statement,
    qualifiers: statement.qualifiers.filter(disclosed),
    references: statement.references.flatMap((reference) => {
      const parts = reference.parts.filter(disclosed);
      return parts.length ? [{ ...reference, parts }] : [];
    }),
  };
}

export type SubjectLink = {
  subject: string;
  property: string;
  statement: string;
  assertion?: Statement;
  /** Exact current slot identity, without authority or a correction payload. */
  creditSlot?: { property: string; target: string; key?: string };
  related?: Record<string, RelatedSubjectSummary>;
  type?: string;
  label?: string;
  date?: string;
  softwareRelease?: SoftwareReleaseInfo;
  summary?: SubjectSummary | null;
};
export type SubjectLinksPage = {
  links: SubjectLink[];
  workReleaseCards?: WorkReleaseCards;
  count?: { value: number; exact: boolean };
  partial?: boolean;
  freshness: { consistency: 'eventual'; target_seconds: 10; caught_up: boolean };
  next: string | null;
  component: { partition: number; epoch: number; position: bigint };
};

function validAfter(after: CursorKey[], property: string | null): boolean {
  if (after.length !== 3) return false;
  const [cursorProperty, source, statement] = after;
  if (typeof cursorProperty !== 'string' || (property === null && cursorProperty.length < 1)) return false;
  if (typeof source !== 'string' || typeof statement !== 'string') return false;
  if (!UUID.test(source) || !UUID.test(statement)) return false;
  return true;
}

type RelationStart = { position: string; subject?: string; statement?: string };

/** The indexed forward seeks are exclusive. Start immediately below the
 * requested assertion, including ties on both position and related Subject. */
function positionBoundary(start?: RelationStart, descending = false): CursorKey[] | undefined {
  if (!start) return;
  const key = positionKey(start.position);
  if (!start.subject || !start.statement) return [key, NIL_UUID, NIL_UUID];
  if (descending) return [key, start.subject, start.statement];
  const predecessor = (BigInt('0x' + start.statement.replaceAll('-', '')) - 1n).toString(16).padStart(32, '0');
  return [key, start.subject, predecessor.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5')];
}

export async function listSubjectLinks(
  pool: Pool,
  ring: KeyRing,
  options: {
    routeKey: Uint8Array;
    subject: string;
    context?: string;
    property: string | null;
    inverse?: Parameters<typeof takePublicInverseSet>[0];
    limit: number;
    filter?: string;
    qualifier?: { property: string; value: string };
    type?: string;
    language?: string;
    languages?: readonly string[];
    includeLabels?: boolean;
    authorizeSummary?: SummaryDependencies['authorize'];
    release?: Release;
    releasePin?: string;
    cursor?: string;
    start?: RelationStart;
    authorize: (client: PoolClient) => Promise<boolean>;
    prepareAuthorization?: () => Promise<AccessCheck>;
    deadline?: number;
    seen: readonly SessionComponent[];
    caughtUp?: RelatedLinkCoverage;
  },
): Promise<SubjectLinksPage> {
  const route = routeOf(options.subject);
  if (route === null) throw new SubjectNotFoundError();
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100)
    throw new RangeError('Invalid links page limit');
  if (options.qualifier && options.limit > 20) throw new RangeError('Qualified link pages accept at most 20 rows');
  const deadline = options.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const context = options.context ?? GLOBAL_CONTEXT;
  const range = { route, subject: options.subject, inbound: true, property: options.property };
  const languages = options.languages ?? languageRanges(null, options.language);
  const binding = linkPageBinding(
    'in',
    options,
    languages,
    options.releasePin ?? (options.release ? releaseDigest(options.release) : null),
  );
  const release =
    options.type || options.filter
      ? (options.release ?? (await activeRelease(pool, undefined, deadline))?.release)
      : undefined;
  const matches = (type: string) => !options.type || (!!release && matchesTarget(release, type, [options.type]));
  let cursor: { epoch: number; after: CursorKey[] } | null = null;
  if (options.cursor !== undefined) {
    const decoded = decodeCursor(ring, binding, options.cursor);
    if (!decoded.ok) throw new PageCursorError(decoded.reason);
    if (!validAfter(decoded.after, options.property)) throw new PageCursorError('invalid');
    cursor = decoded;
  }
  const after = cursor?.after ?? positionBoundary(options.start);
  const peers =
    options.inverse &&
    options.property !== null &&
    options.caughtUp !== undefined &&
    !after &&
    options.qualifier === undefined &&
    options.filter === undefined &&
    options.type === undefined &&
    !currentReadSnapshot(pool) &&
    !hasQueryAccounting(pool)
      ? takePublicInverseSet(options.inverse, options.subject, options.property, options.limit, context)
      : undefined;
  const peerRanges = peers?.peers.map((property) => ({ ...range, property })) ?? [];
  const emptyPeers = new Set<string>();
  let coverage = options.caughtUp ?? (await waitForRelatedSubjectLinks(pool, options.seen, options.subject, deadline));
  const readPage = async (refreshAuthorization = true) => {
    if (refreshAuthorization) await refreshStatementReaderAuthorization();
    const authorize =
      refreshAuthorization && options.prepareAuthorization ? await options.prepareAuthorization() : options.authorize;
    return withReadTransaction<{
      page: SubjectLinksPage;
      scannedMembers: string[];
      defaults: ContextRecord['defaults'];
    }>(
      pool,
      async (client) => {
        const { defaults, assertReady } = await relationContext(client, context, range);
        const identity = await readAuthorizedSubjectIdentity(pool, client, route, options.subject, authorize);
        if (!identity) throw new SubjectNotFoundError();
        if (identity.redirect) throw new SubjectRedirectError(options.subject, identity.redirect);
        if (assertReady) await assertReady();
        if (cursor && cursor.epoch !== identity.epoch) throw new PageCursorError('stale');
        const caughtUp =
          coverage === 'scope' ? !!(await readRelatedLinkCoverage(client, options.seen, options.subject)) : coverage;
        const afterSource = typeof after?.[1] === 'string' ? after[1] : NIL_UUID;
        const afterStatement = typeof after?.[2] === 'string' ? after[2] : NIL_UUID;
        const emptyLayer = async (layer: string, properties: string[]) => {
          const empty = await globalEmptyInversePeers.run(client, {
            route,
            subject_id: options.subject,
            context_id: layer,
            filter_value: NIL_UUID,
            after_order: '',
            after_source: afterSource,
            after_statement: afterStatement,
            properties,
          });
          return properties.filter((property) => empty.some((row) => row.property === property));
        };
        const group = !refreshAuthorization && caughtUp ? peers : undefined;
        // A retry after pending source work cannot carry evidence from its predecessor.
        emptyPeers.clear();
        let emptyLead = false;
        if (group && context !== GLOBAL_CONTEXT && options.property !== null) {
          // An empty scoped merge alone could hide suppressed keys. Physical absence
          // on both layers is independent of the page limit and of neighboring keys.
          const global = await emptyLayer(GLOBAL_CONTEXT, [options.property, ...group.peers]);
          if (global.length) {
            for (const property of await emptyLayer(context, global)) emptyPeers.add(property);
            emptyLead = emptyPeers.delete(options.property);
            await excludePendingPeers(client, { ranges: peerRanges, properties: emptyPeers });
          }
        }
        let scanCapped = false;
        let scanAfter: CursorKey[] | undefined;
        let rows: { subject: string; property: string; statement: string; type: string; order_key?: string }[];
        if (emptyLead) {
          rows = [];
        } else if (options.property === null) {
          rows = (await listInboundLinks.run(client, {
            context_id: context,
            route,
            subject_id: options.subject,
            after_property: typeof after?.[0] === 'string' ? after[0] : '',
            after_source: afterSource,
            after_statement: afterStatement,
            page_limit: options.limit + 1,
          })) as typeof rows;
        } else if (context === GLOBAL_CONTEXT && !options.qualifier) {
          const reader = preparedStatementClient(
            client,
            globalInboundLinksByProperty['~standard'].query.text,
            'semantic_global_inbound_page_v1',
          );
          rows = await globalInboundLinksByProperty.run(reader, {
            route,
            subject_id: options.subject,
            property: options.property,
            filter_value: options.filter ?? NIL_UUID,
            after_order: typeof after?.[0] === 'string' ? after[0] : '',
            after_source: afterSource,
            after_statement: afterStatement,
            page_limit: (options.type ? 4 * options.limit : options.limit) + 1,
          });
        } else {
          const projected = (await listInboundLinksByProperty.run(client, {
            context_id: context,
            route,
            subject_id: options.subject,
            property: options.property,
            filter_value: options.filter ?? NIL_UUID,
            after_order: typeof after?.[0] === 'string' ? after[0] : '',
            after_source: afterSource,
            after_statement: afterStatement,
            // A qualified Character lookup may need to pass stale projection entries while filling its
            // selected page. Its reader page is capped at 20, with one metadata row returned separately.
            page_limit: options.qualifier ? 21 : (options.type ? 4 * options.limit : options.limit) + 1,
            scan_limit: options.qualifier ? 20 : 0,
          })) as {
            subject: string | null;
            property: string | null;
            statement: string | null;
            type: string | null;
            order_key: string | null;
            scan_capped: boolean;
            scan_after_order: string | null;
            scan_after_source: string | null;
            scan_after_statement: string | null;
            metadata_only: boolean;
          }[];
          const metadata = projected.find((row) => row.metadata_only)!;
          scanCapped = metadata.scan_capped;
          if (scanCapped)
            scanAfter = [metadata.scan_after_order!, metadata.scan_after_source!, metadata.scan_after_statement!];
          rows = projected.flatMap((row) =>
            row.metadata_only
              ? []
              : [
                  {
                    subject: row.subject!,
                    property: row.property!,
                    statement: row.statement!,
                    type: row.type!,
                    order_key: row.order_key!,
                  },
                ],
          );
        }
        if (group && context === GLOBAL_CONTEXT)
          for (const property of await emptyLayer(GLOBAL_CONTEXT, group.peers)) emptyPeers.add(property);
        const privateRows = options.qualifier
          ? []
          : (
              await privateLinks(client, {
                subject: options.subject,
                inbound: true,
                property: options.property,
                crossProperty: options.property === null,
                after,
                limit: (options.type ? 4 * options.limit : options.limit) + 1,
              })
            ).entries.map((row) => ({
              subject: row.subject_id,
              property: row.property,
              statement: row.candidate_id,
              type: row.source_type,
              order_key: row.order_key,
            }));
        rows = [...rows, ...privateRows]
          .sort((a, b) => {
            const left = options.property === null ? a.property : 'order_key' in a ? String(a.order_key) : '';
            const right = options.property === null ? b.property : 'order_key' in b ? String(b.order_key) : '';
            return left < right
              ? -1
              : left > right
                ? 1
                : a.subject < b.subject
                  ? -1
                  : a.subject > b.subject
                    ? 1
                    : a.statement.localeCompare(b.statement);
          })
          .slice(0, options.qualifier ? 20 : (options.type ? 4 * options.limit : options.limit) + 1);
        const scanLimit = options.qualifier ? 20 : options.type ? 4 * options.limit : options.limit;
        const scanned = rows.slice(0, scanLimit);
        const scannedMembers = [...new Set(scanned.map((row) => row.subject))];
        const links: Omit<SubjectLink, 'label'>[] = [];
        let examined = 0;
        for (const row of rows.slice(0, scanLimit)) {
          examined++;
          if (matches(row.type))
            links.push({ subject: row.subject, property: row.property, statement: row.statement, type: row.type });
          if (!options.qualifier && links.length === options.limit) break;
        }
        const current = await currentRelationFacts(
          client,
          options.routeKey,
          links.map((link) => {
            const relationFilter = release?.properties[link.property]?.relation?.filter;
            return {
              subject: link.subject,
              property: link.property,
              candidate: link.statement,
              target: options.qualifier ? null : options.subject,
              value: 'value' as const,
              ...(options.qualifier ? { anyResolvedTarget: true } : {}),
              context,
              defaults,
              ...(options.filter === undefined ? {} : { filter: options.qualifier?.value ?? options.filter }),
              ...(options.qualifier
                ? { filterProperties: [options.qualifier.property] }
                : relationFilter === undefined
                  ? {}
                  : { filterProperties: Array.isArray(relationFilter) ? relationFilter : [relationFilter] }),
              requireRelation: true,
            };
          }),
        );
        const currentLinks = links.filter((link) =>
          current.has(
            currentRelationKey({ subject: link.subject, property: link.property, candidate: link.statement }),
          ),
        );
        const hasCurrentOverflow = !!options.qualifier && currentLinks.length > options.limit;
        const selectedLinks = options.qualifier ? currentLinks.slice(0, options.limit) : currentLinks;
        const last = hasCurrentOverflow
          ? rows.find(
              (row) =>
                row.subject === selectedLinks[options.limit - 1]?.subject &&
                row.statement === selectedLinks[options.limit - 1]?.statement,
            )
          : rows[examined - 1];
        return {
          page: {
            links: selectedLinks,
            freshness: {
              consistency: 'eventual',
              target_seconds: FRESHNESS_TARGET_SECONDS,
              caught_up: caughtUp,
            },
            ...(scanCapped && !hasCurrentOverflow ? { partial: true } : {}),
            next:
              hasCurrentOverflow && last
                ? encodeCursor(ring, binding, {
                    epoch: identity.epoch,
                    after: [last.order_key!, last.subject, last.statement],
                  })
                : scanCapped && scanAfter
                  ? encodeCursor(ring, binding, { epoch: identity.epoch, after: scanAfter })
                  : rows.length > examined && last
                    ? encodeCursor(ring, binding, {
                        epoch: identity.epoch,
                        after: [
                          options.property === null ? last.property : 'order_key' in last ? String(last.order_key) : '',
                          last.subject,
                          last.statement,
                        ],
                      })
                    : null,
            component: { partition: identity.partitionNo, epoch: identity.epoch, position: BigInt(identity.position) },
          },
          scannedMembers,
          defaults,
        };
      },
      deadline,
      { batchTransactionSetup: !!peers },
    );
  };
  const includeLabels = options.includeLabels ?? options.property !== null;
  const needRelease = includeLabels || options.type || options.authorizeSummary;
  function summaryKeys(page: SubjectLinksPage, statements: ReadonlyMap<string, Statement>, release?: Release) {
    const current = [...statements.values()];
    // Resolve current targets before optional summaries spend the related-read budget.
    const targets = options.qualifier
      ? []
      : current.flatMap((statement) => {
          const target = localRelationTarget(statement);
          return target && target !== options.subject ? [target] : [];
        });
    return [
      ...new Set([
        ...targets,
        ...(release ? [...page.links.map((link) => link.subject), ...current.flatMap(statementItems)] : []),
      ]),
    ].slice(0, 256);
  }
  let snapshot = await readPage(options.caughtUp === undefined);
  type Related = { ids: string[]; survivors: Map<string, string> };
  const closePage = async (
    probe: boolean,
  ): Promise<{ pending: string[] } | { statements: Map<string, Statement>; related: Related | undefined }> => {
    const { page, scannedMembers } = snapshot;
    let related: Related | undefined;
    const scanned = probe ? scannedMembers : [];
    const close: InverseClose = { scanned, pending: [] };
    const active = needRelease && options.release;
    if (peers && active) {
      close.observe = async (statements, terminalHolders) => {
        const ids = summaryKeys(page, statements, active);
        // current-relations-read proved these exact holders visible and
        // unredirected here. Keep all their positions for the later Access batch.
        const unknown = ids.filter((id) => !terminalHolders.has(id));
        related = { ids, survivors: await relatedSurvivors(pool, unknown, deadline) };
      };
    }
    if (!peers && scanned.length) {
      const pending = await pendingMergeSources(pool, scanned, deadline);
      if (pending.length) return { pending };
    }
    const statements = await currentRelationStatements(
      pool,
      page.links,
      context,
      options.routeKey,
      deadline,
      range,
      emptyPeers.size && context !== GLOBAL_CONTEXT ? { ranges: peerRanges, properties: emptyPeers } : undefined,
      peers ? close : undefined,
    );
    return close.pending.length ? { pending: close.pending } : { statements, related };
  };
  let closed = await closePage(true);
  while ('pending' in closed) {
    if (Date.now() >= deadline) {
      snapshot.page.freshness.caught_up = false;
    } else {
      coverage = await waitForRelatedSubjectLinks(pool, options.seen, options.subject, deadline, closed.pending);
      // Even an unready wait can outlive evidence or a grant. Reopen the
      // selection and discard every observation from the previous attempt.
      snapshot = await readPage();
    }
    closed = await closePage(snapshot.page.freshness.caught_up);
  }
  const page = snapshot.page;
  const { statements, related } = closed;
  const summaryRelease = needRelease
    ? (options.release ?? (await activeRelease(pool, undefined, deadline))?.release)
    : undefined;
  const relatedIds = related?.ids ?? summaryKeys(page, statements, summaryRelease);
  const survivors = related?.survivors ?? (await relatedSurvivors(pool, relatedIds, deadline));
  const summaryIds = [...new Set(relatedIds.map((id) => survivors.get(id) ?? id))];
  const history =
    options.authorizeSummary &&
    includeLabels &&
    context === GLOBAL_CONTEXT &&
    page.freshness.caught_up &&
    options.property === 'rezics:releaseOfSoftware' &&
    options.type === 'rezics:SoftwareRelease' &&
    options.limit <= 12 &&
    !options.qualifier &&
    !options.filter;
  let software: Map<string, SoftwareReleaseInfo> | undefined;
  const summaries = summaryRelease
    ? await readSubjectSummaries(
        {
          client: pool,
          pool,
          routeKey: options.routeKey,
          deadline,
          release: summaryRelease,
          authorize: options.authorizeSummary ?? (async () => false),
        },
        summaryIds,
        {
          languages,
          ...(history
            ? {
                async observeReleaseHolders(client: PoolClient, admitted: ReadonlyMap<string, SubjectSummary | null>) {
                  try {
                    software = await readSoftwareReleaseHistory(client, admitted, {
                      application: options.subject,
                      links: page.links,
                      statements,
                      routeKey: options.routeKey,
                      release: summaryRelease,
                      definitions: options.releasePin ?? releaseDigest(summaryRelease),
                    });
                  } catch {
                    // Optional details cannot justify removing independently admitted links.
                    software = undefined;
                  }
                },
              }
            : {}),
          ...(options.authorizeSummary && relationDateEligible(summaryRelease, options.property, context)
            ? { publicationDateFor: new Set(page.links.map(({ subject }) => survivors.get(subject) ?? subject)) }
            : {}),
        },
      )
    : new Map<string, SubjectSummary | null>();
  const dates = takeRelationDates(summaries);
  for (const [id, survivor] of survivors) summaries.set(id, summaries.get(survivor) ?? null);
  requireAccessDeadline(deadline);
  const links = page.links.flatMap((link): SubjectLink[] => {
    const current = statements.get(`${link.subject}/${link.statement}`);
    if (!current) return [];
    if (
      current.value.type !== 'value' ||
      typeof current.value.content !== 'string' ||
      (!options.qualifier && (survivors.get(current.value.content) ?? current.value.content) !== options.subject) ||
      (options.qualifier
        ? !current.qualifiers.some(
            (snak) =>
              snak.property.id === options.qualifier!.property &&
              snak.value.type === 'value' &&
              snak.value.content === options.qualifier!.value,
          )
        : options.filter &&
          !current.qualifiers.some((snak) => snak.value.type === 'value' && snak.value.content === options.filter))
    )
      return [];
    const displayId = survivors.get(link.subject) ?? link.subject;
    const summary = summaries.get(displayId) ?? null;
    const date = dates.get(displayId);
    if (options.authorizeSummary && !summary) return [];
    const type = summary?.type ?? link.type;
    if (options.type && !matches(type ?? '')) return [];
    if (!includeLabels) return [{ subject: link.subject, property: link.property, statement: link.statement }];
    const assertion = options.authorizeSummary ? disclosedRelationStatement(current, summaries) : current;
    if (
      !assertion ||
      (options.qualifier
        ? !assertion.qualifiers.some(
            (snak) =>
              snak.property.id === options.qualifier!.property &&
              snak.value.type === 'value' &&
              snak.value.content === options.qualifier!.value,
          )
        : options.filter &&
          !assertion.qualifiers.some((snak) => snak.value.type === 'value' && snak.value.content === options.filter))
    )
      return [];
    const related = relatedEntries(statementItems(assertion), summaries, survivors);
    const credit = options.property !== null && summaryRelease?.properties[link.property]?.relation?.group === 'credit';
    const slotKey = credit ? summaryRelease?.properties[link.property]?.relation?.slotKey : undefined;
    const rawKey = slotKey ? current.qualifiers.find((snak) => snak.property.id === slotKey) : undefined;
    const key = slotKey ? assertion.qualifiers.find((snak) => snak.property.id === slotKey) : undefined;
    // An omitted key may be concealed. Do not turn it into the unqualified slot.
    const creditSlot =
      credit && (!rawKey || (key?.value.type === 'value' && typeof key.value.content === 'string'))
        ? {
            property: link.property,
            target: options.qualifier ? (current.value.content as string) : options.subject,
            ...(key?.value.type === 'value' && typeof key.value.content === 'string' ? { key: key.value.content } : {}),
          }
        : undefined;
    return [
      {
        ...link,
        ...(options.property !== null || assertion.qualifiers.length ? { assertion, related } : {}),
        ...(creditSlot ? { creditSlot } : {}),
        ...(type ? { type } : {}),
        label: summary?.label?.value ?? '',
        ...(date === undefined ? {} : { date }),
        summary,
      },
    ];
  });
  const details = software;
  if (details?.size) {
    const enriched = links.map((link) => {
      const softwareRelease = details.get(`${link.subject}/${link.statement}`);
      return softwareRelease ? { ...link, softwareRelease } : link;
    });
    const body = { ...page, component: undefined, links: enriched };
    if (new TextEncoder().encode(JSON.stringify(body)).byteLength <= 1024 * 1024) return { ...page, links: enriched };
  }
  const workReleaseCards =
    options.property === 'schema:exampleOfWork'
      ? options.limit <= workReleaseCardLimit && summaryRelease
        ? await readWorkReleaseCards({
            pool,
            routeKey: options.routeKey,
            subject: options.subject,
            context,
            defaults: snapshot.defaults,
            links,
            caughtUp: page.freshness.caught_up,
            release: summaryRelease,
            languages,
            deadline,
            seen: options.seen,
            ...(options.authorizeSummary === undefined ? {} : { authorizeSummary: options.authorizeSummary }),
          })
        : { state: 'unavailable' as const }
      : undefined;
  if (emptyPeers.size && page.freshness.caught_up)
    peers?.observe({ properties: [...emptyPeers], component: page.component, freshness: page.freshness });
  return { ...page, links, ...(workReleaseCards ? { workReleaseCards } : {}) };
}

export type SubjectRelation = {
  statement: Statement;
  target: string | null;
  external: string | null;
  related?: Record<string, RelatedSubjectSummary>;
  type?: string;
  label?: string;
  date?: string;
  summary?: SubjectSummary | null;
};
export type SubjectRelationsPage = {
  relations: SubjectRelation[];
  count?: { value: number; exact: boolean };
  freshness: { consistency: 'eventual'; target_seconds: 10; caught_up: boolean };
  next: string | null;
  component: { partition: number; epoch: number; position: bigint };
};

function validRelationAfter(after: CursorKey[]): boolean {
  return (
    after.length === 3 &&
    typeof after[0] === 'string' &&
    typeof after[1] === 'string' &&
    typeof after[2] === 'string' &&
    UUID.test(after[1]) &&
    UUID.test(after[2])
  );
}

type SubjectRelationsOptions = {
  routeKey: Uint8Array;
  subject: string;
  property: string;
  context?: string;
  limit: number;
  filter?: string;
  type?: string;
  language?: string;
  languages?: readonly string[];
  cursor?: string;
  start?: RelationStart;
  descending?: boolean;
  release: Release;
  releasePin?: string;
  authorize: (client: PoolClient) => Promise<boolean>;
  prepareAuthorization?: () => Promise<AccessCheck>;
  deadline?: number;
  authorizeSummary?: SummaryDependencies['authorize'];
  seen: readonly SessionComponent[];
  caughtUp?: RelatedLinkCoverage;
};

/** Forward relation page over the holder-local projection, with current statements filled only for this page. */
export async function listSubjectRelations(
  pool: Pool,
  ring: KeyRing,
  options: SubjectRelationsOptions,
): Promise<SubjectRelationsPage> {
  const route = routeOf(options.subject);
  if (route === null) throw new SubjectNotFoundError();
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100)
    throw new RangeError('Invalid relation page limit');
  const deadline = options.deadline ?? deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  const context = options.context ?? GLOBAL_CONTEXT;
  const range = { route, subject: options.subject, inbound: false, property: options.property };
  const languages = options.languages ?? languageRanges(null, options.language);
  const binding = linkPageBinding('out', options, languages, options.releasePin ?? releaseDigest(options.release));
  let cursor: { epoch: number; after: CursorKey[] } | null = null;
  if (options.cursor !== undefined) {
    const decoded = decodeCursor(ring, binding, options.cursor);
    if (!decoded.ok) throw new PageCursorError(decoded.reason);
    if (!validRelationAfter(decoded.after)) throw new PageCursorError('invalid');
    cursor = decoded;
  }
  const coverage =
    options.caughtUp ?? (await waitForRelatedSubjectLinks(pool, options.seen, options.subject, deadline));
  if (options.caughtUp === undefined) await refreshStatementReaderAuthorization();
  const authorize =
    options.caughtUp === undefined && options.prepareAuthorization
      ? await options.prepareAuthorization()
      : options.authorize;
  const page = await withReadTransaction<SubjectRelationsPage>(
    pool,
    async (client) => {
      const { defaults, assertReady } = await relationContext(client, context, range);
      const identity = await readAuthorizedSubjectIdentity(pool, client, route, options.subject, authorize);
      if (!identity) throw new SubjectNotFoundError();
      if (identity.redirect) throw new SubjectRedirectError(options.subject, identity.redirect);
      if (assertReady) await assertReady();
      if (cursor && cursor.epoch !== identity.epoch) throw new PageCursorError('stale');
      const caughtUp =
        coverage === 'scope' ? !!(await readRelatedLinkCoverage(client, options.seen, options.subject)) : coverage;
      const scanLimit = options.type ? 4 * options.limit : options.limit;
      const after = cursor?.after ?? positionBoundary(options.start, options.descending);
      const parameters = {
        route,
        subject_id: options.subject,
        property: options.property,
        filter_value: options.filter ?? NIL_UUID,
        after_order: typeof after?.[0] === 'string' ? after[0] : '',
        after_target: typeof after?.[1] === 'string' ? after[1] : NIL_UUID,
        after_statement: typeof after?.[2] === 'string' ? after[2] : NIL_UUID,
        page_limit: scanLimit + 1,
      };
      let rows = (
        options.descending
          ? await precedingOutboundLinks.run(client, { ...parameters, context_id: context })
          : context === GLOBAL_CONTEXT
            ? await globalOutboundLinksByProperty.run(
                preparedStatementClient(
                  client,
                  globalOutboundLinksByProperty['~standard'].query.text,
                  'semantic_global_outbound_page_v1',
                ),
                parameters,
              )
            : await listOutboundLinksByProperty.run(client, { ...parameters, context_id: context })
      ) as {
        statement: string;
        slot: string;
        target: string | null;
        type: string;
        external: string | null;
        value: 'value' | 'somevalue' | 'novalue';
        order_key: string;
        suppressed?: boolean;
      }[];
      const privatePage = await privateLinks(client, {
        subject: options.subject,
        property: options.property,
        after,
        descending: options.descending ?? false,
        limit: scanLimit + 1,
      });
      const privateRows = privatePage.entries.map((row) => ({
        statement: row.candidate_id,
        slot: row.slot_id,
        target: row.target_id,
        type: row.target_type,
        external: null,
        value: 'value' as const,
        order_key: row.order_key,
      }));
      rows = [...rows, ...privateRows]
        .sort(
          (a, b) =>
            (options.descending ? -1 : 1) *
            (a.order_key < b.order_key
              ? -1
              : a.order_key > b.order_key
                ? 1
                : (a.target ?? NIL_UUID) < (b.target ?? NIL_UUID)
                  ? -1
                  : (a.target ?? NIL_UUID) > (b.target ?? NIL_UUID)
                    ? 1
                    : a.statement.localeCompare(b.statement)),
        )
        .slice(0, scanLimit + 1);
      const visibleRows = rows.slice(0, scanLimit);
      const selected: typeof visibleRows = [];
      let examined = 0;
      for (const row of visibleRows) {
        examined++;
        if (row.suppressed) continue;
        if (!options.type || (row.type !== '' && matchesTarget(options.release, row.type, [options.type])))
          selected.push(row);
        if (selected.length === options.limit) break;
      }
      const filterProperties = options.release.properties[options.property]?.relation?.filter;
      const current = await currentRelationFacts(
        client,
        options.routeKey,
        selected.map((row) => ({
          subject: options.subject,
          property: options.property,
          candidate: row.statement,
          target: row.target,
          external: row.external,
          value: row.value,
          context,
          defaults,
          slot: row.slot,
          ...(options.filter === undefined ? {} : { filter: options.filter }),
          ...(filterProperties === undefined
            ? {}
            : { filterProperties: Array.isArray(filterProperties) ? filterProperties : [filterProperties] }),
          requireRelation: true,
        })),
      );
      const holder = current.size ? await readVisibility.run(client, { route, subject_id: options.subject }) : null;
      const relations: SubjectRelation[] = [];
      const releases = new Map<string, Release>();
      for (const row of selected) {
        const fact = current.get(
          currentRelationKey({
            subject: options.subject,
            property: options.property,
            candidate: row.statement,
          }),
        );
        if (!fact) continue;
        const digest = fact.fact_release ?? '';
        let release = releases.get(digest);
        if (!release) {
          release = digest ? ((await readRelease(client, digest)) ?? undefined) : options.release;
          if (!release) continue;
          releases.set(digest, release);
        }
        const statement = resolveItem(options.subject, [fact], holder?.type ?? '', factDataTypes(release, [fact]), {
          revision: fact.fact_revision ?? 1,
          release: digest,
          context,
        }).statements[options.property]?.[0];
        if (!statement) continue;
        relations.push({
          statement,
          target: row.target,
          external: row.external,
          ...(row.target === null ? {} : { type: row.type }),
        });
      }
      const last = visibleRows[examined - 1];
      return {
        relations,
        freshness: {
          consistency: 'eventual',
          target_seconds: FRESHNESS_TARGET_SECONDS,
          caught_up: caughtUp,
        },
        next:
          rows.length > examined && last
            ? encodeCursor(ring, binding, {
                epoch: identity.epoch,
                after: [last.order_key, last.target ?? NIL_UUID, last.statement],
              })
            : null,
        component: { partition: identity.partitionNo, epoch: identity.epoch, position: BigInt(identity.position) },
      };
    },
    deadline,
  );
  const statements = await currentRelationStatements(
    pool,
    page.relations.map((entry) => ({
      subject: options.subject,
      property: options.property,
      statement: entry.statement.id,
    })),
    context,
    options.routeKey,
    deadline,
    range,
  );
  const currentRelations = page.relations.flatMap((entry): SubjectRelation[] => {
    const statement = statements.get(`${options.subject}/${entry.statement.id}`);
    if (!statement || statement.property.id !== options.property) return [];
    if (
      options.filter &&
      !statement.qualifiers.some((snak) => snak.value.type === 'value' && snak.value.content === options.filter)
    )
      return [];
    return [
      {
        ...entry,
        statement,
        target: localRelationTarget(statement),
        external: externalRelationValue(statement),
      },
    ];
  });
  const relatedIds = [
    ...new Set([
      ...currentRelations.flatMap((entry) => (entry.target ? [entry.target] : [])),
      ...currentRelations.flatMap((entry) => statementItems(entry.statement)),
    ]),
  ].slice(0, 256);
  const survivors = await relatedSurvivors(pool, relatedIds, deadline);
  const summaryIds = [...new Set(relatedIds.map((id) => survivors.get(id) ?? id))];
  const summaries = await readSubjectSummaries(
    {
      client: pool,
      pool,
      routeKey: options.routeKey,
      deadline,
      release: options.release,
      authorize: options.authorizeSummary ?? (async () => false),
    },
    summaryIds,
    {
      languages,
      ...(options.authorizeSummary && relationDateEligible(options.release, options.property, context)
        ? {
            publicationDateFor: new Set(
              currentRelations.flatMap(({ target }) => (target ? [survivors.get(target) ?? target] : [])),
            ),
          }
        : {}),
    },
  );
  const dates = takeRelationDates(summaries);
  for (const [id, survivor] of survivors) summaries.set(id, summaries.get(survivor) ?? null);
  requireAccessDeadline(deadline);
  const relations: SubjectRelation[] = [];
  for (const raw of currentRelations) {
    const statement = options.authorizeSummary ? disclosedRelationStatement(raw.statement, summaries) : raw.statement;
    if (
      !statement ||
      (options.filter &&
        !statement.qualifiers.some((snak) => snak.value.type === 'value' && snak.value.content === options.filter))
    )
      continue;
    const related = relatedEntries(statementItems(statement), summaries, survivors);
    const entry = {
      ...raw,
      statement,
      ...(statement.qualifiers.length || Object.keys(related).length ? { related } : {}),
    };
    if (!entry.target) {
      relations.push({ ...entry, summary: null });
      continue;
    }
    const summary = summaries.get(entry.target) ?? null;
    if (options.authorizeSummary && !summary) continue;
    const date = dates.get(survivors.get(entry.target) ?? entry.target);
    const type = summary?.type ?? entry.type;
    if (options.type && !matchesTarget(options.release, type ?? '', [options.type])) continue;
    relations.push({
      ...entry,
      ...(type ? { type } : {}),
      label: summary?.label?.value ?? '',
      ...(date === undefined ? {} : { date }),
      summary,
    });
  }
  return { ...page, relations };
}
