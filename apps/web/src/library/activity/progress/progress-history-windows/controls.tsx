import { useRouter } from '@tanstack/react-router';
import { createContext, useContext, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { useOperation } from '../../../../kernel/exposure';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../../../search/visited-page-navigation';
import type { ProgressDetailAddress } from '../progress-detail-server';
import type { ProgressDetailOrigin } from '../progress-session';
import {
  historyCoordinates,
  historySearch,
  type HistoryPaths,
  type HistorySection,
  type HistoryTarget,
} from './coordinates';

type HistoryNavigation = {
  blockedTraversal: () => void;
  paths: HistoryPaths;
  refresh: (changes: string | undefined, units: string | undefined) => void;
  stage: (target: HistoryTarget, address: ProgressDetailAddress, keyboard: boolean) => () => void;
};
export const HistoryNavigationContext = createContext<HistoryNavigation | undefined>(undefined);

/** Read-only navigation captures this render's current authority without joining editor custody. */
export function ProgressHistoryControls({
  section,
  cursor,
  next,
  id,
  originating,
  search,
}: {
  section: HistorySection;
  cursor: string | undefined;
  next: string | null;
  id: string;
  originating: ProgressDetailOrigin | undefined;
  search: { changes?: string; units?: string; logs?: string };
}) {
  const navigation = useContext(HistoryNavigationContext);
  const router = useRouter();
  const operation =
    section === 'changes'
      ? 'progress_session.changes'
      : section === 'units'
        ? 'progress_session.units'
        : 'published_log.list';
  const admitted = useOperation(operation);
  const locale = getLocale();
  const guard = originating?.capture?.(operation);
  const token = {};
  const rendered = useRef(token);
  rendered.current = token;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () =>
    mounted.current &&
    rendered.current === token &&
    admitted &&
    getLocale() === locale &&
    (guard ? guard.isCurrent() : !originating || originating.isCurrent());
  const protect = (event: MouseEvent) => {
    if (!current()) event.preventDefault();
  };
  const destination = (at: string | undefined) => {
    const accepted = navigation ? historyCoordinates(navigation.paths) : { ...search };
    delete accepted[section];
    if (at !== undefined) accepted[section] = at;
    return accepted;
  };
  const location = (at: string | undefined) => {
    const accepted = destination(at);
    return {
      to: '/library/progress/$id' as const,
      params: { id },
      search: navigation ? historySearch(router.state.location.search, accepted) : accepted,
      hash: true as const,
    };
  };
  return (
    <>
      {section !== 'logs' && originating?.address[section] && !cursor ? (
        <p role="status">{m.library_progress_history_restarted()}</p>
      ) : null}
      {admitted && (cursor || next) ? (
        <div onClickCapture={protect} onAuxClickCapture={protect} onContextMenuCapture={protect}>
          <VisitedPageNavigation
            section={
              section === 'changes'
                ? m.library_progress_changes()
                : section === 'units'
                  ? m.library_progress_units()
                  : m.library_logs_heading()
            }
            current={cursor}
            trail={navigation?.paths[section].trail}
            offered={next}
            href={(at) => router.buildLocation(location(at)).publicHref}
            onMove={({ keyboard }, at, movement) => {
              if (!current()) return;
              const cancel = navigation?.stage({ section, movement, cursor: at }, { id, ...destination(at) }, keyboard);
              void router.navigate({ ...location(at), state: (previous) => previous }).then(cancel);
            }}
          />
        </div>
      ) : null}
    </>
  );
}
