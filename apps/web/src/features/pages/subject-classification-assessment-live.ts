import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { ConceptMeaningReader } from '../catalogue/source-concept-explorer';
import { useEffect, useRef, useState } from 'react';
import {
  applyClassificationRead,
  defaultTransport,
  dispatchClassificationCommand,
  emptyClassificationSnapshot,
  retryableClassificationCommand,
  type ClassificationAssessmentSession,
  type ClassificationAssessmentTransport,
} from './subject-classification-assessment-controller';
import type { ClassificationAssociationIdentity } from './subject-classification-assessment';
import { commandMatchesVisit, type ClassificationCommand } from './subject-classification-assessment-commands';

export type ClassificationReader = {
  reader: string | null;
  session: ClassificationAssessmentSession;
  csrfToken: string | null;
  transport?: ClassificationAssessmentTransport;
  inventory?: boolean;
  meaning?: ConceptMeaningReader;
};

/** Mounted only for the selected occurrence, keyed by its exact reading and reader. */
export function useClassificationAssessmentVisit(
  identity: ClassificationAssociationIdentity,
  locale: string,
  { session, reader, csrfToken, transport = defaultTransport }: ClassificationReader,
) {
  const [snapshot, setSnapshot] = useState(() => emptyClassificationSnapshot(session, identity, reader));
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<ClassificationCommand['operands']>();
  const generation = useRef(0);
  const sending = useRef(false);

  async function refresh() {
    if (session !== 'signed-out' && (session !== 'signed-in' || !reader)) return;
    const visit = ++generation.current;
    const initial = emptyClassificationSnapshot(session, identity, reader);
    setSnapshot(initial);
    try {
      const read = await transport.read({ identity, locale, expectedReader: reader });
      if (generation.current === visit) setSnapshot(applyClassificationRead(initial, read));
    } catch {
      if (generation.current === visit)
        setSnapshot({ ...initial, own: { kind: 'unavailable' }, aggregate: { kind: 'unavailable' } });
    }
  }

  useEffect(() => {
    void refresh();
    return () => {
      generation.current++;
    };
  }, []);

  useVisibleRead(snapshot.command, snapshot.command?.kind === 'conflict' ? 0 : null, () => void refresh());

  async function send(command: ClassificationCommand) {
    if (sending.current || !commandMatchesVisit(command, { identity, reader, csrfToken })) return;
    sending.current = true;
    setBusy(true);
    setConflict(undefined);
    const visit = ++generation.current;
    const next = await dispatchClassificationCommand(snapshot, command, transport);
    if (generation.current !== visit) return;
    sending.current = false;
    setBusy(false);
    if (next.command?.kind === 'accepted' || next.command?.kind === 'pending') await refresh();
    else {
      if (next.command?.kind === 'conflict') setConflict(next.command.command.operands);
      setSnapshot(next);
    }
  }

  function retry() {
    const command = retryableClassificationCommand(snapshot);
    if (command) void send(command);
    else if (!sending.current) void refresh();
  }

  return { snapshot, busy, conflict, onCommand: send, onRetry: retry };
}
