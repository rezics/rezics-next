import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useFavoritesReader } from '../favorites/current';
import { favoriteHref } from '../favorites/destination';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { LibrarySignInLink } from './page-status';
import { recordHref, recordKindLabel } from './record-links';
import { RecordVisibility, useRecordReturn } from './record-visibility';
import { audienceLabel, type RecordAudience } from './record-audience';
import { changeSavedAudience, readSavedRecords, type SavedTarget } from './saved-record-actions';

type Selection = { kind: 'following' | 'favorites'; accountId?: string; audience: 'all' | RecordAudience };

function savedLink(target: SavedTarget) {
  const locale = getLocale();
  if ('resourceKind' in target && target.resourceKind === 'realm_category') {
    return {
      href: `/${locale}/realms/${encodeURIComponent(target.realmId)}?node=${target.category}#realm-${target.category}-heading`,
      title: m.rwcatfollow_name({
        realm: target.title || m.rwcatfollow_category(),
        category:
          target.category === 'characters'
            ? m.subject_characters()
            : target.category === 'works'
              ? m.subject_works()
              : m.rwcatfollow_concepts(),
      }),
    };
  }
  const title = target.title || ('threadId' in target ? m.threads_untitled() : m.subject_value_unlabelled());
  return {
    href: favoriteHref(locale, target),
    title: 'postId' in target && target.postId ? m.favorites_post_in({ title }) : title,
  };
}

export function SavedRecords({ kind, accountId, audience }: Selection) {
  const reader = useFavoritesReader();
  const session = useSession();
  const publicView = accountId !== undefined;
  const canEdit = useOperationAdmission(
    kind === 'following' ? 'follow.put' : 'content_favorite.update',
    undefined,
    true,
  );
  const [pages, setPages] = useState<string[]>([]);
  const flight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<RecordAudience | 'failed' | null>(null);
  const cursor = pages.at(-1);
  const query = useQuery({
    queryKey: ['saved-records', getLocale(), reader?.id, kind, accountId, audience, cursor],
    enabled: !!reader || (publicView && session.state === 'signed-out'),
    queryFn: ({ signal }) =>
      readSavedRecords({
        signal,
        data: { subject: reader?.subject ?? null, kind, audience, accountId, cursor },
      }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const busy = saving || query.isFetching;

  const focus = useRecordReturn(busy);
  async function change(id: string, next: RecordAudience, transactionId?: string) {
    if (publicView || flight.current || !reader?.csrfToken || !reader.current() || busy || canEdit !== 'available')
      return;
    focus.remember(id);
    flight.current = true;
    setSaving(true);
    setOutcome(null);
    try {
      const saved = await changeSavedAudience({
        headers: { 'x-csrf-token': reader.csrfToken },
        data: {
          id,
          kind,
          transactionId,
          audience: next,
          idempotencyKey: crypto.randomUUID(),
          expectedReader: reader.subject,
          expectedCredential: reader.csrfToken,
        },
      }).catch(() => false);
      if (!reader.current()) return;
      // A lost acknowledgement may still have changed this record or moved it out of the filter.
      const latest = await query.refetch();
      if (!reader.current() || !latest.isSuccess) return;
      const actual = latest.data.entries.find((entry) => entry.id === id);
      const confirmed = actual
        ? actual.transactionId === transactionId && actual.audience === next
        : saved && audience !== 'all';
      setOutcome(confirmed ? next : 'failed');
    } finally {
      flight.current = false;
      setSaving(false);
    }
  }

  if (!publicView && session.state === 'signed-out')
    return <LibrarySignInLink pathname={recordHref(getLocale(), { kind, audience })} />;
  if (session.state === 'unavailable' || query.isError)
    return (
      <div ref={focus.restore} tabIndex={-1} role="alert" className="flex flex-wrap items-center gap-2">
        {m.error_message()}
        <Button
          variant="outline"
          className="ui-control"
          disabled={busy}
          onClick={() => (cursor ? setPages([]) : void query.refetch())}
        >
          {cursor ? m.footprint_first() : m.status_retry()}
        </Button>
      </div>
    );
  if (!query.data || query.isFetching || (!publicView && !reader?.current()))
    return <p role="status">{m.candidate_loading()}</p>;
  const { entries, next } = query.data;
  return (
    <div ref={focus.restore} tabIndex={-1} className="min-w-0 space-y-3" aria-busy={busy}>
      {outcome === 'failed' ? (
        <p role="alert">{m.favorites_action_failed()}</p>
      ) : (
        outcome && (
          <p role="status" tabIndex={-1}>
            {m.settings_saved()} · {audienceLabel(outcome)}
          </p>
        )
      )}
      {!entries.length && (
        <p role="status" className="text-muted-foreground">
          {kind === 'following' ? m.library_following_page_empty() : m.saved_page_empty()}
        </p>
      )}
      <ul className="divide-y">
        {entries.map(({ target, id, audience: value, transactionId }, index) => {
          const link = target ? savedLink(target) : null;
          return (
            <li key={id ?? index} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
              {link ? (
                <a
                  className="ui-control flex min-w-0 flex-1 basis-36 items-center font-medium wrap-anywhere hover:underline"
                  href={link.href}
                  dir="auto"
                >
                  {link.title}
                </a>
              ) : (
                <span className="text-muted-foreground">{m.favorites_content_unavailable()}</span>
              )}
              {!publicView && id && value && (
                <RecordVisibility
                  id={id}
                  title={link?.title ?? m.favorites_content_unavailable()}
                  detail={recordKindLabel(kind)}
                  value={value}
                  disabled={
                    busy ||
                    !reader?.csrfToken ||
                    canEdit !== 'available' ||
                    (!link && value === 'private') ||
                    (kind === 'following' && !transactionId)
                  }
                  onSave={(selected) => {
                    if (selected !== value) void change(id, selected, transactionId);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      {(cursor || next) && (
        <div className="flex flex-wrap justify-between gap-2">
          {cursor && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOutcome(null);
                setPages([]);
              }}
            >
              {m.library_entries_first_page()}
            </Button>
          )}
          {pages.length > 1 && (
            <Button
              className="ui-control"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOutcome(null);
                setPages(pages.slice(0, -1));
              }}
            >
              {m.favorites_previous()}
            </Button>
          )}
          {next && (
            <Button
              className="ui-control ms-auto"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOutcome(null);
                setPages([...pages.slice(-7), next]);
              }}
            >
              {m.favorites_next()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
