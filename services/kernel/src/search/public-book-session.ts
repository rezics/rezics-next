import { appendSql } from '../database/pg-parameters.ts';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import type { KeyRing } from '../tokens/seal.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { preparePublicSubjectObservation } from '../access/subject-read-observation.ts';
import { PublicRepresentations } from '../http/public-representation.ts';
import { publicFigureObservation } from '../rating/public-figure-views.ts';
import { prepareDirectIdentitySubjectScope } from '../semantic/identity-subject-scope.ts';
import type { BookGlobalCompanion } from '../semantic/eligibility.ts';
import { publicBookInputs } from '../semantic/search-public-book-inputs.ts';
import { publicBookOwners } from './book-owner-query.ts';
import { singleStatementBookRankParentSql } from './book-rank-window-reader.ts';
import {
  publicStockRankProof,
  STOCK_BOOK_RANK_GROUP_LIMIT,
  type publicStockRankInputs,
} from './stock-book-rank-window.ts';
import { publicBookScopeSql, type readBookDiscoveryScope } from './discovery-owner-registry.ts';
import { discoveryCapabilityMatches } from './discovery-capability.ts';
import {
  decodeDiscoveryCursor,
  encodeDiscoveryCursor,
  publishedBookCursor,
  encodeSearchCursor,
  type DiscoveryCursorState,
  type SearchCursorBinding,
} from './cursor.ts';
import type { BookRankWindowCursor } from './discovery-service.ts';
import type { DiscoveryMetadataProducers } from './discovery-api.ts';
import type { DiscoveryHttpPage } from './discovery-http.ts';
import type { DiscoveryServingObservation } from './default-discovery.ts';
import type { DiscoveryEngineHit } from './discovery.ts';
import type { ReleaseActivation } from './source.ts';

type Observer = (observation: DiscoveryServingObservation) => void;
type Target = NonNullable<NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>['scope']>;
type Closure = {
  held: NonNullable<ReturnType<typeof publicStockRankInputs>>;
  parentValues: readonly unknown[];
  keyword: string;
  basis: string;
};
type First = {
  key: string;
  openedAt: { wall: number; monotonic: number };
  ids: readonly string[];
  positions: readonly string[];
  binding: SearchCursorBinding;
  state: DiscoveryCursorState;
  issued: number;
  moreKinds: boolean;
  target: Target;
  activation: ReleaseActivation;
  keyword: string;
  stamp: string;
};
type Complete = First & { rank: Closure };
type Plan = { text: string; values: readonly unknown[] };
type Runtime = { producers: DiscoveryMetadataProducers; keys: KeyRing; observe: Observer | undefined; open(): boolean };
export type BookSessionCapture = {
  bind(
    target: Target,
    producers: DiscoveryMetadataProducers,
    keys: KeyRing,
    observe: Observer | undefined,
    open: () => boolean,
  ): void;
  start(
    rank: BookRankWindowCursor,
    hits: readonly DiscoveryEngineHit[],
    binding: SearchCursorBinding,
    state: DiscoveryCursorState,
    issued: number,
  ): void;
  resume(rank: BookRankWindowCursor, hits: readonly DiscoveryEngineHit[], proof: Closure): void;
  close(client: AccessClient, activation: ReleaseActivation, keyword?: string): Promise<void>;
  finish(page: DiscoveryHttpPage): 'proposed' | 'sealed' | undefined;
};
const keyOf = (request: string) => createHash('sha256').update(request).digest('hex');
const identityOf = (rank: BookRankWindowCursor) =>
  rank.queried.snapshot.observation + '/' + rank.execution + '/' + rank.consumed;
const limits = { maxEntries: 64, maxBytes: 4 * 1024 * 1024, maxEntryBytes: 192 * 1024, ttlMs: 5000 };
// Compact JSON escapes line feeds. Separate the pages at the same three-byte
// cost as a two-element array so each visitor can decode just one page.
const pageBoundary = '\n,\n';

function publicInputs(ids: readonly string[], positions: readonly string[], keyword: string) {
  const inputs = publicBookInputs(ids, positions, keyword);
  if (!inputs) return;
  const figures = publicFigureObservation(ids);
  const values: unknown[] = [...inputs.values];
  const rating = appendSql(values, figures.text, figures.values);
  return {
    values,
    text: `WITH current_inputs AS MATERIALIZED (${inputs.text}),
      rating AS MATERIALIZED (${rating})
      SELECT digest || ':' || encode(sha256(convert_to((SELECT jsonb_agg(to_jsonb(f) ORDER BY "subjectId")
          FROM rating f)::text,'UTF8')),'hex') AS stamp
      FROM current_inputs WHERE (SELECT count(*) FROM rating)=jsonb_array_length($1::jsonb)-1`,
  };
}

function publicPage(page: DiscoveryHttpPage, ids: readonly string[]) {
  if (
    !ids.length ||
    page.hits.length !== ids.length ||
    page.kinds.omitted?.length ||
    page.emptyRecovery ||
    page.viewerFacts != null ||
    page.accountFollows?.state !== 'signed-out' ||
    page.collectionFollows?.state !== 'signed-out' ||
    page.realmEntries != null ||
    !page.hits.every(
      (hit, index) =>
        hit.key.id === ids[index] &&
        hit.key.owner === 'semantic' &&
        hit.key.kind === 'schema:Book' &&
        hit.summary.kind === 'subject' &&
        hit.summary.value.id === ids[index] &&
        hit.summary.value.type === 'schema:Book' &&
        hit.summary.value.cover === null &&
        (!('contexts' in hit) || !hit.contexts) &&
        (!('creditMatch' in hit) || !hit.creditMatch) &&
        (!('facts' in hit) ||
          !Object.values(hit.facts ?? {}).some((items) => items.some((item) => item.kind === 'item'))) &&
        (!('workContext' in hit) ||
          !hit.workContext ||
          (hit.workContext.state === 'current' &&
            [hit.workContext.creators, hit.workContext.relations, hit.workContext.dates].every(
              (section) => section.state === 'empty' || section.state === 'unsupported',
            ))),
    )
  )
    return;
  // No visitor token, signed envelope, Access outcome or viewer state belongs to the shared bytes.
  return JSON.stringify({
    ...page,
    // Independent card observations are outside the shared rank's FINAL snapshot.
    hits: page.hits.map((hit) =>
      'bookTags' in hit || 'editionDetails' in hit ? { ...hit, bookTags: undefined, editionDetails: undefined } : hit,
    ),
    next: null,
    kinds: { ...page.kinds, next: null },
    bookDisclosureChecked: undefined,
  });
}

type Observation = {
  at: string;
  checkedAt: string;
  review: unknown;
  scope: Target[] | null;
  stock: boolean;
  fresh: boolean;
  parent: boolean;
  stamp: string | null;
  keyword: Parameters<ReturnType<typeof prepareDirectIdentitySubjectScope>['decode']>[0] | null;
};

type Member = {
  slot: object;
  opening: boolean;
  deadline: number;
  check(client: AccessClient, row: Observation, count: number): void;
};

/** The complete page and the second page are captured only at their respective
 * native FINAL snapshots. An independent arrival gets its own policy decision,
 * current source evidence and signed continuation. A lookup only proposes work. */
export class PublicBookSessions {
  private readonly starts = new PublicRepresentations<First>(limits);
  private readonly sessions = new PublicRepresentations<Complete>(limits);
  // A new publication only moves the First locator. Each in-flight read
  // and signed Next keeps its own immutable cut in the same bounded pool.
  // An empty locator remembers a previously publishable predicate for
  // scheduling only. It cannot select either page or extend a lifetime.
  private readonly latest = new Map<string, string | undefined>();
  private readonly renewal = new WeakMap<object, 'visited' | 'claimed'>();
  private readonly members = new WeakMap<BookGlobalCompanion, Member>();
  private runtime?: Runtime;
  constructor(private readonly pool: Pool) {}

  capture(request: string, openedAt: First['openedAt']): BookSessionCapture {
    const key = keyOf(request);
    let target: Target | undefined;
    let initial: Pick<First, 'state' | 'binding' | 'issued'> | undefined;
    let closing: Closure | undefined;
    let cursor: BookRankWindowCursor | undefined;
    let ids: readonly string[] = [];
    let positions: readonly string[] = [];
    let sealed: Pick<First, 'stamp' | 'keyword' | 'activation'> | undefined;
    const self = this;
    return {
      bind(scope, producers, keys, observe, open) {
        if (!publicBookOwners(self.pool, producers)) return;
        self.runtime ??= { producers, keys, observe, open };
        if (self.runtime.keys === keys && self.runtime.producers === producers && self.runtime.open === open)
          target = scope;
      },
      start(held, hits, binding, state, issued) {
        if (!target || binding.principal !== 'anonymous' || held.queried.snapshot.kind !== 'pit') return;
        cursor = held;
        ids = hits.map((hit) => hit.key.id);
        positions = hits.map((hit) => hit.sourcePosition);
        initial = { binding, state, issued };
      },
      resume(held, hits, proof) {
        if (!target || held.queried.snapshot.kind !== 'pit') return;
        if (self.starts.get(identityOf(held))?.proof.key !== key) return;
        cursor = held;
        ids = hits.map((hit) => hit.key.id);
        positions = hits.map((hit) => hit.sourcePosition);
        closing = proof;
      },
      async close(client, activation, keyword) {
        sealed = undefined;
        if (!cursor || !target || !keyword) return;
        const plan = publicInputs(ids, positions, keyword);
        if (!plan) return;
        const {
          rows: [row],
        } = await client.query<{ stamp: string }>({
          name: 'search_public_book_session_inputs_v2',
          text: plan.text,
          values: plan.values,
        });
        if (row?.stamp)
          sealed = { keyword, stamp: row.stamp, activation: { digest: activation.digest, head: activation.head } };
      },
      finish(page) {
        if (!cursor || !sealed || !target) return;
        const entryKey = identityOf(cursor);
        if (initial && page.next && page.freshness) {
          const encoded = publicPage(page, ids.slice(0, cursor.consumed));
          const state = publishedBookCursor(initial.state, page.next, {
            as_of: page.as_of,
            freshness: { state: page.freshness.state },
          });
          if (
            encoded &&
            state &&
            self.starts.set(
              entryKey,
              {
                ...initial,
                ...sealed,
                state,
                ids,
                positions,
                key,
                target,
                openedAt,
                moreKinds: page.kinds.next !== null,
              },
              encoded,
              { openedAtMs: openedAt.wall },
            )
          )
            return 'proposed';
          return;
        }
        if (!closing || page.next !== null) return;
        const entry = self.starts.get(entryKey);
        if (!entry) return;
        const prior = entry.proof;
        if (
          prior.key !== key ||
          prior.moreKinds !== (page.kinds.next !== null) ||
          prior.stamp !== sealed.stamp ||
          !isDeepStrictEqual(prior.activation, sealed.activation) ||
          prior.keyword !== sealed.keyword ||
          prior.keyword !== closing.keyword ||
          !isDeepStrictEqual(prior.ids, ids) ||
          !isDeepStrictEqual(prior.positions, positions) ||
          !isDeepStrictEqual(prior.target, target) ||
          !isDeepStrictEqual(prior.state.queried, cursor.queried)
        )
          return;
        const encoded = publicPage(page, ids.slice(cursor.consumed));
        if (!encoded) return;
        self.starts.drop(entryKey, entry);
        const id = keyOf(entryKey);
        const latest = self.latest.get(key);
        const current = latest && self.sessions.get(latest);
        if (current && current.proof.openedAt.monotonic > prior.openedAt.monotonic) return;
        const pair = entry.encoded + pageBoundary + encoded;
        const session = self.sessions.set(id, { ...prior, rank: closing }, pair, {
          openedAtMs: prior.openedAt.wall,
        });
        if (!session) return;
        self.latest.delete(key);
        if (self.latest.size >= limits.maxEntries) self.latest.delete(self.latest.keys().next().value!);
        self.latest.set(key, id);
        self.runtime?.observe?.({
          stage: 'book_rank',
          generation: target.generation,
          rankRole: 'next',
          result: 'session_sealed',
        });
        return 'sealed';
      },
    };
  }

  previouslyPublished(request: string) {
    return this.latest.has(keyOf(request));
  }

  awaitingReplacement(request: string) {
    const key = keyOf(request);
    const id = this.latest.get(key);
    return id ? !this.sessions.get(id) : this.latest.has(key);
  }

  /** Only a confirmed protected page can retire an empty scheduling hint.
   * A one-page or nonterminal second page cannot be the usual sealed pair.
   * A concurrent real publication and every signed rank keep their own lifetimes. */
  observeReplacementShape(request: string, role: 'first' | 'next', hasNext: boolean) {
    if (role === 'first' ? hasNext : !hasNext) return;
    const key = keyOf(request);
    const id = this.latest.get(key);
    if (!id || !this.sessions.get(id)) this.latest.delete(key);
  }

  group(request: string, issued?: string): object | undefined {
    const key = keyOf(request);
    const id = issued ?? this.latest.get(key);
    const entry = id && this.sessions.get(id);
    if (!entry || entry.proof.key !== key) return;
    // A real visitor may open one replacement while the old session is
    // independently usable. No work is scheduled on behalf of an idle page.
    if (
      issued === undefined &&
      this.renewal.get(entry) === 'visited' &&
      performance.now() >= entry.proof.openedAt.monotonic + limits.ttlMs - 1_000
    ) {
      this.renewal.set(entry, 'claimed');
      return;
    }
    // These identities are disjoint for First and Next and change on replacement.
    return issued === undefined ? entry : entry.proof;
  }

  lookup(
    request: string,
    cursor: string | undefined,
    issued: string | undefined,
    access: Access,
    actor: Actor,
    deadline: number,
    now: number,
  ) {
    const runtime = this.runtime;
    if (!runtime?.open()) return;
    const key = keyOf(request);
    const id = cursor === undefined ? this.latest.get(key) : issued;
    if (!id) return;
    const entry = this.sessions.get(id);
    if (!entry || entry.proof.key !== key) return;
    const admitted = () =>
      performance.now() < entry.proof.openedAt.monotonic + limits.ttlMs && this.sessions.get(id) === entry;
    if (!admitted()) return;
    const owners = publicBookOwners(this.pool, runtime.producers);
    const authorize = preparePublicSubjectObservation(access, actor, deadline);
    if (!owners || !authorize) return;
    const proof = entry.proof;
    const { ids, keyword, rank, target, state, binding } = proof;
    const originals = [...ids, keyword];
    const inputs = publicInputs(ids, proof.positions, keyword);
    if (!inputs) return;
    const identity = prepareDirectIdentitySubjectScope(keyword);
    const opening = cursor === undefined;
    let count = 1;
    const report = (result: Extract<DiscoveryServingObservation['result'], `session_${string}`>) =>
      runtime.observe?.({
        stage: 'book_rank',
        generation: target.generation,
        rankRole: opening ? 'first' : 'next',
        result,
        ...(count > 1 && { rankGroupSize: count }),
      });
    let confirmed = false;
    let refusal: { error: unknown } | undefined;
    const member: Member = {
      slot: entry,
      opening,
      deadline,
      check: (client, row, size) => {
        count = size;
        if (opening && row.fresh !== true) {
          // The retained order can still serve a signed Next. Stop proposing
          // this cut to independent visitors without removing a newer First.
          if (this.latest.get(key) === id) this.latest.set(key, undefined);
          report('session_stock');
          report('session_changed');
          return;
        }
        try {
          confirmed =
            admitted() &&
            owners.current() &&
            runtime.open() &&
            authorize.close(client, originals, new Set(originals), row);
        } catch (error) {
          refusal = { error };
        }
        if (!confirmed && runtime.observe) report('session_access');
      },
    };
    const project =
      (roster: Member[]): BookGlobalCompanion =>
      async (client, dispatch) => {
        // The selected stock must cover even the latest funded request. Every
        // actual policy decision retains its own (possibly earlier) deadline.
        const stock = publicStockRankProof(
          rank.held,
          roster.some((m) => m.opening),
          Math.max(...roster.map((m) => m.deadline)),
        );
        const sample = owners.sample();
        const values: unknown[] = [];
        const bind = (plan: Plan) => appendSql(values, plan.text, plan.values);
        // One read-only statement snapshot replaces the ordinary multi-statement
        // read-only transaction. No part of this query can issue a command.
        const text = `/* search:public-book-session */
        WITH parent AS MATERIALIZED (${bind({ text: singleStatementBookRankParentSql, values: rank.parentValues })}),
          stock AS MATERIALIZED (${bind(stock)}),
          checked AS MATERIALIZED (SELECT count(*)=1 AS stock_ok, bool_and(fresh) IS TRUE AS fresh,
            (SELECT covered AND examined=${bind({ text: '$1::integer', values: [ids.length] })} FROM parent) AS parent_ok FROM stock),
          source AS MATERIALIZED (SELECT (${bind(inputs)}) AS stamp,
            (SELECT row_to_json(tag) FROM (${bind(identity)}) tag) AS keyword
            FROM checked WHERE stock_ok AND parent_ok)
        SELECT json_build_object(
          'stock',(SELECT stock_ok FROM checked),'fresh',(SELECT fresh FROM checked),'parent',(SELECT parent_ok FROM checked),
          'stamp',(SELECT stamp FROM source),'keyword',(SELECT keyword FROM source),
          'review',(${bind(sample)}),
          'scope',(SELECT jsonb_agg(to_jsonb(g)) FROM (${bind({ text: publicBookScopeSql, values: [target.prefix] })}) g),
          'at',transaction_timestamp()::text,'checkedAt',clock_timestamp()::text)`;
        const result = await owners.realm(
          client,
          {
            text,
            values,
            name: 'search_public_book_session_v4',
          },
          dispatch,
        );
        const row = result.companion as Observation;
        const live = row.keyword && identity.decode(row.keyword);
        const scope = row.scope?.length === 1 ? row.scope[0] : undefined;
        const identityCurrent = live?.state === 'singleton' && live.basis === rank.basis;
        const scopeCurrent = scope && isDeepStrictEqual(scope, target);
        const current =
          row.stock === true &&
          row.parent === true &&
          row.stamp === proof.stamp &&
          identityCurrent &&
          scopeCurrent &&
          Date.now() < sample.deadline &&
          sample.read(row.review) === 'ready' &&
          result.realm.state === 'ready' &&
          discoveryCapabilityMatches(target, scope.capability, { realm: result.realm }) &&
          owners.current() &&
          runtime.open() &&
          admitted();
        if (current) {
          for (const peer of roster) peer.check(client, row, roster.length);
        } else {
          if (runtime.observe)
            report(
              !admitted()
                ? 'session_lifetime'
                : row.stock !== true
                  ? 'session_stock'
                  : row.parent !== true
                    ? 'session_parent'
                    : row.stamp !== proof.stamp
                      ? 'session_inputs'
                      : !identityCurrent
                        ? 'session_identity'
                        : !scopeCurrent
                          ? 'session_scope'
                          : 'session_owner',
            );
          this.sessions.drop(id, entry);
          if (this.latest.get(key) === id) this.latest.set(key, undefined);
          report('session_changed');
        }
      };
    const close = project([member]);
    this.members.set(close, member);
    return {
      id,
      key: opening ? entry : entry.proof,
      slot: member.slot,
      close,
      share: (peers: BookGlobalCompanion[]) => {
        if (peers.length >= STOCK_BOOK_RANK_GROUP_LIMIT) throw new Error('Book group full');
        const roster = [member];
        for (const peer of peers) {
          const participant = this.members.get(peer);
          if (!participant || participant.slot !== member.slot || roster.includes(participant))
            throw new Error('Book member outside the selected page');
          roster.push(participant);
        }
        return project(roster);
      },
      async eligible() {
        if (
          (await runtime.producers.collection?.readiness('population')) !== 'ready' ||
          (await runtime.producers.template?.readiness('population')) !== 'ready'
        )
          return false;
        if (cursor === undefined) return true;
        const token = await decodeDiscoveryCursor(runtime.keys, binding, cursor, now);
        return token.ok && isDeepStrictEqual(token.state, state);
      },
      reply: async () => {
        if (refusal) throw refusal.error;
        if (!confirmed || !runtime.open() || !admitted() || Date.now() >= authorize.expires) return;
        const boundary = entry.encoded.indexOf(pageBoundary);
        const publication = state.retained?.publication;
        if (boundary < 0 || !publication) throw new Error('Incomplete published Book pair');
        const page = JSON.parse(
          opening ? entry.encoded.slice(0, boundary) : entry.encoded.slice(boundary + pageBoundary.length),
        ) as DiscoveryHttpPage;
        if (opening) page.next = await encodeDiscoveryCursor(runtime.keys, binding, state, proof.issued);
        else {
          // The signed First observation owns the ranking time on both pages.
          page.as_of = publication.as_of;
          page.freshness = { state: publication.freshness.state };
        }
        if (proof.moreKinds)
          page.kinds.next = await encodeSearchCursor(
            runtime.keys,
            { ...binding, operation: binding.operation + '.kinds' },
            {
              generation: 1,
              after: [
                state.release,
                state.registry,
                page.kinds.values.at(-1)!.id,
                canonicalize(state.queried.consumer)!,
              ],
            },
            proof.issued,
          );
        const current = () => admitted() && runtime.open() && owners.current() && Date.now() < authorize.expires;
        if (!current()) return;
        page.bookDisclosureChecked = true;
        return {
          page,
          // Never serialize a series of optional native reads on one shared Normal permit.
          ...(count === 1 && {
            tags: {
              activation: proof.activation,
              deadline: Math.min(
                deadline,
                authorize.expires,
                proof.openedAt.wall + limits.ttlMs,
                Date.now() + Math.floor(proof.openedAt.monotonic + limits.ttlMs - performance.now()),
              ),
            },
          }),
          // Facets can take another permit after signing. Keep this exact
          // slot provisional until the route has encoded the entire reply.
          publish: () => {
            if (!current()) return false;
            if (opening && !this.renewal.has(entry)) this.renewal.set(entry, 'visited');
            report('session_reused');
            runtime.observe?.({ generation: target.generation, stage: 'allocation', result: 'book-view' });
            runtime.observe?.({ generation: target.generation, stage: 'final', result: 'finished' });
            return true;
          },
        };
      },
    };
  }
}
