import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useFavoritesReader } from '../favorites/current';
import { SavedItem, savedIdentity, SavedItemVisual } from '../favorites/saved-item';
import { useRecordVisit } from './record-visit';
import { favoriteHref } from '../favorites/destination';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoveryCollectionHref } from '../search/discovery-public-links';
import { useSession } from '../session/query';
import { followReferences } from './follow-references';
import { readFollowVisibility } from './follow-visibility-server';
import { LibrarySignInLink } from './page-status';
import { recordHref, recordKindLabel } from './record-links';
import { RecordVisibility, useRecordReturn } from './record-visibility';
import { audienceLabel, type RecordAudience } from './record-audience';
import { changeSavedAudience, readSavedRecords, type SavedTarget, type SavedDestination } from './saved-record-actions';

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

function destinationLabel(destination: SavedDestination, unavailable: string, duplicate: boolean) {
  if (!destination) return m.favorites_destination_unavailable() + ' · ' + unavailable;
  if (destination.kind === 'favorites') return m.favorites_heading();
  const { id, title } = destination;
  return m.favorites_destination_collection({ title: !title ? id : duplicate ? title + ' · ' + id : title });
}

export function SavedRecords({ kind, accountId, audience }: Selection) {
  const reader = useFavoritesReader();
  const session = useSession();
  const publicView = accountId !== undefined;
  const canEdit = useOperationAdmission(
    kind === 'following' ? 'follow.audience' : 'content_favorite.update',
    undefined,
    true,
  );
  const canVerify = useOperationAdmission('follow.get', undefined, true);
  const { pages, setPages, remember, returnTo } = useRecordVisit();
  const flight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<
    { audience: RecordAudience; label?: string | undefined; observed: number } | 'failed' | null
  >(null);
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
  async function change(id: string, next: RecordAudience, transactionId?: string, label?: string) {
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
      const listed = latest.data.entries.find((entry) => entry.id === id);
      // Leaving the filter alone cannot confirm a change, especially after a lost response.
      const actual =
        !listed && kind === 'following' && canVerify === 'available'
          ? await readFollowVisibility({ data: { subject: reader.subject, targetId: id } }).catch(() => null)
          : listed;
      if (!reader.current()) return;
      const confirmed = actual
        ? actual.transactionId === transactionId && actual.audience === next
        : kind === 'favorites' && saved && audience !== 'all';
      // A recheck can withdraw the saved source even when changing the audience succeeded.
      // Never keep a former byline or title through a later disclosure.
      const receipt = kind === 'favorites' && listed && !listed.target ? m.favorites_content_unavailable() : label;
      setOutcome(confirmed ? { audience: next, label: receipt, observed: latest.dataUpdatedAt } : 'failed');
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
  const links = entries.map(({ target }) => (target ? savedLink(target) : null));
  const references =
    !publicView && kind === 'following'
      ? followReferences(
          entries.map(({ id }, index) => ({ id, name: links[index]?.title ?? m.favorites_content_unavailable() })),
        )
      : [];
  const favorites =
    kind === 'favorites'
      ? entries.map(({ target, id, savedAt }) => ({
          id,
          savedAt,
          target: target && 'resourceKind' in target && target.resourceKind === 'realm_category' ? null : target,
        }))
      : [];
  function restore(region: HTMLDivElement | null) {
    focus.restore(region);
    const row = returnTo.current;
    if (!region || !row || busy) return;
    returnTo.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && active.id !== 'main-content') return;
    const index = entries.findIndex((entry) => entry.id === row.id);
    const list = region.querySelectorAll('li');
    const current = list.item(index < 0 ? Math.min(row.index, list.length - 1) : index);
    const link =
      ((row.destination && current?.querySelector<HTMLElement>('[data-saved-destination]')) ||
        current?.querySelector<HTMLElement>('[data-saved-source],button[data-record-id]:enabled')) ??
      region;
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: 'nearest' });
  }
  const savedDates = entries.map(({ destination, savedAt }) =>
    destination === null && savedAt
      ? new Date(savedAt).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })
      : null,
  );
  return (
    <div ref={restore} tabIndex={-1} className="min-w-0 space-y-3" aria-busy={busy}>
      {!publicView && kind === 'favorites' && entries.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.favorites_link_visibility()}</p>
      )}
      {outcome === 'failed' ? (
        <p role="alert">{m.favorites_action_failed()}</p>
      ) : (
        outcome &&
        (kind !== 'favorites' || outcome.observed === query.dataUpdatedAt) && (
          <p role="status" tabIndex={-1} className="wrap-anywhere">
            {m.settings_saved()} · {audienceLabel(outcome.audience)}
            {outcome.label && (
              <>
                {' '}
                · <bdi>{outcome.label}</bdi>
              </>
            )}
          </p>
        )
      )}
      {!entries.length && (
        <p role="status" className="text-muted-foreground">
          {kind === 'following' ? m.library_following_page_empty() : m.saved_page_empty()}
        </p>
      )}
      <ul className="divide-y">
        {entries.map(({ id, audience: value, transactionId, destination }, index) => {
          const link = links[index];
          const reference = references[index];
          const favorite = favorites[index];
          const identity = favorite && savedIdentity(favorite, favorites);
          const title = identity?.label ?? link?.title ?? m.favorites_content_unavailable();
          const name = reference ? title + ' · ' + reference : title;
          const duplicate =
            destination?.kind === 'collection' &&
            entries.some(
              ({ destination: other }) =>
                other?.kind === 'collection' && other.id !== destination.id && other.title === destination.title,
            );
          const date = savedDates[index];
          const unavailable =
            date && savedDates.indexOf(date) === savedDates.lastIndexOf(date) ? m.favorites_saved() + ' · ' + date : id;
          const location =
            !publicView && kind === 'favorites' && id
              ? destinationLabel(destination ?? null, unavailable ?? id, duplicate)
              : null;
          return (
            <li key={id ?? index} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
              {favorite && identity ? (
                <SavedItem
                  identity={identity}
                  target={favorite.target}
                  onVisit={id && !publicView ? (event) => remember(event, { id, index }) : undefined}
                  detail={
                    location &&
                    (destination?.kind === 'collection' ? (
                      <a
                        data-saved-destination=""
                        href={discoveryCollectionHref(destination.id, getLocale())}
                        className="underline underline-offset-4 hover:text-foreground"
                        onClick={id ? (event) => remember(event, { id, index, destination: true }) : undefined}
                      >
                        <bdi>{location}</bdi>
                      </a>
                    ) : (
                      <bdi>{location}</bdi>
                    ))
                  }
                />
              ) : (
                <div className="min-w-0 flex-1 basis-36 wrap-anywhere">
                  {link ? (
                    <a
                      className="ui-control inline-flex max-w-full items-center font-medium hover:underline"
                      href={link.href}
                      aria-label={reference ? name : undefined}
                      dir="auto"
                    >
                      {title}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">{title}</span>
                  )}
                  {reference && <bdi className="ms-2 font-mono text-sm text-muted-foreground">{reference}</bdi>}
                </div>
              )}
              {!publicView && id && value && (
                <RecordVisibility
                  id={id}
                  title={name}
                  visual={favorite && <SavedItemVisual target={favorite.target} />}
                  detail={location ?? recordKindLabel(kind)}
                  value={value}
                  disabled={
                    busy ||
                    !reader?.csrfToken ||
                    canEdit !== 'available' ||
                    ((!link || (kind === 'favorites' && !destination)) && value === 'private') ||
                    (kind === 'following' && !transactionId)
                  }
                  onSave={(selected) => {
                    if (selected !== value)
                      void change(
                        id,
                        selected,
                        transactionId,
                        kind === 'following' ? name : location ? title + ' · ' + location : undefined,
                      );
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
