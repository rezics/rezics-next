import { termContext } from '@rezics/definitions/extension';
import {
  EVENT_LIMITS,
  FilterError,
  eventTypeIds,
  parseEventCriteria,
  parseSubjectFilter,
  type EventSearchRequest,
  type FilterRelease,
} from '@rezics/filter';
import type { SearchText } from '@rezics/search-text';
import type { Pool } from 'pg';
import { admitGroup } from '../access/gates/admission.ts';
import type { KernelClock } from '../clock.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, type Access, type AccessCheck, type Actor, type Resource } from '../request/access.ts';
import { globalReadEligibility } from '../semantic/eligibility.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';
import { validateHitOptions } from './hits.ts';
import { invalid, unsupported } from './request.ts';
import { admitText } from './text.ts';

/** Subject Search and a mounted timeline share both exposure gates and the current Global read. */
export async function admitEventSearch(
  { pool, access, clock }: { pool: Pool; access: Access; clock: KernelClock },
  {
    actor,
    deadline,
    authorize,
  }: { actor: Actor; deadline: number; authorize?(resource: Resource): Promise<AccessCheck> },
) {
  for (const group of ['search', 'search_advanced'] as const)
    await admitGroup({ pool, access: () => access, actor, group, clientAction: 'subject:read', deadline, clock });
  const resource: Resource = {
    ...SEARCH_GLOBAL_CONTEXT,
    ...(access.prepare && { eligibility: globalReadEligibility('subject:read') }),
  };
  const check = authorize
    ? await authorize(resource)
    : await accessCheck(access, actor, 'subject:read', resource, { pool, deadline });
  if (
    !(await withBoundedReadConnection(pool, deadline, (client) => check(client), {
      deadlineError: () => new ProblemError('deadline_exceeded'),
    }))
  )
    throw new ProblemError('forbidden');
}

/** The active release, including all Event subtypes, is the sole global relation vocabulary. */
export function parseEventRequest(request: EventSearchRequest<SearchText>, release: FilterRelease) {
  if (request.representation !== 'events-v1') invalid('/representation', 'invalid_format');
  for (const key of Object.keys(request))
    if (!['representation', 'events', 'filter', 'languages', 'text', 'limit', 'cursor'].includes(key))
      unsupported('/' + key);
  const { languages = [] } = validateHitOptions(request);
  const limit = request.limit ?? EVENT_LIMITS.defaultPage;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > EVENT_LIMITS.page) invalid('/limit', 'out_of_range');
  const text = request.text === undefined ? undefined : admitText(request.text);
  const types = eventTypeIds(release);
  if (!types.size) throw new ProblemError('semantic_not_ready');
  const properties = new Set<string>();
  const extensions = new Set<string>();
  for (const type of types)
    for (const id of release.types[type]!.facets ?? []) {
      const definition = release.properties[id];
      if (definition?.datatype === 'wikibase-item' && definition.relation) properties.add(id);
    }
  let pointer = '';
  try {
    const criteria = parseEventCriteria(request.events);
    for (const [i, { property, concept }] of (criteria.relations ?? []).entries()) {
      const path = '/events/relations/' + i;
      if (!properties.has(property)) {
        // Semantic verifies the effective Context release, Event domain and reader on every opening.
        if (
          !criteria.contextId ||
          criteria.contextId === SEARCH_GLOBAL_CONTEXT.id ||
          termContext(property) !== criteria.contextId
        )
          unsupported(path + '/property');
        extensions.add(property);
      }
      if (concept && property !== 'wdt:P921' && property !== 'rezics:eventKind') unsupported(path + '/concept');
    }
    let collectionId: string | undefined;
    if (request.filter !== undefined) {
      pointer = '/filter';
      const parsed = parseSubjectFilter(request.filter);
      if (parsed.kind !== 'collection' || !('collection' in parsed.filter)) unsupported('/filter');
      collectionId = parsed.collectionId;
    }
    return { criteria, limit, text, collectionId, languages, types, properties, extensions: [...extensions] };
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map((field) => ({ ...field, pointer: pointer + field.pointer })),
      });
    throw error;
  }
}

export type EventPlan = ReturnType<typeof parseEventRequest>;
