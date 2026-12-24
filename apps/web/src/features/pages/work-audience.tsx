import { QueryClientContext, useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useContext, useEffect, useRef } from 'react';
import { UsersRound } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { useWorkspaceAdmission } from '../../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { accountLookupHref } from '../../subject/subject-href';
import { readWorkAudience } from './work-audience-action';

const operations = ['follow.list', 'account.collections'] as const;

// Both the relationship and the viewer who owns it are private, even when the status is public.
type Props = { subjectId: string; locale: string };
export function WorkAudienceStatus(props: Props) {
  return useContext(QueryClientContext) ? <FollowedStatuses {...props} /> : null;
}

function FollowedStatuses({ subjectId, locale }: Props) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const { store, value } = useWorkspaceAdmission(operations);
  const viewer = value.subject;
  const admitted = !!viewer && value.allowed.every(Boolean);
  const query = useQuery({
    queryKey: ['work-audience', viewer, subjectId, locale, value.observation?.id, ...value.dispatch],
    enabled: admitted,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const headers = store.headers(viewer);
      if (!viewer || !headers || store.read() !== value) return [];
      const records = await readWorkAudience({ data: { subjectId, viewer, locale }, headers, signal });
      signal.throwIfAborted();
      return store.read() === value ? records : [];
    },
  });
  useEffect(() => {
    const group = root.current;
    if (!router || !viewer || !group || store.read() !== value) return;
    if (restoreHistoryReturnFocus(router, 'work-audience', group, viewer) && group.contains(document.activeElement))
      group.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [router, viewer, store, value, query.data, query.fetchStatus]);
  if (!admitted || !query.isSuccess || query.fetchStatus !== 'idle') return null;
  const rows = query.data.flatMap((record) => {
    const href = accountLookupHref(locale, record.handle);
    return href && record.accountId !== viewer ? [{ ...record, href }] : [];
  });
  if (!rows.length) return null;
  const heading = m.work_audience_following({}, { locale: locale as never });
  return (
    <div ref={root} data-slot="work-audience-status" lang={locale} className="grid min-w-0 gap-1 text-sm">
      <p tabIndex={-1} data-history-return-heading="" className="flex items-center gap-1.5 text-muted-foreground">
        <UsersRound className="size-4 shrink-0" aria-hidden="true" />
        {heading}
      </p>
      <ul aria-label={heading} className="flex min-w-0 flex-wrap gap-x-6 gap-y-1">
        {rows.map(({ accountId, displayName, handle, label, href }) => (
          <li key={accountId} className={cn('min-w-0 max-w-full', rows.length > 1 && 'w-[calc(50%-0.75rem)] max-w-48')}>
            <a
              href={href}
              className="group grid min-h-11 content-center justify-start rounded-sm wrap-anywhere"
              data-history-return-key={accountId}
              onClick={(event) => {
                if (router && viewer && rememberHistoryReturnFocus(router, 'work-audience', event, viewer)) {
                  event.preventDefault();
                  void router.navigate({ href: `/@${encodeURIComponent(handle)}` });
                }
              }}
            >
              <bdi className="line-clamp-2 font-medium text-destination group-hover:underline">
                {displayName &&
                !rows.some((other) => other.accountId !== accountId && other.displayName === displayName)
                  ? displayName
                  : `@${handle}`}
              </bdi>
              <span className="text-muted-foreground" lang={label.language}>
                {label.value}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
