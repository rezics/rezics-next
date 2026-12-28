import { correlateSql } from '../database/pg-parameters.ts';
import type { CommandTransaction } from '../command/command.ts';
import { createBookHolderRead } from './book-detail-compact.ts';
import { memoizedValue } from '../memoized.ts';
import { routeOf } from '../route/route.ts';
import { candidateSources, fencedIds, sourceTuple, type CandidateSource } from './fences.ts';
import readLiveCandidates from './current-relations-live-candidate.sql';
import { currentSemanticRecordSourceSet } from './record-source-set.ts';
import readKeyedRelationCandidates from './current-relations-compact.sql';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { hiddenCandidateKeys, slotView } from './slots.ts';
import slotsReadHidden from './slots-read-hidden.sql';
import { readsPrivateStatements, statementAudience } from './statement-disclosure.ts';
import type { FactRow } from './item.ts';
import readLinkRedirects from './read-link-redirects.sql';
import globalLinkPreviews from './subject-global-link-previews.sql';

export type GlobalRelationPreview = {
  property: string;
  slot: string;
  statement: string;
  target: string | null;
  external: string | null;
  value: 'value' | 'somevalue' | 'novalue';
  order_key: string;
};

type NativePreviewProof = { slot: string; fact: FactRow; hidden: boolean };
type NativePreviewRow = GlobalRelationPreview & { native_fact: FactRow | null; native_hidden?: boolean | null };
const nativePreviews = new WeakMap<
  readonly GlobalRelationPreview[],
  {
    client: CommandTransaction;
    current: ReadonlyMap<string, NativePreviewProof>;
  }
>();
function previewWithDisclosure(preview: string) {
  const bound = globalLinkPreviews.params.length;
  const operands = {
    viewer_moderator: '$' + (bound + 1),
    viewer_account: '$' + (bound + 2),
    candidates: `jsonb_build_array(jsonb_build_object(
      'route', page.route, 'subject_id', page.subject_id, 'candidate_id', page.statement_id
    ))`,
  };
  const hidden = correlateSql(slotsReadHidden, operands);
  const composed = preview.replace(
    'native.fact AS native_fact',
    () => `native.fact AS native_fact,
       CASE WHEN native.fact IS NOT NULL THEN EXISTS (${hidden}) END AS native_hidden`,
  );
  if (composed === preview) throw new TypeError('Missing native relation disclosure projection');
  return composed;
}

export function publicGlobalRelationPreviewSql(): string {
  return memoizedValue(publicGlobalRelationPreviewSql, () =>
    previewWithDisclosure(globalLinkPreviews['~standard'].query.text),
  );
}

function bookHolderRead() {
  return memoizedValue(bookHolderRead, () =>
    createBookHolderRead(previewWithDisclosure(globalLinkPreviews.sql), rememberGlobalPreviews),
  );
}

// Only the Subject detail paths need a compact reader. Keep the same reader
// and its transaction-bound observations across single and batch lookups.
export const publicBookHolders = {
  get sql() {
    return bookHolderRead().sql;
  },
  get load() {
    return bookHolderRead().load;
  },
  get properties() {
    return bookHolderRead().properties;
  },
  get singleSql() {
    return bookHolderRead().singleSql;
  },
  get single() {
    return bookHolderRead().single;
  },
  get observe() {
    return bookHolderRead().observe;
  },
};

/** Keep native compact provenance on the preview read's transaction only. */
export async function readGlobalRelationPreviews(
  client: CommandTransaction,
  input: Parameters<typeof globalLinkPreviews.run>[1],
): Promise<GlobalRelationPreview[]> {
  let rows: NativePreviewRow[];
  if (input.prove_native && !readsPrivateStatements()) {
    const audience = await statementAudience(client);
    rows = (
      await client.query<NativePreviewRow>({
        name: 'semantic_subject_global_link_previews_v2',
        text: publicGlobalRelationPreviewSql(),
        values: [
          ...globalLinkPreviews['~standard'].query.encode(input),
          audience.viewer_moderator,
          audience.viewer_account,
        ],
      })
    ).rows;
  } else {
    rows = (await globalLinkPreviews.run(client, { ...input, prove_native: false })) as NativePreviewRow[];
  }
  return rememberGlobalPreviews(client, input.subject_id, rows);
}

function rememberGlobalPreviews(client: CommandTransaction, subject: string, rows: NativePreviewRow[]) {
  const current = new Map<string, NativePreviewProof>();
  const previews = rows.map(({ native_fact, native_hidden, ...row }) => {
    if (native_fact && typeof native_hidden === 'boolean')
      current.set(currentRelationKey({ subject, property: row.property, candidate: row.statement }), {
        slot: row.slot,
        fact: native_fact,
        hidden: native_hidden,
      });
    return row;
  });
  if (current.size) nativePreviews.set(previews, { client, current });
  return previews;
}

export type CurrentRelationCandidate = {
  subject: string;
  property: string;
  candidate: string;
  target: string | null;
  external?: string | null;
  value?: 'value' | 'somevalue' | 'novalue';
  anyResolvedTarget?: boolean;
  context?: string;
  defaults?: Readonly<Record<string, 'inherit' | 'suppress'>>;
  slot?: string;
  filter?: string;
  filterProperties?: readonly string[];
  requireRelation?: boolean;
};

export function currentRelationKey(candidate: Pick<CurrentRelationCandidate, 'subject' | 'property' | 'candidate'>) {
  return `${candidate.subject}\n${candidate.property}\n${candidate.candidate}`;
}

function externalValue(fact: FactRow): string | null {
  const body = fact.body as {
    qualifiers?: { property?: unknown; value?: { type?: unknown; content?: unknown } }[];
  };
  const sameAs = body.qualifiers?.find(
    (qualifier) =>
      qualifier.property === 'schema:sameAs' &&
      qualifier.value?.type === 'value' &&
      typeof qualifier.value.content === 'string' &&
      /^[A-Za-z][A-Za-z0-9+.-]*:[^\s]+$/.test(qualifier.value.content),
  )?.value?.content;
  return typeof sameAs === 'string' ? sameAs : null;
}

/** A different original still needs a same-snapshot redirect to the requested target. */
function matchesCandidate(
  fact: FactRow,
  candidate: CurrentRelationCandidate,
  redirects: Map<string, string>,
): boolean {
  if (fact.kind !== 'statement' || fact.property !== candidate.property || fact.statement_id !== candidate.candidate)
    return false;
  const body = fact.body as {
    value?: { type?: unknown; content?: unknown };
    qualifiers?: { property?: unknown; value?: { type?: unknown; content?: unknown } }[];
  };
  const value = body.value;
  const expectedValue = candidate.value ?? (candidate.target === null ? 'somevalue' : 'value');
  if (value?.type !== expectedValue) return false;
  if (candidate.anyResolvedTarget && value?.type !== 'value') return false;
  if (!candidate.anyResolvedTarget && candidate.target === null && (candidate.external ?? null) !== externalValue(fact))
    return false;
  if (
    candidate.filter !== undefined &&
    !candidate.filterProperties?.some((property) =>
      body.qualifiers?.some(
        (qualifier) =>
          qualifier.property === property &&
          qualifier.value?.type === 'value' &&
          qualifier.value.content === candidate.filter,
      ),
    )
  )
    return false;
  if (!candidate.anyResolvedTarget && candidate.target !== null && value?.content !== candidate.target) {
    if (typeof value?.content !== 'string' || routeOf(value.content) === null) return false;
    redirects.set(currentRelationKey(candidate), value.content);
  }
  return true;
}

/**
 * Resolve only the supplied candidate keys in the caller's repeatable-read snapshot.
 * The caller releases this snapshot before preparing foreign Access evidence.
 */
export async function currentRelationFacts(
  client: CommandTransaction,
  routeKey: Uint8Array | undefined,
  candidates: readonly CurrentRelationCandidate[],
  options: {
    sourceFences?: 'caller';
    previews?: readonly GlobalRelationPreview[];
    /** Detail alone may display deprecated alternatives. They never enter the current relation map. */
    deprecatedBySelection?: Map<FactRow, readonly FactRow[]>;
  } = {},
): Promise<Map<string, FactRow>> {
  if (candidates.length > 500) throw new RangeError('Current relation checks accept at most 500 candidates');
  const facts = new Map<string, FactRow>();
  const valid: { candidate: CurrentRelationCandidate; route: number }[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const route = routeOf(candidate.subject);
    if (
      route === null ||
      routeOf(candidate.candidate) !== route ||
      (candidate.slot !== undefined && routeOf(candidate.slot) !== route)
    )
      continue;
    const key = currentRelationKey(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({ candidate, route });
  }

  if (!valid.length) return facts;
  const held = !readsPrivateStatements() && options.previews ? nativePreviews.get(options.previews) : undefined;
  const native = new Set<string>();
  const redirects = new Map<string, string>();
  const unresolved = [];
  for (const entry of valid) {
    const { candidate } = entry;
    const key = currentRelationKey(candidate);
    const proved = held?.client === client && held.current.get(key);
    if (proved && candidate.context === GLOBAL_CONTEXT && candidate.slot === proved.slot && candidate.requireRelation) {
      native.add(key);
      if (!proved.hidden && matchesCandidate(proved.fact, candidate, redirects)) facts.set(key, proved.fact);
    } else unresolved.push(entry);
  }
  const liveRows = (
    unresolved.length
      ? await readLiveCandidates.run(client, {
          candidates: unresolved.map(({ candidate, route }) => ({
            route,
            subject_id: candidate.subject,
            candidate_id: candidate.candidate,
            slot_id: candidate.slot ?? null,
          })),
        })
      : []
  ) as {
    subject_id: string;
    candidate_id: string;
    property: string | null;
    slot_id: string;
    relation: boolean;
  }[];
  const liveCandidates = new Map(liveRows.map((row) => [`${row.subject_id}\n${row.candidate_id}`, row] as const));
  const active = unresolved.filter(({ candidate }) => {
    const live = liveCandidates.get(`${candidate.subject}\n${candidate.candidate}`);
    return (
      live !== undefined &&
      live.property === candidate.property &&
      (candidate.slot === undefined || live.slot_id === candidate.slot) &&
      (!candidate.requireRelation || live.relation)
    );
  });
  const requested = new Map(valid.map((entry) => [currentRelationKey(entry.candidate), entry] as const));
  const keyed = (
    active.length
      ? await readKeyedRelationCandidates.run(client, {
          selected_only: !options.deprecatedBySelection && !currentSemanticRecordSourceSet(client),
          candidates: active.map(({ candidate, route }) => ({
            route,
            subject_id: candidate.subject,
            property: candidate.property,
            candidate_id: candidate.candidate,
            slot_id: liveCandidates.get(`${candidate.subject}\n${candidate.candidate}`)!.slot_id,
            context_id: candidate.context ?? GLOBAL_CONTEXT,
            defaults_suppress: candidate.defaults?.[candidate.property] === 'suppress',
            require_relation: candidate.requireRelation ?? false,
          })),
        })
      : []
  ) as {
    subject_id: string;
    candidate_id: string;
    visible: boolean;
    kind: FactRow['kind'] | null;
    language: string | null;
    property: string | null;
    requested_property: string;
    statement_id: string | null;
    operation: FactRow['operation'] | null;
    body: unknown;
    fact_release: string | null;
    fact_revision: number | null;
  }[];
  const keyedFacts = new Set<string>();
  const fallback: typeof valid = [];
  for (const row of keyed) {
    const candidate = requested.get(
      currentRelationKey({
        subject: row.subject_id,
        property: row.requested_property,
        candidate: row.candidate_id,
      }),
    );
    if (!candidate || !row.visible) continue;
    const key = currentRelationKey(candidate.candidate);
    if (!row.statement_id) {
      fallback.push(candidate);
      continue;
    }
    keyedFacts.add(key);
    if (!row.kind || !row.property || !row.operation) continue;
    const fact: FactRow = {
      kind: row.kind,
      language: row.language,
      property: row.property,
      statement_id: row.statement_id,
      operation: row.operation,
      body: row.body,
      fact_release: row.fact_release,
      fact_revision: row.fact_revision,
    };
    if (matchesCandidate(fact, candidate.candidate, redirects)) facts.set(key, fact);
  }

  if (fallback.length) {
    const groups = new Map<string, typeof fallback>();
    for (const entry of fallback) {
      const live = liveCandidates.get(`${entry.candidate.subject}\n${entry.candidate.candidate}`);
      if (!live) continue;
      const groupKey = JSON.stringify([
        entry.candidate.subject,
        entry.candidate.property,
        entry.candidate.context ?? GLOBAL_CONTEXT,
        entry.candidate.defaults ?? {},
        live.slot_id,
      ]);
      const group = groups.get(groupKey) ?? [];
      group.push(entry);
      groups.set(groupKey, group);
    }
    for (const group of groups.values()) {
      const first = group[0]!;
      const slot = liveCandidates.get(`${first.candidate.subject}\n${first.candidate.candidate}`)!.slot_id;
      const view = await slotView(
        client,
        first.candidate.subject,
        first.candidate.property,
        first.candidate.context ?? GLOBAL_CONTEXT,
        first.candidate.defaults ?? {},
        slot,
      );
      for (const entry of group) {
        const fact = view.facts.find((candidate) => candidate.statement_id === entry.candidate.candidate);
        if (!fact || !matchesCandidate(fact, entry.candidate, redirects)) continue;
        facts.set(currentRelationKey(entry.candidate), fact);
        if (options.deprecatedBySelection) {
          // slotView has already applied Context inheritance and viewer-specific hiding.
          const alternatives = view.facts.filter(
            (row) => row !== fact && (row.body as { rank?: string }).rank === 'deprecated',
          );
          if (alternatives.length) options.deprecatedBySelection.set(fact, alternatives);
        }
      }
    }
  }

  // Do not release any tentative match before all redirect heads have been resolved.
  if (redirects.size) {
    const subjects = [...new Set(redirects.values())];
    const rows = await readLinkRedirects.run(client, { subjects, routes: subjects.map((id) => routeOf(id)!) });
    const targets = new Map(rows.map((row) => [row.subject_id, row.target]));
    for (const [key, original] of redirects) {
      if (targets.get(original) === requested.get(key)!.candidate.target) continue;
      options.deprecatedBySelection?.delete(facts.get(key)!);
      facts.delete(key);
    }
  }

  const keyedDisclosures = valid.flatMap((entry) => {
    const key = currentRelationKey(entry.candidate);
    return keyedFacts.has(key) && facts.has(key)
      ? [{ route: entry.route, subject_id: entry.candidate.subject, candidate_id: entry.candidate.candidate }]
      : [];
  });
  const hidden = await hiddenCandidateKeys(client, keyedDisclosures);
  for (const entry of valid) {
    const key = currentRelationKey(entry.candidate);
    if (hidden.has(`${entry.candidate.subject}\n${entry.candidate.candidate}`)) facts.delete(key);
  }

  // A supplied-key caller may resolve provenance and fences on independently released source homes.
  // It must withhold these facts until both provenance and current fences have been verified.
  if (options.sourceFences === 'caller') return facts;

  const matched = valid.flatMap((entry) => {
    const key = currentRelationKey(entry.candidate);
    const fact = native.has(key) ? undefined : facts.get(key);
    return fact ? [{ candidate: entry.candidate, route: entry.route, fact }] : [];
  });
  if (matched.length === 0) return facts;
  for (let offset = 0; offset < matched.length; offset += 256) {
    const batch = matched.slice(offset, offset + 256);
    const sources = await candidateSources(
      client,
      batch.map(({ candidate, route }) => ({
        route,
        subject_id: candidate.subject,
        candidate_id: candidate.candidate,
        ...(candidate.slot === undefined ? {} : { slot_id: candidate.slot }),
      })),
    );
    const unknown: string[] = [];
    const fenceRows: { id: string; source: CandidateSource | null }[] = [];
    for (const { candidate } of batch) {
      const key = `${candidate.subject}\n${candidate.candidate}`;
      if (!sources.has(key)) {
        unknown.push(currentRelationKey(candidate));
        continue;
      }
      const source = sources.get(key) ?? null;
      if (source && 'kind' in source) {
        if (source.kind !== 'agent' || routeOf(source.subject) === null) {
          unknown.push(currentRelationKey(candidate));
          continue;
        }
      } else if (source) {
        if (!routeKey) {
          unknown.push(currentRelationKey(candidate));
          continue;
        }
        try {
          sourceTuple(routeKey, source);
        } catch {
          unknown.push(currentRelationKey(candidate));
          continue;
        }
      }
      fenceRows.push({ id: candidate.candidate, source });
    }
    for (const key of unknown) facts.delete(key);
    const gone =
      routeKey && fenceRows.some((row) => row.source) ? await fencedIds(client, routeKey, fenceRows) : new Set();
    if (gone.size)
      for (const { candidate } of batch) if (gone.has(candidate.candidate)) facts.delete(currentRelationKey(candidate));
  }
  return facts;
}
