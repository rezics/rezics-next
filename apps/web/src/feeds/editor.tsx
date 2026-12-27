import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { feedEventsBySource, isSidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useNavigate } from '@tanstack/react-router';
import { useContext, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { SidebarContext } from '../shell/sidebar-controls';
import {
  canSelectMembers,
  eventLabel,
  eventsFor,
  feedLimitReached,
  isPreset,
  kinds,
  preset,
  saveDefinition,
  sourceLabel,
  type CollectionSource,
  type FeedDefinition,
  type SourceKind,
} from './model';
import { useCollectionOptions } from './use-feed';
import { SourceSummary } from './source-summary';

function toggle<T>(items: T[], value: T) {
  return items.includes(value) ? items.filter((item) => item !== value) : [...items, value];
}

function CollectionPicker({
  value,
  change,
  sources,
  members,
  disabled,
}: {
  value: string;
  change: (value: string) => void;
  sources: SourceKind[];
  members: CollectionSource[];
  disabled: boolean;
}) {
  const { query, items, enabled } = useCollectionOptions();
  const locale = getLocale();
  const selected = items.find((item) => item.id === value);
  const titles = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title],
  );
  const fallback = value && !selected ? m.feeds_selected_collection() + ' · ' + shortenIdentifier(value) : undefined;
  return (
    <div className="grid min-w-0 gap-2">
      <ChoiceField
        required
        wrap
        disabled={disabled}
        aria-invalid={!value}
        aria-label={m.library_collections_heading()}
        value={value}
        onValueChange={change}
        items={[
          { value: '', label: m.feeds_choose_collection() },
          ...(fallback ? [{ value, label: fallback }] : []),
          ...items.map((item) => ({
            value: item.id,
            label: item.title + (titles.has(item.id) ? ' · ' + shortenIdentifier(item.id, titles.get(item.id)) : ''),
          })),
        ]}
      />
      <div className="flex flex-wrap items-center gap-3 text-xs wrap-anywhere empty:hidden">
        {enabled && query.isPending && <span role="status">{m.candidate_loading()}</span>}
        {!enabled || query.isError ? <span role="alert">{m.feeds_unavailable()}</span> : null}
        {enabled && query.isSuccess && !items.length && !query.hasNextPage && (
          <span role="status">{m.library_collections_empty()}</span>
        )}
        {query.isError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={query.isFetching}
            onClick={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())}
          >
            {m.library_follow_retry()}
          </Button>
        )}
        {query.hasNextPage && !query.isError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={query.isFetching}
            onClick={() => void query.fetchNextPage()}
          >
            {m.inbox_load_more()}
          </Button>
        )}
        {value && (!selected || titles.has(value)) && (
          <ResourceIdentifier
            value={value}
            peers={titles.get(value)}
            locale={locale}
            label={m.feeds_selected_collection()}
          />
        )}
      </div>
      {value && (
        <p role="status" className="text-sm wrap-anywhere">
          <SourceSummary
            keepDraft
            sources={sources}
            collectionSources={members}
            collectionId={value}
            collectionTitle={selected?.title}
          />
        </p>
      )}
    </div>
  );
}

export type Edit = { mode: 'new' | 'copy' | 'edit'; feed: FeedDefinition; opener: HTMLElement };

export function FeedEditor({ edit, close }: { edit: Edit; close: () => void }) {
  const { save, settings, busy } = useContext(SidebarContext);
  const navigate = useNavigate();
  const { feed, mode } = edit;
  const [title, setTitle] = useState(
    mode === 'new'
      ? ''
      : mode === 'copy'
        ? Array.from(m.feeds_copy({ name: feed.title }))
            .slice(0, 80)
            .join('')
        : feed.title,
  );
  const [sources, setSources] = useState(feed.sources);
  const [events, setEvents] = useState(feed.events);
  const [origins, setOrigins] = useState(feed.collectionSources ?? []);
  const members = origins.filter((kind) => sources.includes(kind));
  const [collection, setCollection] = useState(feed.collectionId ?? '');
  const [pinned, setPinned] = useState(mode === 'edit' ? feed.pinned : true);
  const [confirm, setConfirm] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [original] = useState(() => JSON.stringify(settings.feeds?.find((item) => item.id === feed.id)));
  const existing = settings.feeds?.find((item) => item.id === feed.id);
  const stale = mode === 'edit' && original !== JSON.stringify(existing);
  const full = !existing && feedLimitReached(settings);
  const missing = sources.filter((kind) => !feedEventsBySource[kind].some((event) => events.includes(event)));
  const next = saveDefinition(settings, feed.id, {
    id: feed.id,
    title: title.trim(),
    sources,
    events,
    pinned,
    ...(members.length ? { collectionId: collection, collectionSources: members } : {}),
  });
  const valid = isSidebarSettings(next);
  const reset = isPreset(feed.id);
  async function commit(remove = false) {
    if (!save || busy || stale || (!remove && !valid)) return;
    setSaveFailed(false);
    if (!(await save(remove ? saveDefinition(settings, feed.id) : next))) {
      setSaveFailed(true);
      return;
    }
    close();
    if (remove && !reset) void navigate({ to: '/feeds', replace: true });
    else if (mode !== 'edit') void navigate({ to: '/feeds/$feedId', params: { feedId: feed.id } });
  }
  function toggleSource(kind: SourceKind) {
    const updated = toggle(sources, kind);
    const available = eventsFor(updated);
    const retained = events.filter((event) => available.includes(event));
    if (!sources.includes(kind) && !feedEventsBySource[kind].some((event) => retained.includes(event)))
      retained.push(...preset(kind).events);
    setSources(updated);
    setEvents(retained);
  }
  const check = 'flex min-h-9 min-w-0 cursor-pointer items-center gap-2 wrap-anywhere';
  const removeLabel = reset ? m.feeds_reset() : m.library_collection_delete();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        className="flex max-h-[90dvh] flex-col gap-4 overflow-y-auto p-4 sm:max-w-lg sm:p-6"
        finalFocus={() => (edit.opener.isConnected ? edit.opener : false)}
        showCloseButton={!busy}
      >
        <DialogTitle className="pe-8 wrap-anywhere">
          {confirm ? removeLabel : mode === 'edit' ? m.feeds_edit() : m.feeds_new()}
        </DialogTitle>
        {stale && <p role="alert">{m.feeds_changed()}</p>}
        {!stale && saveFailed && <p role="alert">{m.sidebar_save_error()}</p>}
        {confirm ? (
          <div className="grid gap-5">
            <p className="wrap-anywhere">
              {reset ? m.feeds_reset_confirm({ name: feed.title }) : m.feeds_delete_confirm({ name: feed.title })}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>
                {m.action_cancel()}
              </Button>
              <Button variant="destructive" disabled={busy || stale} onClick={() => void commit(true)}>
                {removeLabel}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="flex min-h-0 min-w-0 flex-col gap-2"
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              void commit();
            }}
          >
            <div className="-mx-1 grid min-h-0 min-w-0 gap-3 overflow-y-auto px-1 py-1">
              <label className="grid gap-2 font-medium">
                {m.library_label_name()}
                <Input
                  autoFocus
                  disabled={busy}
                  required
                  maxLength={80}
                  value={title}
                  onChange={(event) => setTitle(event.currentTarget.value)}
                />
              </label>
              <fieldset className="min-w-0" disabled={busy}>
                <legend className="font-medium">{m.feeds_sources()}</legend>
                <div className="grid grid-cols-2 gap-x-2 sm:grid-cols-3">
                  {kinds.map((kind) => (
                    <label key={kind} className={check}>
                      <Checkbox checked={sources.includes(kind)} onCheckedChange={() => toggleSource(kind)} />
                      {sourceLabel(kind)}
                    </label>
                  ))}
                </div>
                <div className="mt-1 grid min-w-0 grid-cols-2 items-end gap-2">
                  {sources.map((kind) => (
                    <div key={kind} className="min-w-0">
                      {canSelectMembers(kind) ? (
                        <ChoiceField
                          wrap
                          disabled={busy}
                          label={m.feeds_source_origin({ source: sourceLabel(kind) })}
                          value={members.includes(kind) ? 'collection' : 'following'}
                          items={[
                            { value: 'following', label: m.library_following_heading() },
                            { value: 'collection', label: m.library_following_kind_collection() },
                          ]}
                          onValueChange={(value) => {
                            if ((value === 'collection') !== members.includes(kind)) setOrigins(toggle(origins, kind));
                          }}
                        />
                      ) : (
                        <span className="flex min-h-10 items-center text-muted-foreground wrap-anywhere">
                          {m.feeds_origin_following({ sources: sourceLabel(kind) })}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </fieldset>
              {!sources.length && (
                <p role="status" className="text-sm">
                  {m.feeds_select_sources()}
                </p>
              )}
              {members.length > 0 && (
                <fieldset className="grid min-w-0 gap-2" disabled={busy}>
                  <legend className="mb-1 w-full font-medium wrap-anywhere">
                    <span className="flex flex-wrap items-center justify-between gap-x-2">
                      <span>{m.feeds_from_collection({ sources: members.map(sourceLabel).join(' · ') })}</span>{' '}
                      <a
                        className="text-xs font-normal underline"
                        href={'/' + getLocale() + '/library/collections'}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {m.library_collections_heading()}
                      </a>
                    </span>
                  </legend>
                  <CollectionPicker
                    value={collection}
                    change={setCollection}
                    sources={sources}
                    members={members}
                    disabled={busy}
                  />
                </fieldset>
              )}
              {sources.length > 0 && (
                <fieldset className="min-w-0" disabled={busy}>
                  <legend className="font-medium">{m.feeds_events()}</legend>
                  <div className="flex flex-wrap gap-x-4">
                    {eventsFor(sources).map((kind) => (
                      <label key={kind} className={check}>
                        <Checkbox
                          checked={events.includes(kind)}
                          onCheckedChange={() => setEvents(toggle(events, kind))}
                        />
                        {eventLabel(kind)}
                      </label>
                    ))}
                  </div>
                  {missing.length > 0 && (
                    <p role="status" className="text-xs text-destructive">
                      {m.feeds_required()} {missing.map(sourceLabel).join(' · ')}
                    </p>
                  )}
                </fieldset>
              )}
              <label className={check}>
                <Checkbox disabled={busy} checked={pinned} onCheckedChange={setPinned} />
                {m.feeds_pin()}
              </label>
              {full && <p role="alert">{m.feeds_limit()}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t pt-2">
              {mode === 'edit' && existing && (
                <Button
                  type="button"
                  disabled={busy || stale}
                  className="me-auto"
                  variant="ghost"
                  onClick={() => setConfirm(true)}
                >
                  {removeLabel}
                </Button>
              )}
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {m.action_cancel()}
              </Button>
              <Button type="submit" disabled={!valid || !save || busy || stale}>
                {busy ? m.library_collection_save_pending() : m.library_copy_save()}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
