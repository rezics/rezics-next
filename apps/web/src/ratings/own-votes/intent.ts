import type { OwnVoteActions, OwnVoteEntry } from './types';
import { validVoteRevision } from '../question-contract';
import { votePairKey } from './inventory';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type VoteChange =
  | { method: 'PUT'; body: Readonly<{ units: number; audience: 'private' | 'public'; expectedRevision: number }> }
  | { method: 'DELETE'; body: null; query: Readonly<{ expectedRevision: number }> };

export type OwnVoteIntent = Readonly<
  VoteChange & {
    viewer: string;
    targetId: string;
    questionId: string;
    pair: string;
    path: string;
    key: string;
    actions: OwnVoteActions;
  }
>;

export function ownVotePath(targetId: string, questionId: string): string {
  return `/v1/subjects/${targetId}/ratings/${questionId}/vote`;
}

export function isAdmittedVoteAction(entry: OwnVoteEntry, action: unknown, method: 'PUT' | 'DELETE' | 'GET'): boolean {
  if (!record(action)) return false;
  const expected = ownVotePath(entry.targetId, entry.questionId);
  if (method === 'PUT') return action.state === 'editable' && action.put === expected;
  if (method === 'DELETE')
    return (
      (action.state === 'editable' || action.state === 'retired' || action.state === 'clear_only') &&
      action.clear === expected
    );
  return (
    (action.state === 'editable' || action.state === 'retired' || action.state === 'clear_only') &&
    action.readback === expected
  );
}

/** Describe only commands the editor can pair with an exact readback. */
export function ownVoteControls(entry: OwnVoteEntry) {
  const read = isAdmittedVoteAction(entry, entry.actions, 'GET');
  return {
    editable: read && isAdmittedVoteAction(entry, entry.actions, 'PUT'),
    canClear: read && isAdmittedVoteAction(entry, entry.actions, 'DELETE'),
  };
}

export function validOwnVoteUnits(units: number, scale: { min: number; max: number; displayStep: number }): boolean {
  return (
    Number.isSafeInteger(units) &&
    units >= scale.min &&
    units <= scale.max &&
    scale.displayStep > 0 &&
    (units - scale.min) % scale.displayStep === 0
  );
}

export function createOwnVoteIntent(
  viewer: string,
  entry: OwnVoteEntry,
  method: 'PUT' | 'DELETE',
  units?: number,
  key = crypto.randomUUID(),
  audience = entry.own.audience,
): OwnVoteIntent {
  const expectedRevision = entry.own.revision;
  if (
    !uuid.test(viewer) ||
    !uuid.test(entry.targetId) ||
    !uuid.test(entry.questionId) ||
    !uuid.test(key) ||
    !validVoteRevision(expectedRevision)
  )
    throw new Error('This rating is no longer available. Review the current page.');
  let change: VoteChange;
  if (method === 'PUT') {
    if (
      entry.actions.state !== 'editable' ||
      !isAdmittedVoteAction(entry, entry.actions, 'PUT') ||
      !isAdmittedVoteAction(entry, entry.actions, 'GET') ||
      units === undefined ||
      !validOwnVoteUnits(units, entry.question.scale)
    )
      throw new Error('Choose a value on this question’s scale.');
    change = { method, body: Object.freeze({ units, audience, expectedRevision }) };
  } else if (
    entry.actions.state === 'unavailable' ||
    !isAdmittedVoteAction(entry, entry.actions, 'DELETE') ||
    !isAdmittedVoteAction(entry, entry.actions, 'GET')
  ) {
    throw new Error('This rating cannot be cleared from its current page.');
  } else {
    change = { method, body: null, query: Object.freeze({ expectedRevision }) };
  }
  return Object.freeze({
    viewer,
    targetId: entry.targetId,
    questionId: entry.questionId,
    pair: votePairKey(entry),
    ...change,
    path: ownVotePath(entry.targetId, entry.questionId),
    key,
    actions: Object.freeze({ ...entry.actions }),
  });
}

export function parseOwnVoteIntent(input: unknown): OwnVoteIntent | null {
  if (!record(input)) return null;
  const value = input;
  const viewer = value.viewer;
  const targetId = value.targetId;
  const questionId = value.questionId;
  const pair = value.pair;
  const method = value.method;
  const path = value.path;
  const key = value.key;
  const rawBody = value.body;
  if (
    typeof viewer !== 'string' ||
    !uuid.test(viewer) ||
    typeof targetId !== 'string' ||
    !uuid.test(targetId) ||
    typeof questionId !== 'string' ||
    !uuid.test(questionId) ||
    pair !== votePairKey({ targetId, questionId }) ||
    (method !== 'PUT' && method !== 'DELETE') ||
    path !== ownVotePath(targetId, questionId) ||
    typeof key !== 'string' ||
    !uuid.test(key)
  )
    return null;
  const actions = parseActions(value.actions);
  if (!actions) return null;
  if (
    method === 'PUT'
      ? actions.state !== 'editable' || actions.put !== path || actions.readback !== path
      : actions.state === 'unavailable' || actions.clear !== path || actions.readback !== path
  )
    return null;
  const common = {
    viewer,
    targetId,
    questionId,
    pair,
    path,
    key,
    actions,
  };
  if (method === 'PUT') {
    if (!record(rawBody) || typeof rawBody.units !== 'number' || !Number.isSafeInteger(rawBody.units)) return null;
    const { audience, expectedRevision } = rawBody;
    if ((audience !== 'public' && audience !== 'private') || !validVoteRevision(expectedRevision)) return null;
    return { ...common, method, body: Object.freeze({ units: rawBody.units, audience, expectedRevision }) };
  }
  if (rawBody !== null || !record(value.query) || !validVoteRevision(value.query.expectedRevision)) return null;
  return { ...common, method, body: null, query: Object.freeze({ expectedRevision: value.query.expectedRevision }) };
}

function parseActions(value: unknown): OwnVoteActions | null {
  if (!record(value)) return null;
  if (value.state === 'editable' && 'put' in value && 'clear' in value && 'readback' in value) {
    if (typeof value.put === 'string' && typeof value.clear === 'string' && typeof value.readback === 'string')
      return { state: 'editable', put: value.put, clear: value.clear, readback: value.readback };
  }
  if (
    value.state === 'clear_only' &&
    value.reason === 'target_changed' &&
    typeof value.clear === 'string' &&
    typeof value.readback === 'string'
  )
    return { state: 'clear_only', reason: 'target_changed', clear: value.clear, readback: value.readback };
  if (value.state === 'retired' && value.reason === 'question_retired' && 'clear' in value && 'readback' in value) {
    if (typeof value.clear === 'string' && typeof value.readback === 'string')
      return { state: 'retired', reason: 'question_retired', clear: value.clear, readback: value.readback };
  }
  if (
    value.state === 'unavailable' &&
    (value.reason === 'merged_source' || value.reason === 'identity_pending' || value.reason === 'read_only')
  )
    return { state: 'unavailable', reason: value.reason };
  return null;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
