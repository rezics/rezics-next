import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  candidateSession,
  captureCandidateSession,
  useCatalogueLifetime,
  type CandidateSessionLease,
} from '../../subject/candidate-lifetime';
import { sessionQuery, useSession } from '../../session/query';
import { browserObservation } from '../../session';
import { normalizeSessionObservation } from '../../session/browser-state';
import { loadSubjectChange, loadSubjectChanges } from './subject-changes-actions';
import { SubjectChanges, SubjectChangesPage } from './subject-changes-page';
import type { RelationHistorySelection } from '../pages/relation-history-selection';
import { subjectRevisionNumber, takeSubjectChangesReturn, type SubjectChangesReturn } from './subject-changes-navigation';
import { Link } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';

// useSession deliberately reports unknown for query errors. History also observes the
// installed query's transport state so those errors offer the same explicit recovery.
function useHistorySessionRead() {
  const client = useQueryClient();
  const observation = browserObservation(client);
  const subscribe = observation.subscribeCache;
  const snapshot = useCallback(() => client.getQueryState(sessionQuery.queryKey), [client]);
  const read = useSyncExternalStore(subscribe, snapshot, () => undefined);
  const browser = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  return { browser, client, read };
}

/** One admitted visit owns both its observed reader and its submitted CSRF header. */
export const SubjectChangesSession = candidateSession(function SubjectChangesSession({
  id,
  locale,
  currentHref,
  revision,
  relationSelection,
}: {
  id: string;
  locale: string;
  currentHref: string;
  revision?: number;
  relationSelection?: RelationHistorySelection;
}) {
  const observed = useSession();
  const { browser, client, read } = useHistorySessionRead();
  const work = useCatalogueLifetime(JSON.stringify(['subject-history', id, locale, revision]));
  const embedded = relationSelection !== undefined;
  const exact = !embedded && revision !== undefined ? { id, revision } : undefined;
  const presentation = relationSelection ? { relationSelection } : exact ? { exact } : {};
  const allowReturn = !embedded && revision === undefined;
  const lease = useMemo(
    () =>
      !embedded && observed.state === 'signed-in' && observed.subject
        ? captureCandidateSession(client, observed.subject)
        : undefined,
    [client, embedded, observed.state, observed.subject, observed.csrfToken],
  );
  const [restored, setRestored] = useState<{
    lease?: CandidateSessionLease;
    checked: boolean;
    visit?: SubjectChangesReturn;
  }>({ checked: false });
  useEffect(() => {
    const visit = lease ? takeSubjectChangesReturn(id, lease.reader, locale) : undefined;
    if (!allowReturn) return;
    // Replaying the mount effect must not consume a second return or drop the first one.
    setRestored((previous) => {
      if (
        !visit &&
        lease &&
        previous.lease === lease &&
        previous.visit?.subject === id &&
        previous.visit.locale === locale
      )
        return previous;
      return { ...(lease ? { lease } : {}), checked: true, ...(visit ? { visit } : {}) };
    });
  }, [allowReturn, id, lease, locale]);
  const transport = useMemo(() => {
    const headers = observed.csrfToken ? { 'X-CSRF-Token': observed.csrfToken } : {};
    const address = () => {
      const query = client.getQueryState(sessionQuery.queryKey);
      const current = query?.status === 'success' ? normalizeSessionObservation(query.data) : null;
      if (
        !work.active() ||
        !current ||
        current.state !== observed.state ||
        current.subject !== observed.subject ||
        current.csrfToken !== observed.csrfToken
      )
        throw new Error('Retired subject history');
      return { id, locale, expectedReader: work.reader || null };
    };
    return {
      list: (cursor?: string, session?: string) =>
        loadSubjectChanges({ data: { ...address(), cursor, session }, headers }),
      detail: (revision: number, session?: string) =>
        loadSubjectChange({ data: { ...address(), revision, session }, headers }),
    };
  }, [client, id, locale, work, observed.state, observed.subject, observed.csrfToken]);
  const unavailable = observed.state === 'unavailable' || read?.status === 'error';
  const browserReady =
    !embedded ||
    (observed.state === 'signed-out' && browser.state === 'signed-out') ||
    (observed.state === 'signed-in' &&
      browser.state === 'signed-in' &&
      browser.observation.subject === observed.subject);
  if (observed.state === 'unknown' || unavailable || !browserReady)
    return (
      <SubjectChangesPage
        state={
          read?.fetchStatus === 'fetching' || !unavailable ? { loading: 'list' } : { failure: { kind: 'unavailable' } }
        }
        locale={locale}
        currentHref={currentHref}
        {...presentation}
        onRetry={() => {
          if (!work.active() || client.getQueryState(sessionQuery.queryKey)?.fetchStatus === 'fetching') return;
          // fetchQuery replaces the installed observation; candidateSession then grants
          // a new lifetime only to its actual normalized reader and CSRF token.
          void client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
        }}
      />
    );
  if (allowReturn && lease && (!restored.checked || restored.lease !== lease))
    return <SubjectChangesPage state={{ loading: 'list' }} locale={locale} currentHref={currentHref} />;
  return (
    <SubjectChanges
      locale={locale}
      transport={transport}
      guest={observed.state === 'signed-out'}
      currentHref={currentHref}
      {...presentation}
      {...(lease ? { lease } : {})}
      {...(allowReturn && restored.lease === lease && restored.visit ? { initialReturn: restored.visit } : {})}
    />
  );
});

export function SubjectChangesVisit({
  id,
  locale,
  via,
  revision: requested,
}: {
  id: string;
  locale: string;
  via: string | undefined;
  revision: string | undefined;
}) {
  const revision = subjectRevisionNumber(requested);
  const currentHref = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-3">
      {via && (
        <Link
          className="inline-flex ui-control items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to={via as never}
          state={(previous) => ({ ...previous, historyOrigin: id })}
        >
          {m.relation_public_return()}
        </Link>
      )}
      {requested !== undefined && revision === undefined ? (
        <>
          <SubjectChangesPage state={{ failure: { kind: 'invalid' } }} locale={locale} currentHref={currentHref} />
          <a
            className="inline-flex ui-control items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            href="./changes"
          >
            {m.changes_return_to_changes()}
          </a>
        </>
      ) : (
        <SubjectChangesSession
          key={JSON.stringify([id, locale, via, revision])}
          id={id}
          locale={locale}
          currentHref={currentHref}
          {...(revision !== undefined ? { revision } : {})}
        />
      )}
    </div>
  );
}
