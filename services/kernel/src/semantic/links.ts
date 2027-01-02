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
import { candidateSources, fencedIds, fenceKey, sourceTuple, readRelationFencePage } from './fences.ts';
import { runSemanticCopyCommand, SemanticCopyScopeOverflow, type SemanticCopyRole } from './erasure-producer.ts';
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
import { PageCursorError } from './page.ts';
import { linkPageBinding } from './link-page-binding.ts';
import { activeRelease, readBaseReleases, readRelease, verifiedBaseReleaseBody } from './definition-release-read.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { readLinkTargetNames } from './public-subject-facts.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { languageRanges } from './language.ts';
import checkLinkDate from './link-date-check.sql';
import { readLinkDate, readLinkDates } from './link-date.ts';
import { installedKeys, readLinkEndpoints, type LinkCopy } from './link-endpoints.ts';
import checkInstalled from './link-installed.sql';
import { jsonParameter } from '../database/json.ts';
import { holderFacts, holderKeys, labelOrderKey, positionKey } from './link-keys.ts';
import { factDataTypes, resolveItem, type Statement, type FactRow } from './item.ts';
import { contextRelationMembership, relationRepairPayload } from './link-changes.ts';
import { restoreLinkMembers } from './link-visibility.ts';
import { hiddenCandidateKeys, slotView } from './slots.ts';
import { readContextDefaultsSnapshot, type ContextRecord } from './context.ts';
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
import { hasQueryAccounting, partitionReadClients } from '../database/pool.ts';
import { partitionReadClientObservation } from '../database/read-snapshot.ts';
import { projectBatch, type Envelope } from '../events/log.ts';
import type { Relay } from '../events/relays.ts';
import { readAuthorizedSubjectIdentity } from './eligibility.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { linkCursor } from './link-cursor.ts';
import { readLinkArrivals } from './link-arrivals.ts';
import { linkScanLimit, linkWindow, outboundKey, type LinkKey } from './link-window.ts';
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
  CREDIT_HOLDER_REFRESH,
  LINK_KEYS_CHANGED,
  LINKS_MOVING,
  LINKS_VISIBILITY_CHANGED,
  SUBJECT_MERGED,
  LINKS_CHANGED,
  LINKS_PROJECTED,
} from './events.ts';
import listInboundLinksByProperty from './list-inbound-links-by-property.sql';
import listInboundLinks from './list-inbound-links.sql';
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
import visibilityContexts from './relation-visibility-contexts.sql';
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
import { writeOutboundLinks } from './outbound-membership.ts';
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

type LinkChangeRow = {
  context_id?: string;
  suppressed?: boolean;
  property: string;
  statement: string;
  target: string | null;
  present: boolean;
  project_outbound?: boolean;
  character_target?: string;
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
  cause: 'name' | 'date' | 'type' | 'visibility';
  installed?: LinkCopy;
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
  cursor: [] | [context: string, property: string, filter: string, statement: string];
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
  redirected?: boolean;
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
  characterTarget?: string;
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

function olderChange(
  revision: number,
  security: number,
  position: bigint,
  current: StoredChange | StoredOutboundChange,
): boolean {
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
        const key = `${holder}\0${data.subject}\0${change.context_id ?? GLOBAL_CONTEXT}\0${change.property}\0${change.filter_value ?? NIL_UUID}\0${change.statement}`;
        const current = newest.get(key);
        if (current) {
          if (current.slotId !== change.slot_id) throw new TypeError('Outbound membership cannot change slot');
          if (olderChange(data.revision, security, envelope.position, current)) continue;
          // A diff is sorted by target and can span events in one envelope.
          // The installed address wins over the removed one in either order.
          // The inverse receiver still needs both addresses.
          if (
            current.sourceRevision === data.revision &&
            current.sourceSecurityRevision === security &&
            current.position === envelope.position &&
            (current.target !== change.target || current.external !== (change.external ?? null)) &&
            current.present
          ) {
            if (change.present) throw new TypeError('Conflicting outbound membership values');
            continue;
          }
        }
        newest.set(key, {
          context_id: change.context_id ?? GLOBAL_CONTEXT,
          suppressed: change.suppressed ?? false,
          route: holder,
          subjectId: data.subject,
          property: change.property,
          statementId: change.statement,
          target: change.target,
          ...(change.character_target !== undefined && { characterTarget: change.character_target }),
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
  absence?: { statement: string; global: boolean };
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
  const absence = publication.absence;
  if (
    absence &&
    changes.some(
      (row) =>
        row.present ||
        !row.context_id ||
        (!absence.global && row.context_id === GLOBAL_CONTEXT) ||
        row.statementId !== absence.statement,
    )
  )
    throw new Error('A visibility withdrawal only admits scoped absences for its candidate');
  const ids = [...new Set(changes.map(({ statementId }) => statementId))];
  await lockRelationPublicationSources(tx, publication.source, ids, absence?.statement);
  if (publication.authorizeSources && !(await publication.authorizeSources(tx, publication.source, ids)))
    throw new RelationPublicationSourceUnavailableError();
}

async function applyChanges(
  pool: Pool,
  changes: StoredChange[],
  publication?: RelationProjectionClaim,
  ordinary?: OrdinaryLinkPages,
  reconcile?: SparseRelationDispatch,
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
    await applyChangesAtHome(pool, partition, grouped.get(partition)!, publication, ordinary, undefined, reconcile);
}

/** Keep the normal 100-key plan. An unusually diverse page is bisected
 * before any write. A committed left child forces the same split on replay,
 * even if the original candidates have since changed. Child receipts use a
 * distinct decimal suffix with a leading zero, disjoint from parent offsets. */
async function receiveLinkPages<T>(
  changes: T[],
  prefix: string,
  ordinary: OrdinaryLinkPages | undefined,
  receive: (page: T[], pageKey: string) => Promise<void>,
) {
  async function deliver(start: number, end: number, key: string): Promise<void> {
    if (ordinary && !wantsOrdinaryLinkPage(ordinary, key)) return;
    // Subpages have a start and end, both fixed within this delivery.
    const childKey = (from: number, to: number) => `${prefix}:0${from}0${String(to).padStart(10, '0')}`;
    const mid = Math.floor((start + end) / 2);
    let split = false;
    if (ordinary) {
      for (let through = mid; through > start; through = Math.floor((start + through) / 2)) {
        if (ordinary.pages.has(childKey(start, through))) {
          split = true;
          break;
        }
      }
    }
    if (!split) {
      try {
        await receive(changes.slice(start, end), key);
        ordinary?.pages.add(key);
        return;
      } catch (error) {
        if (!(error instanceof SemanticCopyScopeOverflow) || end - start < 2) throw error;
      }
    }
    if (ordinary) {
      ordinary.expected.pop();
      ordinary.remaining++;
    }
    await deliver(start, mid, childKey(start, mid));
    await deliver(mid, end, childKey(mid, end));
  }
  for (let start = 0; start < changes.length; start += 100)
    await deliver(start, Math.min(changes.length, start + 100), `${prefix}:${start}`);
}

async function applyChangesAtHome(
  pool: Pool,
  partition: number,
  changes: StoredChange[],
  publication?: RelationProjectionClaim,
  ordinary?: OrdinaryLinkPages,
  direct?: InitialTarget & { dependencies: ReceivedDependency[] },
  reconcile?: SparseRelationDispatch,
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
  await receiveLinkPages(changes, `in:${partition}`, ordinary, async (page, pageKey) => {
    const dated = page.filter((change) => change.present && !change.refreshKeys && change.outboundOrder === 'date');
    if (dated.length) {
      const dates = await readLinkDates(pool, dated.map((change) => change.sourceSubjectId));
      for (const change of dated) {
        const date = dates.get(change.sourceSubjectId)!;
        change.sourceDateVersion = date.version;
        change.sourceKeyRevision = date.revision;
        change.sourceType = date.type;
        change.orderKey = date.date;
      }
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
    if (quotationIds.length) {
      const originals = await quotationOriginalPublication.run(pool, {
        routes: quotationIds.map((id) => routeOf(id)!),
        subjects: quotationIds,
      });
      for (const row of originals) if (row.published_at) quotations.set(row.subject_id!, row.published_at);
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
      if (reconcile && (!(await reconcile.authorize(tx)) || !(await ordinaryReceiverReady(tx, partition, subjects))))
        throw new RelationPublicationSourceUnavailableError();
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
        if (redirect) forwarded.push({ ...change, subjectId: redirect, route: routeOf(redirect)!, redirected: true });
        else local.push(change);
      }
      if ((reconcile || ordinary?.sparse) && forwarded.length) throw new RelationPublicationSourceUnavailableError();
      if (publication)
        await requireCurrentRelationReceiver(
          tx,
          publication,
          local.map(({ route, subjectId: subject, property }) => ({ route, subject, property, inbound: true })),
        );
      if (publication?.source) await requireProjectionSources(tx, publication, local);
      // Redirects change local indices. Keep roles attached to the exact input row.
      const byChange = new Map(page.map((change, index) => [change, roles[index]] as const));
      const byRoute = Map.groupBy(local, (change) => change.route);
      for (const route of [...byRoute.keys()].sort((a, b) => a - b))
        await upsertInboundLinks.run(tx, {
          route,
          transaction_id: transactionId,
          changes: byRoute.get(route)!.map((change) => ({
            erasure_roles: byChange.get(change) ?? [],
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
              ...local.flatMap((change) => installEvent(change, !!publication || !!change.redirected)),
            ]
          : [{ type: LINKS_PROJECTED, data: { subjects: [...new Set(page.map((change) => change.subjectId))] } }],
      };
    });
    await applyChanges(pool, command.value, publication);
  });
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
    await receiveLinkPages(routeChanges, `out:${route}`, ordinary, async (page, pageKey) => {
      const dated = page.filter((change) => change.present && !change.refreshKeys && change.outboundOrder === 'date');
      if (dated.length) {
        const dates = await readLinkDates(
          pool,
          dated.flatMap(({ subjectId, target }) => (target ? [subjectId, target] : [subjectId])),
        );
        for (const change of dated) {
          setHolderDate(change, dates.get(change.subjectId)!);
          if (change.target) setTargetDate(change, dates.get(change.target)!);
        }
      }
      // The direct birth protocol compares the actual holder in the
      // receiving transaction. Preserve its single original name probe.
      const namedTarget = initial
        ? (await readLinkTargetNames(pool, [initial.target])).get(initial.target)
        : undefined;
      if (!initial) await prepareTargets(pool, page);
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
        await writeOutboundLinks(writer, {
          route,
          transaction_id: transactionId,
          changes: page.map((change, index) => {
            const target = change.target;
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
              erasure_roles: roles[index] ?? [],
              subject_id: change.subjectId,
              context_id: change.context_id ?? GLOBAL_CONTEXT,
              suppressed: change.suppressed ?? false,
              property: change.property,
              filter_value: change.filterValue,
              order_key: targetOrder,
              target_subject_id: target ?? NIL_UUID,
              ...(change.characterTarget !== undefined && { character_target: change.characterTarget }),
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
              target_type: change.targetType ?? namedTarget?.type ?? '',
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
            ...page.flatMap((change) => installEvent(change, !!publication)),
          ],
        };
      };
      const receive = () => runSemanticCopyCommand(pool, options, install);
      const writing = initial && namedTarget ? receiveInitialHolder(pool, initial, namedTarget, receive) : receive();
      if (join) await join(writing);
      else await writing;
    });
  }
}

type Proposal = StoredChange | StoredOutboundChange;

// Holder keys travel with the source event or with the restore snapshot's
// source_key_revision. Only the independently owned endpoint is unresolved.
async function prepareTargets(pool: Pool, page: StoredOutboundChange[]) {
  const positive = page.filter((row) =>
    row.present && row.target && !row.refreshKeys && row.outboundOrder !== 'date',
  );
  const endpoints = await readLinkEndpoints(
    pool,
    positive.map((row) => ({ id: row.target!, named: row.outboundOrder === 'name' })),
  );
  for (const row of positive) {
    const target = endpoints.get(row.target!);
    if (!target) continue;
    row.targetRevision = target.revision;
    row.targetType = target.type;
    if (row.outboundOrder === 'name') row.targetOrderKey = target.name;
  }
}

function linkCopy(change: Proposal): LinkCopy {
  const inbound = 'sourceSubjectId' in change;
  return {
    holder: inbound ? change.sourceSubjectId : change.subjectId,
    target: inbound ? change.subjectId : change.target,
    property: change.property,
    statement: change.statementId,
    context: change.context_id ?? GLOBAL_CONTEXT,
    filter: change.filterValue,
    suppressed: change.suppressed ?? false,
  };
}

function installEvent(change: Proposal, split: boolean) {
  if (!change.present || change.refreshKeys || (!split && change.outboundOrder !== 'date')) return [];
  return [
    installedKeys(
      linkCopy(change),
      'sourceSubjectId' in change ? 'inbound' : 'outbound',
      change.sourceRevision,
      change.sourceSecurityRevision,
      change.outboundOrder === 'date' ? 'date' : 'type',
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
  character_target?: string | null;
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

function outboundProjectionRow(row: OutboundProjectionRow): StoredOutboundChange & {
  targetOrderKey: string;
  targetRevision: number;
} {
  return {
    context_id: String(row.context_id ?? GLOBAL_CONTEXT),
    suppressed: row.suppressed === true,
    route: Number(row.route),
    subjectId: String(row.subject_id),
    property: String(row.property),
    statementId: String(row.statement_id),
    target: typeof row.target === 'string' ? row.target : null,
    ...(typeof row.character_target === 'string' && { characterTarget: row.character_target }),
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

type Installation = LinkCopy & { revision: number; security: number };

/** Run after both receivers, even when one page was already receipted. A
 * sparse receipt can cover more than one page. Its completion owns the check. */
async function reconcileLinkInstall(
  pool: Pool,
  outbound: readonly StoredOutboundChange[],
  inbound: readonly StoredChange[],
  sparse?: SparseRelationDispatch,
) {
  const copies = new Map<string, Installation>();
  for (const row of [...outbound, ...inbound]) {
    if (!row.present || row.refreshKeys || row.outboundOrder === 'date') continue;
    const point = { ...linkCopy(row), revision: row.sourceRevision, security: row.sourceSecurityRevision };
    copies.set(JSON.stringify(point), point);
  }
  await reconcileInstalledKeys(pool, [...copies.values()], sparse);
}

async function reconcileInstalledKeys(pool: Pool, copies: Installation[], sparse?: SparseRelationDispatch) {
  for (let offset = 0; offset < copies.length; offset += 100) {
    const page = copies.slice(offset, offset + 100);
    const stale = await checkInstalled.run(pool, {
      points: jsonParameter(page.map((copy, idx) => ({
        ...copy, idx, hr: routeOf(copy.holder), tr: copy.target ? routeOf(copy.target) : null,
        target: copy.target ?? NIL_UUID,
      }))),
    });
    if (!stale.length) continue;
    await refreshCreditHolders(pool, stale.filter((row) => row.recheck_search).map((row) => page[row.idx!]!.holder));
    const proofs = await readLinkEndpoints(pool, stale.flatMap((row) => {
      const copy = page[row.idx!]!;
      const named = row.outbound_order === 'name';
      return [
        ...(row.holder_stale ? [{ id: copy.holder, named }] : []),
        ...(copy.target && row.target_stale ? [{ id: copy.target, named }] : []),
      ];
    }));
    const inbound: StoredChange[] = [];
    const holders: StoredOutboundChange[] = [];
    const targets: StoredOutboundChange[] = [];
    for (const row of stale) {
      const copy = page[row.idx!]!;
      const holder = row.holder_stale && proofs.get(copy.holder);
      const target = row.target_stale && copy.target && proofs.get(copy.target);
      const order = row.outbound_order === 'name' || row.outbound_order === 'position' ? row.outbound_order : null;
      const sourceKey = holder && order === 'name' ? holder.name : row.order_key!;
      const refreshHolder = holder && holder.revision > row.source_key_revision! &&
        (holder.type !== row.source_type || sourceKey !== row.order_key);
      if (row.side === 'inbound') {
        if (refreshHolder && holder && copy.target) inbound.push({
          route: routeOf(copy.target)!,
          subjectId: copy.target,
          sourceSubjectId: copy.holder,
          context_id: copy.context,
          suppressed: copy.suppressed,
          property: copy.property,
          statementId: copy.statement,
          filterValue: copy.filter,
          sourceRevision: copy.revision,
          sourceSecurityRevision: copy.security,
          sourceKeyRevision: holder.revision,
          sourceType: holder.type,
          outboundOrder: order,
          orderKey: sourceKey,
          refreshKeys: true,
          present: true,
          position: 0n,
        });
        continue;
      }
      const installed = outboundProjectionRow({
        route: routeOf(copy.holder)!,
        subject_id: copy.holder,
        context_id: copy.context,
        suppressed: copy.suppressed,
        property: copy.property,
        statement_id: copy.statement,
        filter_value: copy.filter,
        source_revision: copy.revision,
        source_security_revision: String(copy.security),
        source_key_revision: row.source_key_revision!,
        source_type: row.source_type!,
        source_order_key: row.order_key!,
        outbound_order: order,
        relation: true,
        slot_id: row.slot_id!,
        external: row.external,
        value: row.value!,
        target: copy.target,
        target_revision: row.target_revision!,
        target_type: row.target_type!,
        order_key: row.target_order_key!,
      });
      if (refreshHolder && holder)
        holders.push({
          ...installed, refreshKeys: 'holder', sourceKeyRevision: holder.revision,
          sourceOrderKey: sourceKey, sourceType: holder.type,
        });
      if (target && target.revision > installed.targetRevision) {
        const key = order === 'name' ? target.name : installed.targetOrderKey;
        if (key !== installed.targetOrderKey || target.type !== installed.targetType)
          targets.push({
            ...installed, refreshKeys: 'target', targetRevision: target.revision,
            targetOrderKey: key, targetType: target.type,
          });
      }
    }
    const dispatch = sparse && { reconcile: sparse };
    if (holders.length) await applyOutboundChanges(pool, holders, undefined, dispatch);
    if (targets.length) await applyOutboundChanges(pool, targets, undefined, dispatch);
    if (inbound.length) await applyChanges(pool, inbound, undefined, undefined, sparse);
  }
}

/** A walk can pass before its reverse path exists. Whichever receiver commits last
 * must also notice a stale first copy. Neither probe grants a membership write. */
async function reconcileInstalledDate(pool: Pool, data: LinkKeysChanged, copy: LinkCopy) {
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
  if (stale.some((row) => row.recheck_search)) await refreshCreditHolders(pool, [copy.holder]);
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
    links: [{
      route: routeOf(copy.holder)!,
      route_order: 0,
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
  const keys = data.cause === 'date'
    ? null
    : (await readLinkEndpoints(pool, [{ id: data.subject, named: true }])).get(data.subject);
  if (!keys && data.cause !== 'date') return;
  const outbound = page.map((raw) => {
    const row = outboundProjectionRow({ ...raw, subject_id: data.subject, route });
    // Match the membership we actually observed. Security-only changes advance the
    // public date version, never the installed relation's membership version.
    if (date && row.outboundOrder === 'date') setHolderDate(row, date);
    else if (keys) {
      row.sourceKeyRevision = keys.revision;
      row.sourceType = keys.type;
      if (row.outboundOrder === 'name') row.sourceOrderKey = keys.name;
    }
    row.refreshKeys = 'holder';
    return row;
  });
  await applyOutboundChanges(pool, outbound);
  await applyChanges(
    pool,
    outbound.flatMap((change): StoredChange[] => {
      const target = change.target;
      if (target === null) return [];
      const inverse: StoredChange = {
        route: routeOf(target)!,
        subjectId: target,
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
      };
      // The Character receives the holder's current key without a forward row of its own.
      const character = change.characterTarget;
      return character
        ? [inverse, { ...inverse, route: routeOf(character)!, subjectId: character, filterValue: character }]
        : [inverse];
    }),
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

// The visible search copy can have no names left. Use inverse membership as
// a hint only, and give both indexes a new version on the holder's own home.
async function refreshCreditHolders(pool: Pool, holders: Iterable<string>) {
  const homes = new Map<number, Set<string>>();
  for (const holder of holders) {
    const route = routeOf(holder);
    if (route === null) throw new TypeError('Invalid search holder route');
    const partition = partitionOf(route);
    const group = homes.get(partition) ?? new Set<string>();
    group.add(holder);
    homes.set(partition, group);
  }
  for (const [partition, group] of homes)
    await runCommand(pool, { maintenance: true, partition }, async () => ({
      value: null,
      // A technical home notification has no personal envelope subject.
      events: [{ type: CREDIT_HOLDER_REFRESH, data: { subjects: [...group] } }],
    }));
}

async function reemitTargetKeys(pool: Pool, data: LinkKeysChanged): Promise<void> {
  const route = routeOf(data.subject)!;
  const [afterProperty, afterSource, afterStatement, afterFilter] = data.cursor;
  const inboundRows = await listInboundKeyReemit.run(pool, {
    route,
    subject_id: data.subject,
    cause: data.cause === 'visibility' ? 'type' : data.cause,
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
  const visibility = data.cause === 'visibility';
  if (visibility)
    await refreshCreditHolders(pool, page
      .filter((row) => row.context_id === GLOBAL_CONTEXT && row.filter_value === NIL_UUID)
      .map((row) => row.source));
  const keys = data.cause === 'date'
    ? null
    : (await readLinkEndpoints(pool, [{ id: data.subject, named: true }])).get(data.subject);
  // A hidden endpoint has no public keys, but it still owes the next page.
  if (!keys && data.cause !== 'date' && !visibility) return;
  const byRoute = new Map<number, typeof page>();
  for (const row of page) {
    const holderRoute = routeOf(row.source);
    if (holderRoute === null) continue;
    const group = byRoute.get(holderRoute) ?? [];
    group.push(row);
    byRoute.set(holderRoute, group);
  }
  const links = [...byRoute].flatMap(([holderRoute, rows], order) =>
    rows.map((row) => ({
      route: holderRoute,
      route_order: order,
      subject_id: row.source,
      context_id: row.context_id,
      property: row.property,
      statement_id: row.statement,
      filter_value: row.filter_value,
    })),
  );
  const found = links.length && (!visibility || keys)
    ? ((await readOutboundForTargetReemit.run(pool, { links })) as OutboundProjectionRow[])
    : [];
  const current = found.filter(
    (row) => row.target === data.subject &&
      ((visibility && !!keys) || data.cause === 'type' || row.outbound_order === data.cause),
  );
  const date = current.some((row) => row.outbound_order === 'date') ? await readLinkDate(pool, data.subject) : null;
  const pending = current.filter((raw) => raw.outbound_order === 'date' || (keys && keys.revision > raw.target_revision));
  const outbound = pending.map((raw) => {
    const row = outboundProjectionRow(raw);
    row.refreshKeys = 'target';
    if (date && row.outboundOrder === 'date') setTargetDate(row, date);
    else if (keys) {
      row.targetType = keys.type;
      row.targetRevision = keys.revision;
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

type VisibilityRow = OutboundProjectionRow & {
  present: boolean;
  character_target: string | null;
  source_key_revision: number;
};

async function visibilityPage(client: CommandTransaction, data: LinksVisibilityChanged) {
  const route = routeOf(data.subject)!;
  const [context, property, filter, statement] = data.cursor;
  const rows = (await listOutboundVisibility.run(client, {
    route,
    subject_id: data.subject,
    after_context: context ?? NIL_UUID,
    after_property: property ?? '',
    after_filter: filter ?? NIL_UUID,
    after_statement: statement ?? NIL_UUID,
  })) as VisibilityRow[];
  const last = rows.length > 100 ? rows[99] : undefined;
  // A restore that committed its first mirror still owes inverse delivery and the install check.
  const security = BigInt(data.security_revision);
  const page = rows.slice(0, 100).filter((row) => {
    if (row.source_revision !== data.revision) return row.source_revision < data.revision;
    const stored = BigInt(row.source_security_revision);
    return stored < security || (data.visible && row.present && stored === security);
  });
  return { page, last };
}

async function hideLinkMembers(pool: Pool, data: LinksVisibilityChanged, page: VisibilityRow[]) {
  const outbound: StoredOutboundChange[] = [];
  const inbound: StoredChange[] = [];
  for (const row of page) {
    const change = outboundProjectionRow(row);
    change.sourceRevision = data.revision;
    change.sourceSecurityRevision = data.security_revision;
    change.present = false;
    outbound.push(change);
    const withdraw = (subjectId: string, filterValue: string) => {
      inbound.push({
        route: routeOf(subjectId)!,
        subjectId,
        context_id: row.context_id,
        suppressed: row.suppressed,
        property: row.property,
        sourceSubjectId: data.subject,
        statementId: row.statement_id,
        sourceRevision: data.revision,
        sourceSecurityRevision: data.security_revision,
        outboundOrder: change.outboundOrder,
        present: false,
        sourceKeyRevision: row.source_key_revision,
        position: 0n,
        sourceType: row.source_type,
        orderKey: row.source_order_key,
        filterValue,
      });
    };
    if (row.target) withdraw(row.target, row.filter_value);
    if (row.filter_value === NIL_UUID && row.character_target) withdraw(row.character_target, row.character_target);
  }
  // Until every inverse returns, the forward still identifies the outstanding page on replay.
  // Fence older absences too. Another worker may still hold a restore sampled before this hide.
  await applyChanges(pool, inbound);
  await applyOutboundChanges(pool, outbound);
}

async function applyVisibilityPage(pool: Pool, data: LinksVisibilityChanged): Promise<void> {
  let last: VisibilityRow | undefined;
  if (data.visible) {
    const restored = await withPublicStatementReader(() =>
      withReadTransaction(pool, async (client) => {
        const holder = await readVisibility.run(client, { route: routeOf(data.subject)!, subject_id: data.subject });
        if (holder?.visibility !== 'visible') return;
        const { page, last } = await visibilityPage(client, data);
        const changes = page.length ? await restoreLinkMembers(client, data.subject, data.release, page) : [];
        return { last, changes };
      }),
    );
    if (!restored) return;
    last = restored.last;
    if (restored.changes.length) {
      const input: RelationProjectionInput[] = [
        {
          position: 0n,
          events: [{ type: LINKS_CHANGED, data: { ...data, changes: restored.changes } }],
        },
      ];
      const outbound = [...newestOutboundChanges(input).values()].flat();
      const inbound = newestChanges(input);
      await applyOutboundChanges(pool, outbound);
      await applyChanges(pool, inbound);
      await reconcileLinkInstall(pool, outbound, inbound);
    }
  } else {
    const hidden = await visibilityPage(pool, data);
    last = hidden.last;
    await hideLinkMembers(pool, data, hidden.page);
  }
  // The lookahead belongs to the next raw page, even when no proposal survived this one.
  if (last)
    await enqueueVisibilityContinuation(pool, {
      ...data,
      cursor: [last.context_id, last.property, last.filter_value, last.statement_id],
    });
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
  const inbound = newestChanges(envelopes);
  await applyChanges(pool, inbound, publication, ordinary);
  if (!publication && (!ordinary || ordinary.expected.every((page) => ordinary.pages.has(page))))
    await reconcileLinkInstall(pool, [...outbound.values()].flat(), inbound, ordinary?.sparse);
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
          ((key.context !== GLOBAL_CONTEXT && !source.globalVisibility) ||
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

function visibilityAbsence(source: RelationPublicationSource): Pick<RelationProjectionClaim, 'absence'> {
  return (source.localCredit ?? source.globalVisibility)?.action === 'withdraw'
    ? { absence: { statement: source.changes[0]!.statement, global: !!source.globalVisibility } }
    : {};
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
  const remaining = () =>
    withReadTransaction(pool, async (client) => {
      const terminals = await relationPublicationTargets(client, { ...source, changes });
      return unappliedRelationChanges(client, source, terminals, delivery);
    });
  // A lost acknowledgement may leave either direction installed. Avoid
  // overwriting that receipt when retrying a visibility cut.
  const missing = source.globalVisibility ? await remaining() : undefined;
  if (missing?.length === 0) return true;
  const input = repairInput(
    envelope,
    source,
    missing?.map(({ change }) => change) ?? delivery,
    missing?.map(({ receiver }) => receiver),
  );
  await applyRelationProjection(pool, [input], {
    ...attempt,
    source: { subject: source.subject, slot: source.slot },
    ...visibilityAbsence(source),
    ...(source.needsPayloads ? { authorizeSources: repair.authorizeSources } : {}),
  });
  return (await remaining()).length === 0;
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
      if (
        (source.localCredit ?? source.globalVisibility)?.action !== 'withdraw' &&
        !(await authorizeSources(client, source, candidates))
      )
        return;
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
        if (source.globalVisibility?.through === null) return null;
        if (source.globalVisibility?.action === 'withdraw') {
          // Suppressions disappear with their Global base. A replacement may
          // still select this candidate, but cannot keep a hidden local pin.
          const rows = await visibilityContexts.run(client, {
            route,
            subject_id: source.subject,
            slot_id: source.slot,
            after: afterContext ?? NIL_UUID,
            through: source.globalVisibility.through,
            page_size: pageSize,
          });
          if (!rows.length) return null;
          return {
            through: rows.at(-1)!.context_id!,
            contexts: rows.map(({ context_id }) => ({
              context: context_id!,
              membership: 'A'.repeat(source.changes.length),
            })),
          };
        }
        const contexts = await readRepairContexts.run(client, {
          route,
          subject_id: source.subject,
          slot_id: source.slot,
          property: source.changes[0]!.property,
          after: afterContext ?? NIL_UUID,
          through: source.globalVisibility?.through ?? null,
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
          ...visibilityAbsence(source),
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
  const installs = new Map<string, Installation>();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.type === LINK_KEYS_CHANGED) {
        const data = event.data as LinkKeysChanged;
        if (data.installed && data.cause !== 'date') {
          const copy = data.installed;
          if (data.subject !== (data.direction === 'holder' ? copy.target : copy.holder))
            throw new Error('Wrong link receiver');
          const point = { ...copy, revision: data.revision, security: data.security_revision };
          installs.set(JSON.stringify(point), point);
        } else if (data.installed) await reconcileInstalledDate(pool, data, data.installed);
        else if (data.direction === 'holder') await reemitHolderKeys(pool, data);
        else await reemitTargetKeys(pool, data);
      } else if (event.type === LINKS_VISIBILITY_CHANGED) {
        const data = event.data as LinksVisibilityChanged;
        await applyVisibilityPage(pool, data);
        // Both transitions affect inbound search copies. On restore also
        // repair keys installed while the target had no public name or type.
        if (!data.cursor.length)
          await reemitTargetKeys(pool, {
            subject: data.subject,
            revision: data.revision,
            security_revision: data.security_revision,
            direction: 'target',
            cause: 'visibility',
            cursor: [],
          });
      }
    }
  }
  await reconcileInstalledKeys(pool, [...installs.values()]);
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
        const joined: { status?: 'joined' | 'solo' | 'retry' } = {};
        try {
          await applyOutboundChanges(pool, outbound, undefined, pages, link, async (holder) => {
            joined.status = await initial.join(link, holder, invited);
            await holder;
          });
          if (joined.status === 'joined') return envelopes.length;
          // Only an existing discovery invitation can split this grant.
          if (invited) return 0;
          await destinations.run(partitionOf(routeOf(link.target)!), () =>
            applyChanges(pool, newestChanges([link.origin])),
          );
          await reconcileLinkInstall(pool, outbound, []);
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
        await reconcileLinkInstall(pool, outbound, []);
      } else await applyRelationProjection(pool, [envelope], undefined, already);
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
  const requested = [...tuples.values()];
  const gone = new Set<string>();
  for (let offset = 0; offset < requested.length; offset += 100) {
    requireAccessDeadline(deadline);
    for (const fence of await readRelationFencePage(pool, requested.slice(offset, offset + 100), deadline))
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
  arrivalCheckpoint?: string;
  arrivalReplay?: string;
  workReleaseCards?: WorkReleaseCards;
  count?: { value: number; exact: boolean };
  partial?: boolean;
  freshness: { consistency: 'eventual'; target_seconds: 10; caught_up: boolean };
  next: string | null;
  component: { partition: number; epoch: number; position: bigint };
};

type RelationStart = { position: string; subject?: string; statement?: string };

/** The indexed forward seeks are exclusive. Start immediately below the
 * requested assertion, including ties on both position and related Subject. */
function positionBoundary(start?: RelationStart, descending = false): LinkKey | undefined {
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
    collection?: { type: string; revision: number };
    inverse?: Parameters<typeof takePublicInverseSet>[0];
    arrivals?: string;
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
  if (
    options.arrivals !== undefined &&
    (context !== GLOBAL_CONTEXT ||
      options.limit > 20 ||
      options.filter !== undefined ||
      options.type !== undefined ||
      options.qualifier ||
      options.collection ||
      options.inverse ||
      options.cursor !== undefined ||
      options.start ||
      !options.releasePin ||
      !options.authorizeSummary)
  )
    throw new PageCursorError('invalid');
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
  const peers =
    options.inverse &&
    options.property !== null &&
    options.caughtUp !== undefined &&
    options.cursor === undefined &&
    !options.start &&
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
        if (
          options.collection &&
          (identity.type !== options.collection.type || identity.revision !== options.collection.revision)
        )
          throw new PageCursorError('stale');
        if (assertReady) await assertReady();
        const audience = await statementAudience(client);
        const cursor = linkCursor(ring, binding, audience, identity.epoch);
        const after =
          options.cursor === undefined ? positionBoundary(options.start) : await cursor.read(client, options.cursor);
        const caughtUp =
          coverage === 'scope' ? !!(await readRelatedLinkCoverage(client, options.seen, options.subject)) : coverage;
        const afterSource = after?.[1] ?? NIL_UUID;
        const afterStatement = after?.[2] ?? NIL_UUID;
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
        const scanLimit = options.qualifier ? 20 : options.type ? 4 * options.limit : options.limit;
        const rawLimit = options.qualifier ? 20 : linkScanLimit(scanLimit);
        type InverseRow = {
          subject: string;
          property: string;
          statement: string;
          type: string;
          order_key?: string;
          locator?: string;
          suppressed?: boolean;
        };
        const keyOf = (row: InverseRow): LinkKey => [
          options.property === null ? row.property : row.order_key!,
          row.subject,
          row.statement,
        ];
        const arrivals =
          options.arrivals === undefined
            ? undefined
            : await readLinkArrivals(
                client,
                ring,
                binding,
                audience,
                identity,
                route,
                options.subject,
                options.property,
                options.limit,
                options.arrivals,
              );
        let rows: InverseRow[];
        if (arrivals) {
          rows = arrivals.rows;
        } else if (emptyLead) {
          rows = [];
        } else if (options.property === null) {
          rows = (await listInboundLinks.run(client, {
            context_id: context,
            route,
            subject_id: options.subject,
            after_property: after?.[0] ?? '',
            after_source: afterSource,
            after_statement: afterStatement,
            page_limit: context === GLOBAL_CONTEXT ? scanLimit + 1 : rawLimit + 1,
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
            after_order: after?.[0] ?? '',
            after_source: afterSource,
            after_statement: afterStatement,
            page_limit: scanLimit + 1,
          });
        } else {
          // Keep the inverse range covered. Without a pinned definition, allow for a split refresh.
          const definition = (options.release ?? release)?.properties[options.property];
          const order = definition?.relation?.order;
          rows = (await listInboundLinksByProperty.run(client, {
            context_id: context,
            mutable_order: !definition || order === 'name' || order === 'date',
            route,
            subject_id: options.subject,
            property: options.property,
            filter_value: options.filter ?? NIL_UUID,
            after_order: after?.[0] ?? '',
            after_source: afterSource,
            after_statement: afterStatement,
            page_limit: rawLimit + 1,
          })) as InverseRow[];
        }
        if (group && context === GLOBAL_CONTEXT)
          for (const property of await emptyLayer(GLOBAL_CONTEXT, group.peers)) emptyPeers.add(property);
        const privateRows = options.qualifier || arrivals
          ? []
          : (
              await privateLinks(client, {
                subject: options.subject,
                inbound: true,
                property: options.property,
                crossProperty: options.property === null,
                after,
                limit: rawLimit + 1,
              })
            ).entries.map((row) => ({
              subject: row.subject_id,
              property: row.property,
              statement: row.candidate_id,
              type: row.source_type ?? '',
              order_key: row.order_key,
              suppressed: row.suppressed,
            }));
        const window = arrivals
          ? { rows, next: undefined, capped: false }
          : linkWindow<InverseRow>(rows, privateRows, keyOf, rawLimit, scanLimit);
        const scanned = window.rows;
        const scannedMembers = [...new Set(scanned.map((row) => row.subject))];
        const links: Omit<SubjectLink, 'label'>[] = [];
        let examined = 0;
        for (const row of scanned) {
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
        // Type filtering and a verified Character overflow can both stop
        // before the raw frontier. Never pass the next unreturned candidate.
        const boundary = hasCurrentOverflow
          ? scanned.find(
              (row) =>
                row.subject === selectedLinks[options.limit - 1]?.subject &&
                row.statement === selectedLinks[options.limit - 1]?.statement,
            )
          : examined < scanned.length
            ? scanned[examined - 1]
            : undefined;
        const next = boundary ?? window.next;
        return {
          page: {
            links: selectedLinks,
            freshness: {
              consistency: 'eventual',
              target_seconds: FRESHNESS_TARGET_SECONDS,
              caught_up: caughtUp,
            },
            ...(options.qualifier && window.capped && !hasCurrentOverflow ? { partial: true } : {}),
            ...(arrivals && { arrivalCheckpoint: arrivals.checkpoint }),
            ...(arrivals?.replay && { arrivalReplay: arrivals.replay }),
            next: arrivals ? arrivals.next : next ? await cursor.write(keyOf(next), next.locator) : null,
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
  if (options.arrivals !== undefined && !page.freshness.caught_up) {
    delete page.arrivalCheckpoint;
    delete page.arrivalReplay;
    page.next = null;
    page.partial = true;
  }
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
          ...(options.arrivals === undefined && options.authorizeSummary && relationDateEligible(summaryRelease, options.property, context)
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
    if (
      options.arrivals !== undefined &&
      (displayId !== link.subject ||
        current.value.content !== options.subject ||
        type !== (options.property === 'schema:exampleOfWork' ? 'bf:Instance' : 'schema:Book'))
    )
      return [];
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
    options.arrivals === undefined && options.property === 'schema:exampleOfWork'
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

type SubjectRelationsOptions = {
  creditSlot?: string;
  collection?: { type: string; revision: number };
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
  const coverage =
    options.caughtUp ?? (await waitForRelatedSubjectLinks(pool, options.seen, options.subject, deadline));
  if (options.caughtUp === undefined) await refreshStatementReaderAuthorization();
  const authorize =
    options.caughtUp === undefined && options.prepareAuthorization
      ? await options.prepareAuthorization()
      : options.authorize;
  const { selectedIds, ...page } = await withReadTransaction<SubjectRelationsPage & { selectedIds?: string[] }>(
    pool,
    async (client) => {
      const { defaults, assertReady } = await relationContext(client, context, range);
      const identity = await readAuthorizedSubjectIdentity(pool, client, route, options.subject, authorize);
      if (!identity) throw new SubjectNotFoundError();
      if (identity.redirect) throw new SubjectRedirectError(options.subject, identity.redirect);
      if (
        options.collection &&
        (identity.type !== options.collection.type || identity.revision !== options.collection.revision)
      )
        throw new PageCursorError('stale');
      if (assertReady) await assertReady();
      const cursor = linkCursor(ring, binding, await statementAudience(client), identity.epoch);
      const caughtUp =
        coverage === 'scope' ? !!(await readRelatedLinkCoverage(client, options.seen, options.subject)) : coverage;
      if (options.creditSlot) {
        // Resolve one bounded head, then apply the page's current support and public disclosure checks below.
        const view = await slotView(client, options.subject, options.property, context, defaults, options.creditSlot);
        const selectedIds = view.facts.flatMap((fact) =>
          fact.statement_id && (fact.body as Statement).rank !== 'deprecated' ? [fact.statement_id] : [],
        );
        if (selectedIds.length > options.limit) throw new PageCursorError('stale');
        return {
          selectedIds,
          relations: [],
          freshness: { consistency: 'eventual', target_seconds: FRESHNESS_TARGET_SECONDS, caught_up: caughtUp },
          next: null,
          component: { partition: identity.partitionNo, epoch: identity.epoch, position: BigInt(identity.position) },
        };
      }
      const scanLimit = options.type ? 4 * options.limit : options.limit;
      const rawLimit = options.descending ? scanLimit : linkScanLimit(scanLimit);
      const after =
        options.cursor === undefined
          ? positionBoundary(options.start, options.descending)
          : await cursor.read(client, options.cursor);
      const parameters = {
        route,
        subject_id: options.subject,
        property: options.property,
        filter_value: options.filter ?? NIL_UUID,
        after_order: after?.[0] ?? '',
        after_target: after?.[1] ?? NIL_UUID,
        after_statement: after?.[2] ?? NIL_UUID,
        page_limit: scanLimit + 1,
      };
      const rows = (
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
            : await listOutboundLinksByProperty.run(client, {
                ...parameters,
                context_id: context,
                page_limit: rawLimit + 1,
              })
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
        limit: rawLimit + 1,
      });
      const privateRows = privatePage.entries.map((row) => ({
        statement: row.candidate_id,
        slot: row.slot_id ?? NIL_UUID,
        target: row.target_id,
        type: row.target_type ?? '',
        external: null,
        value: 'value' as const,
        order_key: row.order_key,
        suppressed: row.suppressed,
      }));
      const window = linkWindow<(typeof rows)[number]>(
        rows,
        privateRows,
        outboundKey,
        rawLimit,
        scanLimit,
        options.descending,
      );
      const visibleRows = window.rows;
      const selected: typeof visibleRows = [];
      let examined = 0;
      for (const row of visibleRows) {
        examined++;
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
      const next = examined < visibleRows.length ? visibleRows[examined - 1] : window.next;
      return {
        relations,
        freshness: {
          consistency: 'eventual',
          target_seconds: FRESHNESS_TARGET_SECONDS,
          caught_up: caughtUp,
        },
        next: next ? await cursor.write(outboundKey(next)) : null,
        component: { partition: identity.partitionNo, epoch: identity.epoch, position: BigInt(identity.position) },
      };
    },
    deadline,
  );
  const entries = selectedIds?.map((id) => ({ statement: { id } })) ?? page.relations;
  const statements = await currentRelationStatements(
    pool,
    entries.map((entry) => ({
      subject: options.subject,
      property: options.property,
      statement: entry.statement.id,
    })),
    context,
    options.routeKey,
    deadline,
    range,
  );
  const currentRelations = entries.flatMap((entry): SubjectRelation[] => {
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
