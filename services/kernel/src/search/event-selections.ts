import { isDeepStrictEqual } from 'node:util';
import { eventDateMatches, type EventCard, type EventDate } from '@rezics/filter';
import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { readSelectedEvents, type SelectedEvent, type SelectedEventInput } from '../semantic/index.ts';
import { CONCEPT_BROWSE_LIMITS, currentConceptMemberships } from './concept-browse.ts';
import { prepareConceptDiscoveryFilter } from './concept-discovery.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import type { EventPlan } from './event-admission.ts';
import {
  eventCard,
  eventEvidence,
  eventText,
  selectedEventDate,
  visibleEventLink,
  type EventEvidence,
} from './event-cards.ts';
import type { SearchCursorBinding } from './cursor.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import type { EventSearchContext } from './service-contract.ts';

export const EVENT_BATCH = 16;
const linkLimit = 256;

export function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}
export function restart(): never {
  throw new ProblemError('search_restart_required');
}

type SelectionDependencies = {
  pool: Pool;
  prefix: string;
  plan: EventPlan;
  reader: EventSearchContext;
  binding: SearchCursorBinding;
  matcher: ReturnType<typeof createCurrentTextMatcher>;
};

async function conceptCuts({ pool, prefix, binding, reader, plan }: SelectionDependencies) {
  const selections = (plan.criteria.relations ?? []).flatMap(({ property, concept, in: targets }, operand) =>
    concept ? targets.map((root) => ({ operand, property, concept, root })) : [],
  );
  if (!selections.length) return [];
  const execution = await prepareConceptDiscoveryFilter({
    pool,
    prefix,
    routeKey: reader.scope.routeKey,
    principal: binding.principal,
    request: binding.request,
    deadline: reader.deadline,
    limit: plan.limit,
    countCandidateLimit: 0,
    filter: { or: selections.map(({ property, root, concept }) => ({ statement: { property, in: [root], concept } })) },
  }).catch((error: unknown) => {
    if (error instanceof SearchOperationError && error.code === 'invalid_request')
      throw new ProblemError('invalid_request', { errors: [{ pointer: '/events/relations', code: 'invalid_format' }] });
    throw error;
  });
  return selections.map(({ property, root, operand, concept }) => {
    const selection = { property, scheme: concept.scheme, concept: root };
    const cut = execution?.resolveCut({ subject: root, selection }) ?? unavailable();
    return { operand, cut, descendants: concept.includeChildren === true };
  });
}

/** A selected Context supplies the facts. A sealed, public SKOS hierarchy supplies membership only. */
async function conceptMatches(cuts: Awaited<ReturnType<typeof conceptCuts>>, rows: readonly EventEvidence[]) {
  const accepted = new Map<number, Set<string>>();
  for (const { operand, cut, descendants } of cuts) {
    const { source, store, state } = cut;
    const { concept, property } = state.selection;
    const keys = new Set([concept]);
    if (descendants)
      for (const row of rows)
        for (const relation of row.relations) if (relation.property === property) keys.add(relation.subjectId);
    const ids = [...keys];
    const current = accepted.get(operand) ?? new Set<string>();
    const { pageSize } = CONCEPT_BROWSE_LIMITS;
    for (let i = 0; i < ids.length; i += pageSize) {
      const group = ids.slice(i, i + pageSize);
      const results = await currentConceptMemberships(source, store, state, group);
      if (
        results.length !== group.length ||
        group.some((_, j) => typeof results[j] !== 'boolean') ||
        (i === 0 && results[0] !== true)
      )
        unavailable();
      for (const [j, matched] of results.entries()) if (matched) current.add(group[j]!);
    }
    accepted.set(operand, current);
  }
  return accepted;
}

export async function openEventSelections(deps: SelectionDependencies) {
  const { reader, plan, matcher, pool } = deps;
  const { scope, deadline, eventMembership } = reader;
  const { criteria, languages, extensions, types, text } = plan;
  const actor = scope.actor ?? unavailable();
  const context = criteria.contextId;
  const base: Omit<SelectedEventInput, 'ids'> = {
    pool,
    access: scope.access,
    routeKey: scope.routeKey,
    actor,
    deadline,
    ...(context && { context }),
    languages,
    properties: extensions,
  };
  async function observe(ids: readonly string[]) {
    const result = await readSelectedEvents({ ...base, ids });
    if (result.state === 'invalid')
      throw new ProblemError('invalid_request', { errors: [{ pointer: '/events', code: 'invalid_format' }] });
    if (result.state !== 'available' || !result.digest || result.events.size !== ids.length) unavailable();
    return result;
  }
  const opening = await observe([]);
  const cuts = await conceptCuts(deps);
  const basis = [opening.digest, cuts.map(({ cut }) => cut.state.binding)];

  async function read(ids: readonly string[]) {
    const events = new Map<string, SelectedEvent | null>();
    for (let i = 0; i < ids.length; i += EVENT_BATCH) {
      const group = ids.slice(i, i + EVENT_BATCH);
      const result = await observe(group);
      if (result.digest !== opening.digest) restart();
      for (const id of group) {
        const event = result.events.get(id);
        if (event === undefined || (event && event.id !== id)) unavailable();
        events.set(id, event);
      }
    }
    return events;
  }

  async function capture(ids: readonly string[], closing: boolean): Promise<EventCard[]> {
    if (new Set(ids).size !== ids.length) unavailable();
    const selected: { event: SelectedEvent; date: EventDate }[] = [];
    // Even an empty final seek must prove that the saved Scope is still readable.
    if (closing && !ids.length && eventMembership) {
      const proof = await eventMembership.match([], true);
      if (!Array.isArray(proof) || proof.length) unavailable();
    }
    for (let i = 0; i < ids.length; i += EVENT_BATCH) {
      const keys = ids.slice(i, i + EVENT_BATCH);
      let included = keys;
      if (eventMembership) {
        const members = await eventMembership.match(keys, closing);
        if (
          !Array.isArray(members) ||
          members.length !== keys.length ||
          keys.some((_, j) => typeof members[j] !== 'boolean')
        )
          unavailable();
        included = keys.filter((_, j) => members[j] === true);
      }
      const events = await read(included);
      const points: typeof selected = [];
      for (const event of events.values()) {
        if (!event || !types.has(event.type)) continue;
        const date = selectedEventDate(event);
        if (date === undefined || !eventDateMatches(date, criteria)) continue;
        points.push({ event, date });
      }
      if (!text || !points.length) selected.push(...points);
      else {
        const matches = await matcher.matchesTexts(
          points.map(({ event }) => eventText(event)),
          text,
        );
        if (matches.length !== points.length || points.some((_, j) => typeof matches[j] !== 'boolean')) unavailable();
        selected.push(...points.filter((_, j) => matches[j] === true));
      }
    }

    // Keep all predicate targets, then spend the remaining link allowance on presentation.
    // Never project an Event target until its own work and release have been checked.
    const requested = new Set(criteria.relations?.flatMap((relation) => relation.in));
    const linked = new Set<string>();
    const others = new Set<string>();
    for (const { event } of selected) {
      for (const [id, target] of Object.entries(event.related)) {
        if (!types.has(target.type)) continue;
        if (requested.has(id)) linked.add(id);
        else if (others.size < linkLimit) others.add(id);
      }
    }
    if (linked.size > linkLimit) unavailable();
    for (const id of others) if (linked.size < linkLimit) linked.add(id);
    const eligible = new Set<string>();
    for (const [id, event] of await read([...linked])) if (event && visibleEventLink(event, criteria)) eligible.add(id);
    const evidence = selected.flatMap(({ event, date }) => eventEvidence(plan, event, date, eligible) ?? []);
    const concepts = await conceptMatches(cuts, evidence);
    return evidence.flatMap((row) => eventCard(row, criteria, concepts) ?? []);
  }

  return {
    basis,
    async select(ids: readonly string[]) {
      const cards = await capture(ids, false);
      return {
        cards,
        async confirm() {
          if (!isDeepStrictEqual(await capture(ids, true), cards)) restart();
        },
      };
    },
    async confirm() {
      if ((await observe([])).digest !== opening.digest) restart();
      await conceptMatches(cuts, []);
    },
  };
}

export type EventSelections = Awaited<ReturnType<typeof openEventSelections>>;
