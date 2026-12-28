import { Link } from '@tanstack/react-router';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { diaryRouteSearch, type DiaryAddress } from './address';

export function UndatedLink({
  count,
  returnTo,
  current,
}: {
  count: string;
  returnTo: string;
  current?: () => boolean;
}) {
  if (count === '0') return null;
  return (
    <Link
      to="/library/history"
      search={diaryRouteSearch({ review: 'undated', returnTo })}
      preload={false}
      className="ui-touch-target inline-flex max-w-full items-center text-sm font-medium text-primary underline underline-offset-4"
      onClick={(event) => {
        if (current && !current()) event.preventDefault();
      }}
    >
      {m.library_diary_undated_review({ count })}
    </Link>
  );
}

/** Only label a report return for the exact localized addresses the two callers supply. */
export function reviewReport(address: DiaryAddress) {
  if (!address.review || !address.returnTo) return;
  const match = /^\/([^/]+)\/library\/(insights|goals)\?year=([1-9]\d{0,3})$/.exec(address.returnTo);
  if (!match || match[1] !== getLocale()) return;
  const title = match[2] === 'insights' ? m.library_insights_title() : m.library_yearly_goal_title();
  return { href: address.returnTo, label: m.library_diary_undated_return({ title, year: match[3]! }) };
}
