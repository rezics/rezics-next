import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { verificationPageTimeout, withVerificationDeadline } from '../../account-verification/deadline';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { getLocale } from '../../paraglide/runtime.js';

async function readEligibility(signal: AbortSignal) {
  const { readDirectoryReviewer } = await import('../../account-verification/actions');
  signal.throwIfAborted();
  return readDirectoryReviewer({ signal });
}

/** The optional staff entry has its own reader lifetime. A directory page turn does not restart it. */
export function useDirectoryReviewer(viewerId: string | null, read = readEligibility) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  const subject = session?.state === 'signed-in' && source.query()?.state.status === 'success' ? session.subject : null;
  const csrf = session?.csrfToken ?? null;
  const [attempt, setAttempt] = useState(0);
  const locale = getLocale();
  const binding = useMemo(
    () => ({ source, revision, viewerId, locale, attempt, read }),
    [source, revision, viewerId, locale, attempt, read],
  );
  const [entry, setEntry] = useState<{ binding: typeof binding; current: () => boolean } | null>(null);
  useEffect(() => {
    if (!viewerId || viewerId !== subject || source.snapshot() !== revision) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!current()) return;
        const result = await withVerificationDeadline(read, controller.signal, verificationPageTimeout);
        if (!current() || !result || !samePrivateReader({ subject: viewerId, csrfFingerprint }, result.origin)) return;
        const remaining = result.validUntil - Date.now();
        if (remaining <= 0) return;
        setEntry({ binding, current: () => current() && Date.now() < result.validUntil });
        expiry = setTimeout(() => setEntry(null), remaining);
      } catch {
        // A failed eligibility read leaves personal navigation and both feeds intact.
      }
    })();
    return () => {
      controller.abort();
      clearTimeout(expiry);
    };
  }, [binding, csrf, read, revision, source, subject, viewerId]);
  return {
    current: entry?.binding === binding && entry.current() ? entry.current : undefined,
    refresh: () => setAttempt((value) => value + 1),
  };
}
