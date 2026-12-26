import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { privateReaderSessionSource } from '../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../moderation/private-reader-origin';
import type { StaffRead } from './directory/actions';
import type { StaffDuties, StaffDuty } from './directory/eligibility';

type Read = (signal: AbortSignal) => Promise<StaffRead>;
type Duty = keyof StaffDuties;
export type Admitted = Extract<StaffDuty, { state: 'permitted' }>;

async function readDirectory(signal: AbortSignal) {
  const { readStaffTools } = await import('./directory/actions');
  signal.throwIfAborted();
  return readStaffTools({ signal });
}

function useDirectory(read: Read, landing: boolean) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  const subject = session?.state === 'signed-in' && source.query()?.state.status === 'success' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const [observation, setObservation] = useState<{
    source: typeof source;
    revision: number;
    attempt: number;
    duties: StaffDuties | null;
  }>();
  // A direct visit to a scoped tool needs no Global discovery. Retain navigation
  // while moving between tools from the workspace, and recheck on return.
  const [attempt, setAttempt] = useState(0);
  const [entered, setEntered] = useState<number>();
  const activeVisit = landing || entered === revision;
  const wasLanding = useRef(landing);
  useEffect(() => {
    if (landing) {
      setEntered(revision);
      if (!wasLanding.current && entered === revision) setAttempt((n) => n + 1);
    }
    wasLanding.current = landing;
  }, [landing, revision, entered]);
  const [now, setNow] = useState(Date.now);
  const current = observation?.source === source && observation.revision === revision ? observation : null;
  const duties = current?.duties;
  const refreshing = !!subject && !!current && current.attempt !== attempt;
  useEffect(() => {
    if (!activeVisit || !subject || source.snapshot() !== revision) return;
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && source.snapshot() === revision;
    const publish = (value: StaffDuties | null) => {
      if (!active()) return;
      setObservation({ source, revision, attempt, duties: value });
      setNow(Date.now());
    };
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!active()) return;
        const response = await read(controller.signal);
        publish(response && samePrivateReader({ subject, csrfFingerprint }, response.origin) ? response.duties : null);
      } catch {
        publish(null);
      }
    })();
    return () => controller.abort();
  }, [attempt, csrf, read, revision, source, subject, activeVisit]);

  // Refresh only a live, visible workspace. Short native horizons still expire at the exact deadline.
  useEffect(() => {
    if (!duties) return;
    const earliest = Math.min(
      ...Object.values(duties).flatMap((entry) =>
        entry.state === 'permitted' && entry.validUntil > now ? [entry.validUntil] : [],
      ),
    );
    const check = () => {
      const time = Date.now();
      setNow(time);
      if (activeVisit && !refreshing && !document.hidden && earliest <= time + 4100) setAttempt((n) => n + 1);
    };
    // A suspended tab may have fired its expiry timer while hidden, leaving no live deadlines.
    const resume = () => {
      if (
        !document.hidden &&
        !refreshing &&
        Object.values(duties).some((entry) => entry.state === 'permitted' && entry.validUntil <= Date.now())
      ) {
        setNow(Date.now());
        setAttempt((n) => n + 1);
      } else check();
    };
    const remaining = earliest - Date.now();
    const timer = Number.isFinite(earliest)
      ? setTimeout(
          check,
          Math.max(1, remaining - (activeVisit && !refreshing && !document.hidden && remaining > 5000 ? 4000 : 0)),
        )
      : undefined;
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [duties, now, refreshing, activeVisit]);

  const permitted = (key: Duty): Admitted | undefined => {
    const entry = duties?.[key];
    return entry?.state === 'permitted' && entry.validUntil > now ? entry : undefined;
  };
  const place = permitted('moderation');
  const tasks = place?.destination === 'workbench' ? place : permitted('catalogue');
  const valid = (entry: Admitted) => source.snapshot() === revision && entry.validUntil > Date.now();
  const loading = !!subject && !current;
  const unavailable =
    !loading &&
    (!duties ||
      Object.values(duties).some(
        (entry) => entry.state === 'unavailable' || (entry.state === 'permitted' && entry.validUntil <= now),
      ));
  return {
    subject,
    revision,
    duties,
    permitted,
    tasks,
    valid,
    loading,
    refreshing,
    unavailable,
    retry: subject ? () => setAttempt((n) => n + 1) : null,
  };
}

const Workspace = createContext<ReturnType<typeof useDirectory> | null>(null);

export function StaffWorkspace({
  children,
  read = readDirectory,
  landing = true,
}: {
  children: ReactNode;
  read?: Read;
  landing?: boolean;
}) {
  const directory = useDirectory(read, landing);
  return <Workspace value={directory}>{children}</Workspace>;
}

export function useStaffWorkspace() {
  const workspace = useContext(Workspace);
  if (!workspace) throw new Error('Staff workspace is required');
  return workspace;
}

export function useStaffDuty(key: Duty) {
  return !!useContext(Workspace)?.permitted(key);
}
