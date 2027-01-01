import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { getBlogLinks } from '../blog/bridge/links';
import { useFavoritesReader } from '../favorites/reader';
import { SavedItem, SavedItemVisual } from '../favorites/saved-item';
import { savedIdentities } from '../favorites/saved-source';
import { RecordNavigation, useRecordPages } from './record-pages';
import { type OperationAdmission, useOperationAdmission } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { followReferences } from './follow-references';
import { readFollowVisibility } from './follow-visibility-server';
import { LibrarySignInLink } from './page-status';
import { ChangedRecordLink, recordHref, recordKindLabel } from './record-links';
import { RecordVisibility, useRecordReturn } from './record-visibility';
import { audienceLabel, type RecordAudience } from './record-audience';
import { changeSavedAudience, readSavedRecords, type SavedTarget } from './saved-record-actions';

type Selection = { kind: 'following' | 'favorites'; accountId?: string; audience: 'all' | RecordAudience };

function savedLink(target: SavedTarget) {
  if ('resourceKind' in target) {
    const locale = getLocale();
    if (target.resourceKind === 'page')
      return {
        href: getBlogLinks(locale).page(target.resourceId),
        title: m.blog_admin_page() + ' · ' + (target.title || m.subject_value_unlabelled()),
      };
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
  const title =
    target.title ||
    (target.family === 'thread' || target.family === 'post' ? m.threads_untitled() : m.subject_value_unlabelled());
  return { title: target.family === 'post' ? m.favorites_post_in({ title }) : title };
}

function followRestriction(value: RecordAudience, transactionId: string | undefined, access: OperationAdmission) {
  if (value === 'private') return m.library_follow_private_only();
  if (access === 'denied') return m.library_follow_visibility_denied();
  if (access !== 'available') return m.library_follow_visibility_unavailable();
  if (!transactionId) return m.library_follow_unverified();
  return null;
}

function MakeFollowPrivate({
  id,
  name,
  disabled,
  onConfirm,
}: {
  id: string;
  name: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open && !disabled} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button type="button" className="ui-control" variant="outline" disabled={disabled} />}
        data-record-id={id}
        aria-label={m.library_follow_make_private() + ' · ' + name}
      >
        {m.library_follow_make_private()}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-2rem)] max-h-[var(--available-height)] gap-3 overflow-y-auto wrap-anywhere"
      >
        <PopoverTitle>
          <bdi>{name}</bdi>
        </PopoverTitle>
        <PopoverDescription>{m.library_follow_make_private_help()}</PopoverDescription>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {m.library_follow_make_private()}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {m.action_cancel()}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function SavedRecords({ kind, accountId, audience }: Selection) {
  const { reader, session } = useFavoritesReader();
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
  const [outcome, setOutcome] = useState<
    { id: string; audience: RecordAudience; observed: number; reference?: string } | 'failed' | null
  >(null);
  const position = useRecordPages(() => setOutcome(null));
  const { cursor } = position;
  const query = useQuery({
    queryKey: ['saved-records', getLocale(), reader?.id, kind, accountId, audience, cursor],
    enabled: !!reader || (publicView && session.state === 'signed-out'),
    queryFn: ({ signal }) =>
      position.readPage(
        signal,
        (cursor) => {
          if (reader && !reader.current()) throw new Error('Reader changed');
          return readSavedRecords({
            signal,
            data: { subject: reader?.subject ?? null, kind, audience, accountId, cursor },
          });
        },
        (page) => !page.entries.length,
      ),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const refreshing = query.fetchStatus !== 'idle';
  const busy = saving || refreshing;

  const focus = useRecordReturn(busy);
  async function change(id: string, next: RecordAudience, transactionId?: string, reference?: string) {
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
      setOutcome(
        confirmed
          ? { id, audience: next, observed: latest.dataUpdatedAt, ...(!listed && reference ? { reference } : {}) }
          : 'failed',
      );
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
  if (!query.data || refreshing || (!publicView && !reader?.current()))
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
    target: target && 'resourceKind' in target ? null : target,
  }));
  const identityFor = kind === 'favorites' ? savedIdentities(items, getLocale()) : undefined;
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
          {m.settings_saved()} ·{' '}
          {result.reference && (
            <>
              <bdi>{result.reference}</bdi> ·{' '}
            </>
          )}
          <ChangedRecordLink selection={{ kind, audience }} audience={result.audience} />
        </p>
      )}
      {!entries.length && (
        <p role="status" className="text-muted-foreground">
          {kind === 'following' ? m.library_following_page_empty() : m.saved_page_empty()}
        </p>
      )}
      <ul className="divide-y">
        {entries.map(({ id, audience: value, transactionId, target, unavailableFollow }, index) => {
          const key = transactionId && id ? id + '/' + transactionId : id;
          const link = links[index];
          const reference = references[index];
          const item = items[index]!;
          const directLink = target && 'resourceKind' in target;
          const identity = identityFor?.(item);
          const title = identity?.label ?? link?.title ?? m.favorites_content_unavailable();
          const name = reference ? title + ' · ' + reference : title;
          const date = savedDates[index];
          const withheld = !publicView && kind === 'following' && unavailableFollow;
          const reason =
            withheld && value
              ? followRestriction(value, transactionId, reader?.csrfToken ? canEdit : 'unavailable')
              : null;
          return (
            <li
              key={key ?? index}
              data-record-key={key}
              className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3 focus-within:bg-muted/60"
            >
              {!directLink ? (
                <SavedItem
                  identity={identity ?? { title: withheld ? title : name, label: name }}
                  target={item.target}
                  onVisit={key && !publicView ? (event) => position.visit(event, key, index) : undefined}
                  detail={
                    withheld && value ? (
                      <span>
                        <span className="font-medium text-foreground">{audienceLabel(value)}</span>
                        {' · '}
                        <bdi className="inline-block max-w-full tabular-nums">{reference}</bdi>
                        {reason && ' · ' + reason}
                      </span>
                    ) : (
                      item.savedAt &&
                      date &&
                      !identity?.saved && (
                        <time dateTime={item.savedAt} title={date} className="tabular-nums">
                          {m.favorites_saved()} ·{' '}
                          {new Date(item.savedAt).toLocaleDateString(getLocale(), { dateStyle: 'medium' })}
                        </time>
                      )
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
              {withheld && id && value === 'public' && reason === null && (
                <MakeFollowPrivate
                  id={id}
                  name={name}
                  disabled={busy}
                  onConfirm={() => void change(id, 'private', transactionId, reference)}
                />
              )}
              {!publicView && !withheld && id && value && (
                <RecordVisibility
                  id={id}
                  title={name}
                  visual={!directLink && <SavedItemVisual target={item.target} />}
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
              {result && result.id === id && (
                <p role="status" tabIndex={-1} className="basis-full text-sm wrap-anywhere">
                  {m.settings_saved()} · {audienceLabel(result.audience)} · <bdi>{name}</bdi>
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
