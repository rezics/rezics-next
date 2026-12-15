import type { InitialBookBody, SemanticRecordSourceSet } from './record-source-set.ts';
import type { Release } from '@rezics/definitions';
import type { CommandEvent, CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { isRelationProperty, type FactRow } from './item.ts';
import { slotView } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { candidateSources, sourceTuple, fenceKey, fencedIds } from './fences.ts';
import label from './subject-page-publication-phase-label.sql';
import readTermSupport from './terms-read-support.sql';
import type { Source } from '@rezics/definitions/bulk';
import { readFences, type SourceFenceTuple } from '../content/source-fences.ts';
import type { ContentImportedFieldGroup as ImportedFieldGroup } from './contract/domain-ports.ts';
import {
  readSubjectPageSourceOwners,
  retainSubjectPageSource,
  publicState,
  recordInitialBookPage,
  recordSubjectPageTransition,
  type ComponentKey,
  type ComponentTransition,
  type OwnerKey,
  type SubjectKey,
  type PublicState,
} from './subject-page-publication-store.ts';

type PublicComponent = { component: ComponentKey; state: PublicState; dependencies: OwnerKey[] };
export type PublicComponents = Map<string, PublicComponent>;
const absent = { shown: false, digest: null };

function pageLabel(
  language: string,
  body: unknown,
  source: Source | null | undefined,
  routeKey: Uint8Array | undefined,
  hidden: ReadonlySet<string>,
): PublicComponent {
  const tuple = routeKey && source && 'source' in source ? sourceTuple(routeKey, source) : null;
  return {
    component: { kind: 'label', key: language },
    state: hidden.has(language) ? absent : publicState(body),
    dependencies: tuple ? [{ kind: 'source-fence', route: tuple.route, key: fenceKey(tuple) }] : [],
  };
}

/** The current label carries the support transaction of its own active head. */
export async function readSubjectPageLabel(
  tx: CommandTransaction,
  subject: SubjectKey,
  language: string,
  routeKey: Uint8Array,
): Promise<PublicComponent | undefined> {
  const found = await label.run(tx, { route: subject.route, subject_id: subject.id, language });
  const fact = Array.isArray(found) ? found[0] : found;
  if (!fact?.language || fact.language !== language) return;
  const source = fact.source as Source | null;
  const hidden = await fencedIds(tx, routeKey, [{ id: fact.language, source }]);
  return pageLabel(fact.language, fact.body, source, routeKey, hidden);
}

/** The bounded native selected view, always using the public disclosure audience. */
export async function subjectPageSlot(
  tx: CommandTransaction,
  subject: string,
  property: string,
  slot: string,
  release: Release,
  routeKey?: Uint8Array,
): Promise<PublicComponents> {
  return withPublicStatementReader(async () => {
    const original = (await loadRelatedIdentities(tx, [subject])).get(subject);
    if (!original || original.visibility !== 'visible' || original.redirect) return new Map();
    const view = await slotView(tx, subject, property, GLOBAL_CONTEXT, {}, slot);
    return subjectPageFacts(tx, subject, view.facts, release, routeKey);
  });
}

function pageTargets(facts: readonly FactRow[], release: Release) {
  if (facts.length > 512) throw new RangeError('Public component input exceeds native write cap');
  return [
    ...new Set(
      facts.flatMap((f) => {
        const body = f.body as { value?: { type: string; content?: unknown } };
        return f.kind === 'statement' &&
          body.value?.type === 'value' &&
          typeof body.value.content === 'string' &&
          routeOf(body.value.content) !== null &&
          isRelationProperty(release, f.property!)
          ? [body.value.content]
          : [];
      }),
    ),
  ];
}

/** Only the bounded, authored birth can close its Source set and open its Page together. */
export async function publishInitialBookFacts(
  tx: CommandTransaction,
  subject: string,
  facts: readonly FactRow[],
  release: Release,
  set: SemanticRecordSourceSet,
  outbox: CommandEvent[],
  body?: InitialBookBody,
) {
  const targets = pageTargets(facts, release);
  const candidates = facts.flatMap(({ statement_id }) => (statement_id ? [statement_id] : []));
  await recordInitialBookPage(
    tx,
    { route: routeOf(subject)!, id: subject },
    set,
    targets,
    candidates,
    outbox,
    body,
    async (direct) => {
      const after = await projectPageFacts(tx, subject, facts, release, targets, direct);
      return [...after.values()].map(({ component, state, dependencies }) => ({
        component,
        before: absent,
        after: state,
        dependencies,
      }));
    },
  );
}

export async function subjectPageFacts(
  tx: CommandTransaction,
  subject: string,
  facts: readonly FactRow[],
  release: Release,
  routeKey?: Uint8Array,
): Promise<PublicComponents> {
  return projectPageFacts(tx, subject, facts, release, pageTargets(facts, release), false, routeKey);
}

async function projectPageFacts(
  tx: CommandTransaction,
  subject: string,
  facts: readonly FactRow[],
  release: Release,
  targets: readonly string[],
  direct: boolean,
  routeKey?: Uint8Array,
): Promise<PublicComponents> {
  const components: PublicComponents = new Map();
  const owners = new Map<
    string,
    Awaited<ReturnType<typeof loadRelatedIdentities>> extends ReadonlyMap<string, infer R> ? R : never
  >();
  if (!direct) {
    for (let offset = 0; offset < targets.length; offset += 256)
      for (const [id, state] of await loadRelatedIdentities(tx, targets.slice(offset, offset + 256)))
        owners.set(id, state);
  }
  const redirected = [...new Set([...owners.values()].flatMap((owner) => (owner.redirect ? [owner.redirect] : [])))];
  for (let offset = 0; offset < redirected.length; offset += 256)
    for (const [id, state] of await loadRelatedIdentities(tx, redirected.slice(offset, offset + 256)))
      owners.set(id, state);
  const labelLanguages = facts.filter((fact) => fact.kind === 'label').map((fact) => fact.language!);
  const supportRows =
    routeKey && labelLanguages.length
      ? await readTermSupport.run(tx, {
          route: routeOf(subject)!,
          subject_id: subject,
          entries: labelLanguages.map((language) => ({ kind: 'label', language })),
        })
      : null;
  const labelSupport = supportRows === null ? [] : Array.isArray(supportRows) ? supportRows : [supportRows];
  const hiddenLabels = routeKey
    ? await fencedIds(
        tx,
        routeKey,
        labelSupport.map((row) => ({
          id: row.language,
          source: row.source as Source | null,
        })),
      )
    : new Set<string>();
  const statements: { fact: FactRow; shown: boolean; entry: PublicComponent }[] = [];
  for (const fact of facts) {
    if (fact.operation !== 'assert') continue;
    if (fact.kind === 'label' && fact.language) {
      const source = labelSupport.find((row) => row.language === fact.language)?.source as Source | null | undefined;
      components.set(`label:${fact.language}`, pageLabel(fact.language, fact.body, source, routeKey, hiddenLabels));
    }
    if (fact.kind !== 'statement' || !fact.statement_id) continue;
    const body = fact.body as { rank?: string; value: { type: string; content?: unknown } };
    if (body.rank === 'deprecated') continue;
    const kind = isRelationProperty(release, fact.property!)
      ? 'relation'
      : fact.property === 'schema:image'
        ? 'cover'
        : 'fact';
    const dependencies: OwnerKey[] = [];
    let shown = true;
    if (kind === 'relation' && body.value.type === 'value') {
      const target = body.value.content;
      if (typeof target !== 'string' || routeOf(target) === null) continue;
      const state = owners.get(target);
      shown = direct || state?.visibility === 'visible';
      dependencies.push({ kind: 'subject', route: routeOf(target)!, key: target });
      if (state?.redirect) {
        shown = shown && owners.get(state.redirect)?.visibility === 'visible';
        dependencies.push({ kind: 'subject', route: routeOf(state.redirect)!, key: state.redirect });
      }
    }
    const component: ComponentKey = { kind, key: fact.statement_id };
    const entry: PublicComponent = { component, state: absent, dependencies };
    components.set(`${kind}:${fact.statement_id}`, entry);
    statements.push({ fact, shown, entry });
  }
  if (!statements.length) return components;
  const key = { route: routeOf(subject)!, id: subject };
  const candidates = [...new Set(statements.map(({ entry }) => entry.component.key))];
  const sources = direct ? new Map<string, OwnerKey>() : await readSubjectPageSourceOwners(tx, key, candidates);
  if (routeKey) {
    const missing = candidates.filter((candidate) => !sources.has(candidate));
    for (let offset = 0; offset < missing.length; offset += 256) {
      const batch = missing.slice(offset, offset + 256);
      const imported = await candidateSources(
        tx,
        batch.map((candidate_id) => ({
          route: key.route,
          subject_id: subject,
          candidate_id,
        })),
      );
      for (const candidate of batch) {
        const source = imported.get(`${subject}\n${candidate}`);
        if (!source || !('source' in source)) continue;
        await retainSubjectPageSource(tx, { subject: key, candidates: [candidate], source, routeKey });
        const tuple = sourceTuple(routeKey, source);
        sources.set(candidate, { kind: 'source-fence', route: tuple.route, key: fenceKey(tuple) });
      }
    }
  }
  const tuples = new Map<string, SourceFenceTuple>();
  for (const owner of sources.values()) {
    if (tuples.has(owner.key)) continue;
    const [route, source, external_id, field_group] = JSON.parse(owner.key) as [
      number,
      string,
      string,
      ImportedFieldGroup,
    ];
    tuples.set(owner.key, { route, source, external_id, field_group });
  }
  const requested = [...tuples];
  const hidden = new Set<string>();
  for (let offset = 0; offset < requested.length; offset += 100) {
    const batch = requested.slice(offset, offset + 100);
    const fences = await readFences(
      tx,
      batch.map(([, tuple]) => tuple),
    );
    for (const [index, fence] of fences.entries()) if (fence.takenDown) hidden.add(batch[index]![0]);
  }
  for (const { fact, entry, shown } of statements) {
    const owner = sources.get(entry.component.key);
    if (owner) entry.dependencies.push(owner);
    if (shown && (!owner || !hidden.has(owner.key)))
      entry.state = publicState({ property: fact.property, body: fact.body });
  }
  return components;
}
export async function recordSubjectPageDiff(
  tx: CommandTransaction,
  subject: string,
  changeId: string,
  before: PublicComponents,
  after: PublicComponents,
  outbox: CommandEvent[],
  options?: { initialize: true },
) {
  const components: ComponentTransition[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key),
      next = after.get(key);
    components.push({
      component: (next ?? old)!.component,
      before: old?.state ?? absent,
      after: next?.state ?? absent,
      dependencies: next?.dependencies ?? [],
    });
  }
  await recordSubjectPageTransition(tx, {
    subject: { route: routeOf(subject)!, id: subject },
    changeId,
    ...options,
    components,
    outbox,
  });
}
export async function invalidateSubjectPage(
  tx: CommandTransaction,
  subject: string,
  changeId: string,
  outbox: CommandEvent[],
) {
  await recordSubjectPageTransition(tx, {
    subject: { route: routeOf(subject)!, id: subject },
    changeId,
    components: [],
    outbox,
    invalidateGate: true,
  });
}
