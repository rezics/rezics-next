import {
  collectionTargetIdentity,
  isCatalogueTarget,
  isCollectionTarget,
  sameResource,
} from '@rezics/operations/resource';
import { defaults, rankPage } from '../feed-tuning.ts';
import { readChanges } from './changes.ts';
import { readFeedConfiguration } from './feed-configuration.ts';
import { readFeedPage } from './feeds.ts';
import { advance, fingerprint, keep, restart, type PersonalRule, type Position } from './rule-contract.ts';
import { AgentError, result, type AgentContext } from './runtime.ts';

type Following = Extract<PersonalRule, { kind: 'following' }>;

async function filtersFor(context: AgentContext, rule: Following) {
  if (rule.filters !== 'saved') return rule.filters;
  const { settings } = await readFeedConfiguration(context);
  const saved = settings.feedTuning?.find((entry) => entry.id === 'following');
  if (!saved?.allOf?.length && !saved?.anyOf?.length && !saved?.exclude?.length)
    throw new AgentError('Check saved Following filters. To review the whole stream explicitly use filters {}.');
  return {
    ...(saved?.allOf && { allOf: saved.allOf }),
    ...(saved?.anyOf && { anyOf: saved.anyOf }),
    ...(saved?.exclude && { exclude: saved.exclude }),
  };
}

function marker(item: ReturnType<typeof readFeedPage>['items'][number]) {
  const { id, occurredAt } = item;
  if (
    item.source !== 'following' ||
    typeof id !== 'string' ||
    !id.length ||
    id.length > 512 ||
    typeof occurredAt !== 'string' ||
    occurredAt.length > 64 ||
    !Number.isFinite(Date.parse(occurredAt))
  )
    throw new AgentError('Invalid Following activity. Keep the last completed visit.');
  return { id, occurredAt };
}

/** A native cursor is only for the current pass. Save the newest visible activity across visits. */
export async function checkFollowing(context: AgentContext, rule: Following, position?: Position) {
  if (position && position.kind !== 'following') restart();
  const filters = await filtersFor(context, rule);
  const criteria = await fingerprint(filters);
  if (position && position.criteria !== criteria) restart();
  const query = {
    stream: 'following' as const,
    limit: 20,
    ...(rule.itemKind && { kind: rule.itemKind }),
    ...(position?.step && { cursor: position.step.cursor }),
  };
  const response = await context.kernel().feedItems.get({ query, headers: { 'accept-language': rule.language } });
  const previous = position?.previous;
  let page: ReturnType<typeof readFeedPage>;
  try {
    page = readFeedPage(result(response), query, true, query.limit);
  } catch (error) {
    if (!position?.step || !(error instanceof AgentError) || error.cause?.kind !== 'problem') throw error;
    const { code } = error.cause.problem;
    if (code !== 'invalid_cursor' && code !== 'stale_cursor') throw error;
    // Abandon only this pass. A completed empty visit (null) must still report the first new activity.
    const checkpoint = await keep(context, rule, {
      kind: rule.kind,
      criteria,
      ...(previous !== undefined && { previous }),
    });
    return { kind: rule.kind, state: 'restart' as const, reason: code, end: false, items: [], filters, checkpoint };
  }
  if (page.sources.following !== 'ready')
    throw new AgentError('Following is unavailable. Keep this position and retry the same page.', {
      code: 'following_unavailable',
      next: 'retry_selection',
      retryable: true,
    });
  if (rule.itemKind && page.items.some((item) => item.kind !== rule.itemKind)) restart();
  const markers = page.items.map(marker);
  const head = position?.head ?? markers[0] ?? null;
  const baseline = previous === undefined;
  const boundary = previous
    ? markers.findIndex(({ id, occurredAt }) => id === previous.id && occurredAt === previous.occurredAt)
    : -1;
  // Keep equal timestamps on both sides of a page boundary. The exact ID ends the visit.
  if (
    previous &&
    boundary < 0 &&
    (page.next === null || markers.some((item) => Date.parse(item.occurredAt) < Date.parse(previous.occurredAt)))
  )
    return {
      kind: rule.kind,
      state: 'review' as const,
      reason: 'missing_activity',
      end: true,
      checkpoint: null,
      items: [],
      filters,
    };
  const candidates = baseline ? [] : boundary < 0 ? page.items : page.items.slice(0, boundary);
  const { items, filtered } = rankPage(
    candidates,
    (item) => ({
      id: item.id,
      title: item.title ?? '',
      detail: item.excerpt ?? '',
      label: item.kind,
      group: item.destination.id,
      bylines: item.authors?.flatMap(({ name }) => (name ? [name] : [])) ?? [],
    }),
    { ...defaults('following'), ...filters },
  );
  const step = (baseline && head) || boundary >= 0 ? null : await advance(position?.step, page.next);
  const checkpoint = await keep(context, rule, {
    kind: rule.kind,
    criteria,
    ...(step ? { step, head, ...(previous !== undefined && { previous }) } : { previous: head }),
  });
  return {
    kind: rule.kind,
    state: baseline ? ('baseline' as const) : ('activity' as const),
    asOf: page.asOf,
    items,
    filters,
    filtered,
    end: !step,
    checkpoint,
  };
}

/** History withholds its Subject and notes. Only an independent live read can supply a title. */
async function currentTitle(context: AgentContext, collectionId: string, memberId: string, mode: 'private' | 'shared') {
  const response = await context
    .kernel()
    .collections({ collectionId })
    .members({ memberId })
    .get({
      query: mode === 'private' ? { ownerManagement: true } : {},
    });
  if (response.status === 404) return null;
  const { collection, member } = result(response);
  if (collection.id !== collectionId || member.id !== memberId) restart();
  const { target, subject, resource } = member;
  if (!isCollectionTarget(target)) return null;
  if (isCatalogueTarget(target)) {
    if (subject?.id !== target.id || member.subjectId !== target.id) return null;
    return { target: collectionTargetIdentity(target), title: subject.label?.value ?? null };
  }
  if (!resource || !sameResource(resource, target)) return null;
  return { target: collectionTargetIdentity(target), title: resource.title };
}

export async function checkAdditions(
  context: AgentContext,
  rule: Extract<PersonalRule, { kind: 'collection_additions' }>,
  position?: Position,
) {
  if (position && position.kind !== 'collection_additions') restart();
  const scope = { kind: 'collection' as const, collectionId: rule.collectionId };
  const page = await readChanges(context, {
    scope,
    ...(position && { checkpoint: position.cursor }),
  });
  const additions = page.items.flatMap((item) =>
    item.kind === 'collection' && ['added', 'transferred_in', 'restored'].includes(item.operation) ? [item] : [],
  );
  const current = new Map<string, Awaited<ReturnType<typeof currentTitle>>>();
  if (rule.currentTitles && additions.length) {
    for (const { occurrenceId } of additions) {
      if (!current.has(occurrenceId))
        current.set(occurrenceId, await currentTitle(context, rule.collectionId, occurrenceId, rule.currentTitles));
    }
    // A missing occurrence can also mean access was lost. Recheck the curator before returning the batch.
    await readChanges(context, { scope });
  }
  const items = additions.map((item) => ({
    ...item,
    ...(rule.currentTitles && { current: current.get(item.occurrenceId) ?? null }),
  }));
  const checkpoint =
    page.state === 'review' ? null : await keep(context, rule, { kind: rule.kind, cursor: page.checkpoint });
  return {
    kind: rule.kind,
    collectionId: rule.collectionId,
    state: page.state,
    coverage: page.coverage,
    ...(page.reason && { reason: page.reason }),
    items,
    filtered: page.items.length - items.length,
    end: page.end,
    checkpoint,
  };
}
