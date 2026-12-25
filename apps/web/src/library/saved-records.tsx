import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useFavoritesReader } from '../favorites/current';
import { SavedItem, savedIdentity, SavedItemVisual } from '../favorites/saved-item';
import { RecordNavigation, useRecordPages } from './record-pages';
import { favoriteHref } from '../favorites/destination';
import { useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { discoveryCollectionHref } from '../search/discovery-public-links';
import { useSession } from '../session/query';
import { followReferences } from './follow-references';
import { readFollowVisibility } from './follow-visibility-server';
import { LibrarySignInLink } from './page-status';
import { ChangedRecordLink, recordHref, recordKindLabel } from './record-links';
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
  const order = kind === 'favorites' ? m.favorites_order_newest() : m.library_sort_newest();
  const canEdit = useOperationAdmission(
    kind === 'following' ? 'follow.audience' : 'content_favorite.update',
    undefined,
    true,
  );
  const canVerify = useOperationAdmission('follow.get', undefined, true);
  const flight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<{ id: string; audience: RecordAudience; observed: number } | 'failed' | null>(
    null,
  );
  const position = useRecordPages(() => setOutcome(null));
  const { cursor } = position;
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
      if (audience !== 'all' && !listed) position.discardLaterPages();
      setOutcome(confirmed ? { id, audience: next, observed: latest.dataUpdatedAt } : 'failed');
    } finally {
      flight.current = false;
      setSaving(false);
    }
  }

  if (!publicView && session.state === 'signed-out')
    return <LibrarySignInLink pathname={recordHref(getLocale(), { kind, audience })} />;
  if (session.state === 'unavailable' || query.isError)
    return (
      <div ref={focus.restore} tabIndex={-1} className="space-y-3">
        <RecordNavigation position={position} order={order} disabled={busy} retry={() => void query.refetch()} />
      </div>
    );
  if (!query.data || query.isFetching || (!publicView && !reader?.current()))
    return <p role="status">{m.candidate_loading()}</p>;
  const { entries, next } = query.data;
  const links = entries.map(({ target }) => (target ? savedLink(target) : null));
  const references =
    !publicView && kind === 'following'
      ? followReferences(
          entries.map(({ id }, index) => ({
            id,
            name: links[index]?.title ?? m.favorites_content_unavailable(),
            unavailable: !links[index],
          })),
        )
      : [];
  const items = entries.map(({ target, id, savedAt }) => ({
    id,
    savedAt,
    target: target && 'resourceKind' in target && target.resourceKind === 'realm_category' ? null : target,
  }));
  const savedDates = entries.map(({ savedAt }) =>
    savedAt ? new Date(savedAt).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : null,
  );
  // The fresh disclosure owns the receipt. A former title or byline can have been withdrawn.
  const result = outcome && outcome !== 'failed' && outcome.observed === query.dataUpdatedAt ? outcome : null;
  return (
    <div
      ref={(region) => {
        focus.restore(region);
        position.restore(region);
      }}
      tabIndex={-1}
      className="min-w-0 scroll-mt-20 space-y-3"
      aria-busy={busy}
    >
      <RecordNavigation position={position} order={order} disabled={busy} next={next} />
      {!publicView && kind === 'favorites' && entries.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.favorites_link_visibility()}</p>
      )}
      {outcome === 'failed' && (
        <p role="alert" tabIndex={-1}>
          {m.favorites_action_failed()}
        </p>
      )}
      {result && !entries.some((entry) => entry.id === result.id) && (
        <p role="status" tabIndex={-1} className="text-sm">
          {m.settings_saved()} · <ChangedRecordLink selection={{ kind, audience }} audience={result.audience} />
        </p>
      )}
      {!entries.length && (
        <p role="status" className="text-muted-foreground">
          {kind === 'following' ? m.library_following_page_empty() : m.saved_page_empty()}
        </p>
      )}
      <ul className="divide-y">
        {entries.map(({ id, audience: value, transactionId, destination, target }, index) => {
          const key = transactionId && id ? id + '/' + transactionId : id;
          const link = links[index];
          const reference = references[index];
          const item = items[index]!;
          const category = target && 'resourceKind' in target && target.resourceKind === 'realm_category';
          const identity = kind === 'favorites' ? savedIdentity(item, items) : undefined;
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
            <li
              key={key ?? index}
              data-record-key={key}
              className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 focus-within:bg-muted/60"
            >
              {!category ? (
                <SavedItem
                  identity={identity ?? { title: name, label: name }}
                  target={item.target}
                  onVisit={key && !publicView ? (event) => position.visit(event, key, index) : undefined}
                  detail={
                    location && (
                      <>
                        {destination?.kind === 'collection' ? (
                          <a
                            data-saved-destination=""
                            href={discoveryCollectionHref(destination.id, getLocale())}
                            className="underline underline-offset-4 hover:text-foreground"
                            onClick={key ? (event) => position.visit(event, key, index, true) : undefined}
                          >
                            <bdi>{location}</bdi>
                          </a>
                        ) : (
                          <bdi>{location}</bdi>
                        )}
                        {destination && item.savedAt && date && !identity?.saved && (
                          <time dateTime={item.savedAt} title={date} className="tabular-nums">
                            {m.favorites_saved()} ·{' '}
                            {new Date(item.savedAt).toLocaleDateString(getLocale(), { dateStyle: 'medium' })}
                          </time>
                        )}
                      </>
                    )
                  }
                />
              ) : (
                link && (
                  <a
                    className="ui-control inline-flex min-w-0 flex-1 basis-36 items-center font-medium wrap-anywhere hover:underline"
                    href={link.href}
                    data-saved-source=""
                    onClick={key && !publicView ? (event) => position.visit(event, key, index) : undefined}
                    dir="auto"
                  >
                    {name}
                  </a>
                )
              )}
              {!publicView && id && value && (
                <RecordVisibility
                  id={id}
                  title={name}
                  visual={!category && <SavedItemVisual target={item.target} />}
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
                    if (selected !== value) void change(id, selected, transactionId);
                  }}
                />
              )}
              {result && result.id === id && (
                <p role="status" tabIndex={-1} className="basis-full text-sm wrap-anywhere">
                  {m.settings_saved()} · {audienceLabel(result.audience)} ·{' '}
                  <bdi>{location ? name + ' · ' + location : name}</bdi>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {entries.length > 4 && <RecordNavigation position={position} disabled={busy} next={next} />}
    </div>
  );
}
