import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { localizeHref } from '../../paraglide/runtime.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';

export function ActivityLinks({
  owner,
  from,
  admitted,
}: {
  owner: string;
  from: 'settings' | 'check-in';
  admitted: readonly string[];
}) {
  const router = useRouter({ warn: false });
  const nav = useRef<HTMLDivElement>(null);
  const scope = from === 'check-in' ? 'daily-activity' : 'account-activity';
  const achievements = admitted.includes('achievements');
  const progress = from === 'check-in' && admitted.includes('contribution_progress');
  useLayoutEffect(() => {
    if (router && nav.current) restoreHistoryReturnFocus(router, scope, nav.current, owner);
  }, [router, owner, scope, progress, achievements]);
  if (from === 'check-in' && !achievements && !progress) return null;
  const link = (path: string, label: string) => (
    <a
      className="ui-control inline-flex items-center text-sm font-medium underline underline-offset-4"
      data-history-return-key={path}
      href={localizeHref(path)}
      onClick={(event) => {
        if (!router || !rememberHistoryReturnFocus(router, scope, event, owner)) return;
        event.preventDefault();
        void router.navigate({ href: event.currentTarget.getAttribute('href')! });
      }}
    >
      {label}
    </a>
  );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1" ref={nav}>
      {from === 'settings' && link('/check-in', m.checkin_title())}
      {progress && link('/settings#contribution-progress', m.contribution_track_title())}
      {achievements && link('/achievements', m.rwproofreturn_all())}
    </div>
  );
}
