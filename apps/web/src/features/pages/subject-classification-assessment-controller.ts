import {
  addAssessmentCost,
  classificationAssociationKey,
  emptyAssessmentCost,
  type ClassificationAggregateOutcome,
  type ClassificationAssociationIdentity,
  type ClassificationAssessmentCost,
  type ClassificationOwnOutcome,
} from './subject-classification-assessment';
import {
  newClassificationEditAllowed,
  replayClassificationCommand,
  type ClassificationCommand,
  type ClassificationCommandOutcome,
} from './subject-classification-assessment-commands';
import {
  assessmentReadMatches,
  assessmentVisitKey,
  readSubjectClassificationAssessment,
  type ClassificationAssessmentRead,
} from './subject-classification-assessment-actions';

export type ClassificationAssessmentSession = 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';

export type ClassificationAssessmentSnapshot = Readonly<{
  visit: string;
  identity: ClassificationAssociationIdentity | null;
  reader: string | null;
  session: ClassificationAssessmentSession;
  own: ClassificationOwnOutcome;
  aggregate: ClassificationAggregateOutcome;
  command: ClassificationCommandOutcome | null;
  cost: ClassificationAssessmentCost;
}>;

export type ClassificationAssessmentTransport = {
  read: (input: {
    identity: ClassificationAssociationIdentity;
    locale: string;
    expectedReader: string | null;
  }) => Promise<ClassificationAssessmentRead>;
  write: (command: ClassificationCommand) => Promise<ClassificationCommandOutcome>;
};

export const defaultTransport: ClassificationAssessmentTransport = {
  read: (data) => readSubjectClassificationAssessment({ data }),
  write: (command) =>
    import('./subject-classification-assessment-actions').then(({ changeSubjectClassificationAssessment }) =>
      changeSubjectClassificationAssessment({ data: command }),
    ),
};

export function emptyClassificationSnapshot(
  session: ClassificationAssessmentSession,
  identity: ClassificationAssociationIdentity | null = null,
  reader: string | null = null,
): ClassificationAssessmentSnapshot {
  return {
    visit: identity ? assessmentVisitKey(identity, reader) : `idle:${reader ?? ''}`,
    identity,
    reader,
    session,
    own:
      session === 'signed-out'
        ? { kind: 'signed-out' }
        : session === 'unavailable' || (session === 'signed-in' && !reader)
          ? { kind: 'unavailable' }
          : { kind: 'preparing' },
    aggregate: { kind: 'preparing' },
    command: null,
    cost: emptyAssessmentCost(),
  };
}

export function concealClassificationSnapshot(
  snapshot: ClassificationAssessmentSnapshot,
): ClassificationAssessmentSnapshot {
  return {
    ...emptyClassificationSnapshot(snapshot.session, snapshot.identity, snapshot.reader),
    own: { kind: 'concealed' },
    aggregate: { kind: 'concealed' },
    command: null,
  };
}

export function applyClassificationRead(
  snapshot: ClassificationAssessmentSnapshot,
  read: ClassificationAssessmentRead,
): ClassificationAssessmentSnapshot {
  if (!snapshot.identity || !assessmentReadMatches(read, snapshot.identity, snapshot.reader))
    return concealClassificationSnapshot(snapshot);
  if (read.own.kind === 'concealed' || read.aggregate.kind === 'concealed')
    return concealClassificationSnapshot(snapshot);
  if (snapshot.command?.kind === 'uncertain') return snapshot;
  return {
    visit: snapshot.visit,
    identity: snapshot.identity,
    reader: read.reader,
    session: snapshot.session,
    own: read.own,
    aggregate: read.aggregate,
    command: null,
    cost: addAssessmentCost(snapshot.cost, read.cost),
  };
}

export function applyClassificationCommand(
  snapshot: ClassificationAssessmentSnapshot,
  outcome: ClassificationCommandOutcome,
): ClassificationAssessmentSnapshot {
  if (
    !snapshot.identity ||
    classificationAssociationKey(snapshot.identity) !== classificationAssociationKey(outcome.command.identity)
  )
    return concealClassificationSnapshot(snapshot);
  if (snapshot.reader !== outcome.command.expectedReader) return concealClassificationSnapshot(snapshot);
  // A receipt describes a request. Only a separate read can establish the current ballot.
  if (outcome.kind === 'uncertain') return { ...snapshot, command: outcome };
  if (outcome.kind === 'pending' || outcome.kind === 'accepted')
    return { ...snapshot, command: outcome, own: { kind: 'preparing' } };
  if (outcome.kind === 'conflict') return { ...snapshot, command: outcome, own: { kind: 'conflict' } };
  if (outcome.kind === 'denied')
    return { ...snapshot, command: outcome, own: { kind: 'denied' }, aggregate: { kind: 'denied' } };
  if (outcome.kind === 'concealed') return concealClassificationSnapshot(snapshot);
  return { ...snapshot, command: outcome, own: { kind: 'unavailable' } };
}

export function retryableClassificationCommand(
  snapshot: ClassificationAssessmentSnapshot,
): ClassificationCommand | null {
  if (snapshot.command?.kind !== 'uncertain') return null;
  return replayClassificationCommand(snapshot.command.command);
}

export function canEditClassification(snapshot: ClassificationAssessmentSnapshot): boolean {
  if (snapshot.session !== 'signed-in' || !snapshot.identity) return false;
  if (snapshot.own.kind !== 'absent' && snapshot.own.kind !== 'acknowledged' && snapshot.own.kind !== 'pending')
    return false;
  return newClassificationEditAllowed(snapshot.command);
}

export async function dispatchClassificationCommand(
  snapshot: ClassificationAssessmentSnapshot,
  command: ClassificationCommand,
  transport: ClassificationAssessmentTransport = defaultTransport,
): Promise<ClassificationAssessmentSnapshot> {
  if (!canEditClassification(snapshot) && snapshot.command?.kind !== 'uncertain') return snapshot;
  const sent = snapshot.command?.kind === 'uncertain' ? replayClassificationCommand(snapshot.command.command) : command;
  try {
    return applyClassificationCommand(snapshot, await transport.write(sent));
  } catch {
    return applyClassificationCommand(snapshot, { kind: 'uncertain', command: sent });
  }
}

export function measureClassificationVisit(input: {
  association: ClassificationAssociationIdentity | null;
  own: ClassificationOwnOutcome;
  aggregate: ClassificationAggregateOutcome;
  sourceRows: number;
  nativeCalls: number;
}): ClassificationAssessmentCost {
  const values =
    (input.association ? 1 : 0) +
    (input.own.kind === 'acknowledged' || input.own.kind === 'absent' || input.own.kind === 'pending' ? 1 : 0) +
    (input.aggregate.kind === 'ready' ? 1 : 0) +
    Math.min(2, Math.max(0, input.sourceRows));
  return {
    nativeCalls: input.nativeCalls,
    valuesProcessed: values,
    bytesRetained:
      JSON.stringify(input.association ?? null).length +
      JSON.stringify(input.own).length +
      JSON.stringify(input.aggregate).length +
      Math.min(2, Math.max(0, input.sourceRows)) * 256,
  };
}
