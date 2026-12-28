import type { DocumentSnapshot } from '@rezics/document';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { changeDeviceMemo, type DeviceFailure, type DeviceHead } from './memo-device-store';

type Saved = { head: DeviceHead; body: DocumentSnapshot };

/** One writer per open editor. The next snapshot always follows the last acknowledged version. */
export function useDeviceDraft(
  initial: Saved | undefined,
  draft: DocumentSnapshot,
  ready: boolean,
  current: () => boolean,
) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ body: DocumentSnapshot; reason: DeviceFailure }>();
  const working = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const live = () => mounted.current && current();
  const failure = problem && (problem.body === draft || problem.reason === 'changed') ? problem.reason : undefined;
  const stored = !!saved && saved.body === draft;

  async function save(separate = false) {
    if (!ready || working.current || !live()) return;
    working.current = true;
    setBusy(true);
    const result = await changeDeviceMemo({ previous: separate ? undefined : saved?.head, save: draft }, live);
    working.current = false;
    if (!live()) return;
    if (result.state === 'saved') {
      setSaved({ head: result.head, body: draft });
      setProblem(undefined);
    } else if (result.state !== 'removed') setProblem({ body: draft, reason: result.state });
    setBusy(false);
  }

  useEffect(() => {
    if (saved && !stored && ready && !failure && !busy) void save();
  }, [draft, saved, stored, ready, failure, busy]);

  async function remove(done: () => void) {
    if (!saved || working.current || !live()) return;
    working.current = true;
    setBusy(true);
    const result = await changeDeviceMemo({ remove: saved.head }, live);
    working.current = false;
    if (!live()) return;
    if (result.state === 'removed') {
      done();
      return;
    }
    if (result.state !== 'saved') setProblem({ body: draft, reason: result.state });
    setBusy(false);
  }

  return { saved, stored, busy, failure, save, remove };
}
