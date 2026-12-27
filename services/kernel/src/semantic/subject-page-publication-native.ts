import { advanceLinkDate, publicationDate } from './link-date.ts';
import { dateOrderKey } from './link-keys.ts';
import type { InitialBookBody, SemanticRecordSourceSet } from './record-source-set.ts';
import type { Release } from '@rezics/definitions';
import type { CommandEvent, CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { isRelationProperty, type FactRow } from './item.ts';
import { globalSlotViews, slotView } from './slots.ts';
import { withPublicStatementReader } from './statement-disclosure.ts';
import { loadRelatedIdentities } from './related-subject-read.ts';
import { candidateSources, sourceTuple, fenceKey } from './fences.ts';
import { readSubjectPageLabels } from './subject-page-publication-labels.ts';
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

type PublicComponent = {
  component: ComponentKey;
  state: PublicState;
  dependencies: OwnerKey[];
  dateOrder?: string;
  fencedDate?: boolean;
};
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
  const { labels, hidden } = await readSubjectPageLabels(tx, subject, routeKey, [language]);
  const fact = labels.find((row) => row.language === language);
  if (!fact) return;
  return pageLabel(fact.language, fact.value, fact.source, routeKey, hidden);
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

/** Resolve exactly the charged repair slots in a single command snapshot. */
export async function readSubjectPageSlots(
  tx: CommandTransaction,
  subject: string,
  slots: readonly { property: string; slot: string }[],
  release: Release,
  routeKey: Uint8Array,
): Promise<PublicComponents[]> {
  if (slots.length > 32) throw new RangeError('Native source budget exceeds 32');
  const components: PublicComponents[] = slots.map(() => new Map());
  if (!slots.length) return components;
  return withPublicStatementReader(async () => {
    const original = (await loadRelatedIdentities(tx, [subject])).get(subject);
    if (!original || original.visibility !== 'visible' || original.redirect) return components;
    const views = await globalSlotViews(
      tx,
      slots.map(({ property, slot }) => ({ subject, property, slot })),
    );
    // Share target and provenance lookups only while every candidate identifies
    // one slot. An id that occurs in two slots must never borrow the other view.
    const owners = new Map<string, number>();
    const facts: FactRow[] = [];
    const project = async () => {
      if (!facts.length) return;
      const found = await subjectPageFacts(tx, subject, facts, release, routeKey);
      for (const [name, component] of found) components[owners.get(component.component.key)!]!.set(name, component);
      owners.clear();
      facts.length = 0;
    };
    for (const [index, view] of views.entries()) {
      for (const fact of view.facts) {
        const candidate = fact.statement_id;
        if (!candidate) throw new Error('Unaddressed statement in a public slot');
        if (facts.length === 512 || owners.has(candidate)) await project();
        owners.set(candidate, index);
        facts.push(fact);
      }
    }
    await project();
    return components;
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
  const supported =
    routeKey && labelLanguages.length
      ? await readSubjectPageLabels(tx, { route: routeOf(subject)!, id: subject }, routeKey, labelLanguages)
      : undefined;
  const hiddenLabels = supported?.hidden ?? new Set<string>();
  const statements: { fact: FactRow; shown: boolean; entry: PublicComponent }[] = [];
  for (const fact of facts) {
    if (fact.operation !== 'assert') continue;
    if (fact.kind === 'label' && fact.language) {
      const active = supported?.labels.find((row) => row.language === fact.language && row.value === fact.body);
      if (supported && !active) continue;
      components.set(
        `label:${fact.language}`,
        pageLabel(fact.language, fact.body, active?.source, routeKey, hiddenLabels),
      );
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
    if (shown && (!owner || !hidden.has(owner.key))) {
      entry.state = publicState({ property: fact.property, body: fact.body });
      if (fact.property === publicationDate) {
        const { value } = fact.body as { value: { type: string; content?: unknown } };
        if (value.type === 'value') entry.dateOrder = dateOrderKey(value.content);
      }
    } else if (fact.property === publicationDate && owner && hidden.has(owner.key)) {
      entry.fencedDate = true;
    }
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
  // Derive from the disclosed Global slot, including Source fences. This covers adoption,
  // moderation, contribution lifecycle and imported retraction through the same writer.
  let oldDate = '1';
  let newDate = '1';
  let removedFencedDate = false;
  const components: ComponentTransition[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key),
      next = after.get(key);
    // A takedown can precede removal of its dependency, before fanout
    // reaches this owner. The previous link may still carry the old date.
    if (old?.fencedDate && !next?.fencedDate) removedFencedDate = true;
    if (old?.dateOrder && old.dateOrder < oldDate) oldDate = old.dateOrder;
    if (next?.dateOrder && next.dateOrder < newDate) newDate = next.dateOrder;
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
  if (!options?.initialize && (oldDate !== newDate || removedFencedDate))
    outbox.push(...(await advanceLinkDate(tx, subject)));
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
