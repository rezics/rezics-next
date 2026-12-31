import {
  collectionTargetIdentity,
  isCatalogueTarget,
  isCollectionTarget,
  sameResource,
} from '@rezics/operations/resource';
import { Value } from 'typebox/value';
import { readingCheckpoint } from '../reading-cursor.ts';
import { readCollection } from './collection-common.ts';
import { readMemberPage, readOccurrence } from './collection-members.ts';
import { changed, stamp, type ReviewRequest, type ReviewState } from './collection-review-state.ts';
import { AgentError, id, result, type AgentContext } from './runtime.ts';

export function reviewReads(request: ReviewRequest) {
  return [
    'collection.get',
    'collection_member.list',
    ...(request.scope === 'all-matches' ? ['definitions.read_active'] : []),
    ...(request.returnEntries.length && request.visibility !== 'unlisted' ? ['collection_member.shared_get'] : []),
  ];
}

export async function checkSource(context: AgentContext, request: ReviewRequest, state: ReviewState) {
  const parent = await readCollection(context, request.collectionId, { ownerManagement: true });
  if (
    parent.membershipKind !== 'curated' ||
    parent.revision !== request.revision ||
    parent.visibility !== request.visibility
  )
    changed();
  if (request.scope === 'all-matches') {
    const active = result(await context.kernel().definitions.active.get());
    if (
      active.digest !== request.filterReleaseKey ||
      !Number.isSafeInteger(active.head) ||
      active.head < 0 ||
      (state.definitionHead !== null && active.head !== state.definitionHead)
    )
      changed();
    state.definitionHead = active.head;
  }
}

function titleOf(text: unknown) {
  if (text === null) return;
  if (typeof text !== 'string' || !text.isWellFormed()) changed();
  const clean = text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
  // An imported title can itself be a locator. Show only the position in that case.
  if (!clean || /[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|[a-f\d]{32}/i.test(clean)) return;
  return clean.length <= 180 ? clean : clean.slice(0, 179).replace(/[\uD800-\uDBFF]$/, '') + '…';
}

// BASIC matches carry canonical Subject IDs, not placements. Resolve only the exact IDs approved in Web.
// The shared reader uses ownerManagement for private lists and public disclosure for public lists.
async function resolve(context: AgentContext, request: ReviewRequest) {
  const selected: ReviewState['selected'] = [];
  const titles = new Map<number, string>();
  if (request.visibility === 'unlisted') return { selected, titles };
  for (const { number, memberId } of request.returnEntries) {
    const { member, collection } = await readOccurrence(context, {
      collectionId: request.collectionId,
      memberId,
      ...(request.visibility === 'private' && { ownerManagement: true }),
    });
    if (collection.revision !== request.revision || !isCollectionTarget(member.target)) changed();
    const target = collectionTargetIdentity(member.target);
    const subject = member.subject;
    const resource = member.resource;
    let canonical: string | null = null;
    let label;
    if (isCatalogueTarget(target)) {
      if (member.subjectId !== target.id || !subject || !Value.Check(id, subject.id)) changed();
      canonical = subject.id;
      label = subject.label === null ? null : subject.label?.value;
    } else {
      if (
        request.scope === 'all-matches' ||
        member.subjectId !== null ||
        !resource ||
        !sameResource(resource, target) ||
        (resource.family === 'post' && !Value.Check(id, resource.threadId))
      )
        changed();
      label = resource.title;
    }
    const title = titleOf(label);
    const identity = stamp({
      memberId,
      target,
      canonical,
      label,
      thread: resource?.threadId ?? null,
      destination: member.destination ?? null,
    });
    selected.push({ number, identity, subject: canonical, target: stamp(target) });
    if (title) titles.set(number, title);
  }
  return { selected, titles };
}

export class Waiting extends Error {
  constructor(readonly seconds: number) {
    super('Preparing this list page.');
  }
}

async function windowAt(context: AgentContext, request: ReviewRequest, state: ReviewState, before: string | null) {
  const response = await readMemberPage(context, {
    collectionId: request.collectionId,
    limit: request.limit,
    view: request.view,
    ...(before !== null && { cursor: before }),
    ...(request.scope === 'all-matches' && { sort: request.sort, filter: request.filter }),
  });
  if (response.collectionId !== request.collectionId) changed();
  if ('preparing' in response) throw new Waiting(response.retryAfterSeconds ?? 1);
  const found = new Map<number, number>();
  const rows: string[] = [];
  let previous: string | null = null;
  for (const member of response.members) {
    if ('kind' in member && member.kind === 'dynamic') {
      if (request.scope !== 'all-matches' || 'id' in member || (previous !== null && member.subjectId <= previous))
        changed();
      previous = member.subjectId;
      for (const item of state.selected) if (item.subject === member.subjectId) found.set(item.number, rows.length);
      rows.push(member.subjectId);
    } else {
      if (request.scope !== 'all-occurrences' || !('id' in member) || !isCollectionTarget(member.target)) changed();
      const target = collectionTargetIdentity(member.target);
      if (member.subjectId !== (isCatalogueTarget(target) ? target.id : null)) changed();
      const match = request.returnEntries.find(({ memberId }) => memberId === member.id);
      if (match) {
        const selected = state.selected.find((entry) => entry.number === match.number);
        if (request.visibility !== 'unlisted' && selected?.target !== stamp(target)) changed();
        found.set(match.number, rows.length);
      }
      rows.push(stamp({ memberId: member.id, target, ...(match && { destination: member.destination ?? null }) }));
    }
  }
  // A native cursor may be reissued. Compare the disclosed page and whether the list ended here.
  return { rows, found, next: response.next, previous, proof: stamp({ rows, more: response.next !== null }) };
}

/** At most one new native window per step, including a window with zero visible results. */
export async function readNext(context: AgentContext, request: ReviewRequest, state: ReviewState) {
  if (!state.pages) state.selected = (await resolve(context, request)).selected;
  const { rows, next, found, previous, proof } = await windowAt(context, request, state, state.cursor);
  if (request.scope === 'all-matches' && rows.length && state.lastSubject && rows[0]! <= state.lastSubject) changed();
  if (previous) state.lastSubject = previous;
  const trail = readingCheckpoint(state.trail, state.cursor, next);
  if (!trail || !Number.isSafeInteger(trail.interval)) changed();
  state.trail = trail;
  const seen = new Set(state.witnesses.flatMap((item) => item.numbers));
  if (found.size) {
    for (const number of found.keys()) {
      if (seen.has(number)) changed();
      seen.add(number);
    }
    state.witnesses.push({ before: state.cursor, offset: state.rows, page: proof, numbers: [...found.keys()] });
  }
  state.pages++;
  state.rows += rows.length;
  if (!Number.isSafeInteger(state.pages) || !Number.isSafeInteger(state.rows)) changed();
  state.cursor = next;
  state.complete = next === null;
  if (state.complete && seen.size !== request.returnEntries.length) changed();
}

// Recheck the current target, label, membership and page for every approved number. A catalogue merge
// or loss of disclosure can change a row without changing the parent revision. No second whole scan.
export async function evidence(context: AgentContext, request: ReviewRequest, state: ReviewState) {
  const { selected, titles } = await resolve(context, request);
  if (!Value.Equal(selected, state.selected)) changed();
  const ranks = new Map<number, number>();
  for (const proof of state.witnesses) {
    const page = await windowAt(context, request, state, proof.before);
    if (page.proof !== proof.page || !Value.Equal([...page.found.keys()], proof.numbers)) changed();
    for (const [number, index] of page.found) ranks.set(number, proof.offset + index + 1);
  }
  return request.returnEntries.map(({ number }) => {
    const rank = ranks.get(number);
    if (!rank || rank > state.rows) changed();
    // Unlisted lists have no native exact title reader. Other labels can also be absent.
    return {
      number,
      rank,
      title: titles.get(number) ?? 'Entry ' + number,
      ...(!titles.has(number) && { numberOnly: true }),
    };
  });
}

export function scopeSupported(request: ReviewRequest) {
  if (request.visibility === 'unlisted' && request.scope === 'all-matches' && request.returnEntries.length)
    throw new AgentError(
      'Unlisted matches have no exact occurrence reader. Choose no return entries or use the selected titles in Web.',
      {
        code: 'list_review_unlisted',
        next: 'request_current_selection',
      },
    );
}
