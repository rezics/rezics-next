import { ResourceDetailsDialog } from '../resource-details';
import { ListToolbar } from '@rezics/ui/toolbar';
import { FilterButton } from '@rezics/ui/filter-panel';
import { fromPlainText } from '@rezics/document';
import type { TemplateCard, TemplateDetail, TemplateQuery, TemplateSource } from '@rezics/document/template-library';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { SortMenu, SortOption, SortSelector } from '@rezics/ui/sort-selector';
import { Link, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Search, Shapes, X } from 'lucide-react';
import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { PickSubject } from '../threads/subject-boards/pick-subject';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { galleryHref, languageCode, queryLimit, sharedTemplate, type GalleryAddress } from './address';
import { listTemplates, readTemplate } from './api';
import { TemplateArchiveDownload } from './archive';
import { Favorite, kindNames, SubjectName, TemplateInfo } from './common';
import { actionClass, ReadFailure, TemplateBoundary, templateReads, useTemplateVisit } from './visit';

const Editor = lazy(() => import('./editor').then(({ TemplateEditor }) => ({ default: TemplateEditor })));
type Choose = (id: string, revision: number) => void;
type Controls = { address: GalleryAddress; change: (next: GalleryAddress, replace?: boolean) => void };

function scopes(realmId: string | undefined, signedIn: boolean) {
  const tabs: { label: string; address: GalleryAddress }[] = [{ label: m.tpl_gallery_public(), address: {} }];
  if (signedIn)
    tabs.push(
      { label: m.tpl_gallery_mine(), address: { scope: 'mine' } },
      { label: m.tpl_gallery_saved(), address: { scope: 'saved' } },
    );
  if (realmId) tabs.push({ label: m.tpl_gallery_realm(), address: { scope: 'realm', realmId } });
  return tabs;
}

function Filters({ address, change, picker }: Controls & { picker: boolean }) {
  const preset = useMemo(
    () =>
      picker
        ? null
        : {
            list: {
              label: m.tpl_gallery_search(),
              scopeLabel: m.tpl_gallery_title(),
              query: address.q ?? '',
              maxLength: queryLimit,
              onSubmit(q: string) {
                const next = { ...address };
                delete next.cursor;
                if (q) next.q = q;
                else delete next.q;
                change(next);
              },
            },
          },
    [address, change, picker],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const [draft, set] = useState<TemplateQuery>(address);
  const filters = useRef<HTMLButtonElement>(null);
  const [opened, open] = useState(false);
  const applied = [address.language, address.tag, address.subjectId].filter(Boolean).length;
  const invalid = draft.language?.trim() && !languageCode.test(draft.language.trim());
  const orders = {
    recent: m.library_sort_newest(),
    popular: m.tpl_gallery_popular(),
    recommended: m.tpl_gallery_recommended(),
  };
  const filtered =
    (!inHeader && address.q) || address.subjectId || address.tag || address.kind || address.ownerId || address.language;
  function apply(candidate: TemplateQuery) {
    const next = { ...candidate };
    delete next.cursor;
    for (const key of ['language', 'q', 'tag'] as const) {
      const value = next[key]?.trim();
      if (value) next[key] = value;
      else delete next[key];
    }
    change(next);
  }
  return (
    <div className="min-w-0 space-y-2" role={inHeader ? 'group' : 'search'} aria-label={m.tpl_gallery_title()}>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {!inHeader ? (
          <>
            <Input
              className="w-auto min-w-36 flex-1"
              type="search"
              maxLength={queryLimit}
              value={draft.q ?? ''}
              placeholder={m.tpl_gallery_search()}
              aria-label={m.tpl_gallery_search()}
              onChange={(e) => set({ ...draft, q: e.currentTarget.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!invalid) apply(draft);
                }
              }}
            />
            <Button type="button" className={actionClass} disabled={!!invalid} onClick={() => apply(draft)}>
              <Search aria-hidden />
              {m.search_submit()}
            </Button>
          </>
        ) : null}
        {filtered ? (
          <Button
            type="button"
            variant="ghost"
            className={actionClass}
            onClick={() =>
              change(
                address.scope === 'realm' && address.realmId
                  ? { scope: 'realm', realmId: address.realmId }
                  : address.scope
                    ? { scope: address.scope }
                    : {},
              )
            }
          >
            {m.tpl_gallery_reset()}
          </Button>
        ) : null}
      </div>
      <ListToolbar
        label={m.tpl_gallery_title()}
        scope={
          <SortSelector
            icon={<Shapes />}
            label={m.tpl_gallery_kind()}
            current={address.kind ? kindNames()[address.kind] : m.home_kind_all()}
          >
            {(['all', 'board', 'document'] as const).map((kind) => (
              <SortOption
                key={kind}
                selected={(address.kind ?? 'all') === kind}
                onSelect={() => {
                  if (invalid) return;
                  const next = { ...draft };
                  if (kind === 'all') delete next.kind;
                  else next.kind = kind;
                  apply(next);
                }}
              >
                {kind === 'all' ? m.home_kind_all() : kindNames()[kind]}
              </SortOption>
            ))}
          </SortSelector>
        }
        filters={
          <FilterButton
            ref={filters}
            label={m.tpl_gallery_filters()}
            count={applied ? applied.toLocaleString(getLocale()) : undefined}
            aria-haspopup="dialog"
            aria-expanded={opened}
            onClick={() => open(!opened)}
          />
        }
        sort={
          <SortMenu
            label={m.tpl_gallery_sort()}
            options={(['recent', 'popular', 'recommended'] as const).map((value) => ({ value, label: orders[value] }))}
            value={address.sort ?? 'recent'}
            onValueChange={(sort) => apply({ ...draft, sort })}
            disabled={!!invalid}
            closeOnNavigation
          />
        }
      />
      <ResourceDetailsDialog open={opened} onOpenChange={open} label={m.tpl_gallery_filters()} triggerRef={filters}>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            {m.tpl_gallery_tag()}
            <Input
              maxLength={48}
              value={draft.tag ?? ''}
              onChange={(e) => set({ ...draft, tag: e.currentTarget.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {m.catalogue_file_language()}
            <Input
              maxLength={35}
              placeholder={getLocale()}
              value={draft.language ?? ''}
              onChange={(e) => set({ ...draft, language: e.currentTarget.value })}
            />
            {invalid ? <span role="alert">{m.catalogue_create_validation_language()}</span> : null}
          </label>
          <div className="min-w-0">
            {draft.subjectId ? (
              <div className="flex items-center gap-1">
                <SubjectName id={draft.subjectId} />
                <Button
                  className="ui-touch-target"
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                  aria-label={m.library_remove()}
                  onClick={() => {
                    const next = { ...draft };
                    delete next.subjectId;
                    set(next);
                  }}
                >
                  <X aria-hidden />
                </Button>
              </div>
            ) : (
              <PickSubject choose={(subjectId) => set({ ...draft, subjectId })} />
            )}
          </div>
          <Button
            type="button"
            className={actionClass + ' self-end justify-self-start'}
            variant="outline"
            disabled={!!invalid}
            onClick={() => {
              open(false);
              apply(draft);
            }}
          >
            {m.footprint_filter()}
          </Button>
        </div>
      </ResourceDetailsDialog>
      {address.ownerId ? <p className="text-sm text-muted-foreground">{m.tpl_gallery_author_only()}</p> : null}
    </div>
  );
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    templateGallery?: { id: string; reader: string; address: GalleryAddress };
  }
}

function GalleryEntry({
  address,
  card,
  choose,
  filterTag,
  subjectLink,
}: {
  address: GalleryAddress;
  card: TemplateCard;
  choose: Choose | undefined;
  filterTag: (tag: string) => void;
  subjectLink: (id: string) => string;
}) {
  const visit = useTemplateVisit();
  const router = useRouter();
  const enabled = visit.writable && !card.retired && visit.capabilities.kinds.includes(card.kind);

  return (
    <li className="min-w-0 space-y-1.5 py-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="text-lg leading-snug font-semibold wrap-anywhere">
            <Link
              className="inline-flex max-w-full items-baseline gap-1 underline-offset-4 hover:underline"
              state={{ templateGallery: { id: card.id, address, reader: visit.key } }}
              data-history-return-key={card.id}
              onClick={(event) => rememberHistoryReturnFocus(router, 'template-gallery', event, visit.key)}
              to="/templates/$id"
              params={{ id: card.id }}
              search={{ revision: String(card.revision) }}
              lang={card.language}
              {...(choose ? { target: '_blank', rel: 'noopener' } : {})}
            >
              <span className="min-w-0">{card.title}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 self-center text-muted-foreground" />
            </Link>
          </h2>
          {card.description ? (
            <p lang={card.language} className="line-clamp-3 text-sm leading-5 wrap-anywhere">
              {card.description}
            </p>
          ) : null}
          <TemplateInfo card={card} compact />
          {!choose && card.subjectIds.length ? (
            <div className="flex flex-wrap gap-2">
              {card.subjectIds.slice(0, 2).map((id) => (
                <SubjectName key={id} id={id} href={subjectLink(id)} />
              ))}
            </div>
          ) : null}
          {card.tags.length ? (
            <div className="flex flex-wrap gap-1">
              {card.tags.map((tag) => (
                <Button
                  key={tag}
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 max-w-full px-1 whitespace-normal wrap-anywhere text-muted-foreground"
                  onClick={() => filterTag(tag)}
                >
                  #{tag}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
        <Favorite card={card} compact />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
        {choose ? (
          <Button
            type="button"
            size="sm"
            className="ui-control-sm"
            disabled={!enabled}
            onClick={() => choose(card.id, card.revision)}
          >
            {m.tpl_gallery_choose()}
          </Button>
        ) : null}
        {card.editable && !choose ? <TemplateArchiveDownload card={card} /> : null}
      </div>
    </li>
  );
}

function SourceLink({ choose, copy }: { choose: Choose | undefined; copy: (card: TemplateDetail) => void }) {
  const visit = useTemplateVisit();
  const [input, edit] = useState('');
  const [source, set] = useState<TemplateSource | null | undefined>();
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'source', source],
    queryFn: ({ signal }) => readTemplate(source!, signal),
    enabled: !!source && !choose,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const match = query.isError ? undefined : query.data;
  const available =
    source &&
    match &&
    !match.retired &&
    match.id === source.id &&
    match.revision === source.revision &&
    match.visibility === 'public' &&
    match.published === match.revision &&
    visit.capabilities.kinds.includes(match.kind);
  const label = choose ? m.editor_open_link() : m.tpl_gallery_fork() + ' · ' + m.tpl_gallery_public();
  function read() {
    const value = sharedTemplate(input, location.origin);
    if (value && choose) choose(value.id, value.revision);
    else set(value);
  }
  return (
    <details className="min-w-0 space-y-2">
      <NativeDisclosureSummary className="cursor-pointer py-1 text-sm font-medium">{label}</NativeDisclosureSummary>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 basis-56 gap-1 text-sm">
          {m.tpl_gallery_source()} · {m.editor_url()}
          <Input
            type="url"
            inputMode="url"
            autoComplete="off"
            value={input}
            maxLength={4096}
            placeholder="/templates/…?revision=1"
            onChange={(event) => {
              set(undefined);
              edit(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                read();
              }
            }}
          />
        </label>
        <Button
          type="button"
          className={actionClass}
          variant="outline"
          disabled={!input.trim() || query.isFetching}
          onClick={read}
        >
          {choose ? m.tpl_gallery_choose() : m.authored_preview_step()}
        </Button>
      </div>
      {source === null ? <p role="alert">{m.tpl_gallery_invalid()}</p> : null}
      {query.isError ? <ReadFailure error={query.error} retry={() => void query.refetch()} /> : null}
      {match && available ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 wrap-anywhere">
            {match.title}
            <TemplateInfo card={match} />
          </div>
          <Button type="button" className={actionClass} onClick={() => copy(match)}>
            {m.tpl_gallery_fork()}
          </Button>
        </div>
      ) : match ? (
        <p role="alert">{m.tpl_gallery_denied()}</p>
      ) : null}
    </details>
  );
}

function NewTemplate({ realmId, admitted }: { realmId?: string | undefined; admitted: boolean }) {
  // Keep the local work available for export if the platform enters read-only mode mid-edit.
  const { capabilities } = useTemplateVisit();
  const [started] = useState(admitted);
  const [body] = useState(() => fromPlainText('', 'blocks'));
  if (!admitted && !started)
    return capabilities.mode === 'read-only' ? null : (
      <p role="status">{capabilities.kinds.length ? m.tpl_gallery_denied() : m.tpl_gallery_disabled()}</p>
    );
  return (
    <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
      <Editor initial={{ format: 1, body, fields: [] }} realmId={realmId} starters />
    </Suspense>
  );
}

function List({ address, change, choose }: { choose?: Choose } & Controls) {
  const visit = useTemplateVisit();
  const locale = getLocale();
  const { new: creating, invalid, ...filters } = address;
  const [fork, start] = useState<{ realmId: string; source: TemplateDetail } | null>(null);
  const { cursor, ...criteria } = address;
  const owner = JSON.stringify([visit.key, galleryHref(locale, criteria)]);
  const canRead = visit.signedIn || (!creating && (!address.scope || address.scope === 'public'));
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'gallery', filters],
    queryFn: ({ signal }) => listTemplates(filters, signal),
    enabled: canRead && !invalid && (!creating || !!address.realmId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const data = query.isError ? undefined : query.data;
  const status = !canRead || creating || invalid ? 'reset' : query.isFetching || !data ? 'pending' : 'ready';
  const sparse = useAdmittedWindow(
    owner,
    cursor,
    data?.next ?? null,
    status,
    choose ? undefined : 'template-gallery',
    data && !data.items.length && !fork
      ? (next) => {
          if (visit.current()) change({ ...address, cursor: next }, true);
        }
      : undefined,
  );
  const { trail } = sparse;
  const cycle = sparse.cycle || (!!data?.next && (data.next === cursor || trail.prior.includes(data.next)));
  useLoadingFeedback((query.isFetching && !!data) || sparse.pending);
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!choose && !sparse.pending && list.current && (query.data || query.isError)) {
      restoreHistoryReturnFocus(router, 'template-gallery', list.current, visit.key);
    }
  }, [choose, router, visit.key, query.data, query.isError, sparse.pending]);
  if (invalid)
    return (
      <div role="alert">
        {m.tpl_gallery_invalid()} <a href={galleryHref(locale)}>{m.tpl_gallery_title()}</a>
      </div>
    );
  if (!canRead)
    return (
      <a className={buttonVariants({ className: 'ui-control' })} href={websiteSignInHref(galleryHref(locale, address))}>
        {m.account_sign_in()}
      </a>
    );
  const canCreate =
    visit.writable && visit.capabilities.kinds.length > 0 && (!address.realmId || !!query.data?.canManageRealm);
  if (creating) {
    if (query.isError) return <ReadFailure error={query.error} retry={() => void query.refetch()} />;
    if (query.isFetching && !query.data) return <p role="status">{m.candidate_loading()}</p>;
    return <NewTemplate key={address.realmId ?? 'personal'} realmId={address.realmId} admitted={canCreate} />;
  }
  if (fork && fork.realmId === address.realmId) {
    return (
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        <Editor
          initial={fork.source.definition}
          card={fork.source}
          realmId={fork.realmId}
          fork
          cancel={() => start(null)}
        />
      </Suspense>
    );
  }
  const changeFilters = (next: GalleryAddress) => change(next);
  return (
    <div ref={list} className="min-w-0 space-y-3">
      {!choose && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PageHeading className="text-2xl sm:text-4xl" data-history-return-heading tabIndex={-1}>
            {m.tpl_post_templates()}
          </PageHeading>
          {canCreate ||
          (visit.capabilities.mode === 'active' &&
            visit.capabilities.kinds.length > 0 &&
            !visit.signedIn &&
            !address.realmId) ? (
            <Link
              to="/templates"
              search={{
                new: '1',
                ...(address.realmId ? { scope: 'realm', realmId: address.realmId } : {}),
              }}
              className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
            >
              <Plus aria-hidden />
              {address.realmId ? m.tpl_gallery_realm_new() : m.tpl_gallery_new()}
            </Link>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={m.tpl_gallery_title()} className="flex flex-wrap gap-1">
          {scopes(address.realmId, visit.signedIn).map((tab) => {
            const active = (tab.address.scope ?? 'public') === (address.scope ?? 'public');
            return (
              <Button
                key={tab.label}
                type="button"
                variant={active ? 'secondary' : 'ghost'}
                className={actionClass}
                aria-pressed={active}
                onClick={() => changeFilters(tab.address)}
              >
                {tab.label}
              </Button>
            );
          })}
        </div>
      </div>
      {visit.writable && (choose || (canCreate && address.realmId)) ? (
        <SourceLink
          key={address.realmId ?? 'picker'}
          choose={choose}
          copy={(source) => {
            if (address.realmId) start({ source, realmId: address.realmId });
          }}
        />
      ) : null}
      <Filters picker={!!choose} key={JSON.stringify(address)} address={address} change={changeFilters} />
      {query.isError ? <ReadFailure error={query.error} retry={() => void query.refetch()} /> : null}
      {query.isPending || sparse.pending ? <p role="status">{m.candidate_loading()}</p> : null}
      {cycle && (
        <div role="alert" className="grid justify-items-start gap-2">
          <p>{m.settings_watches_invalid_cursor()}</p>
          {!trail.prior.length && (
            <Button type="button" variant="outline" onClick={() => (cursor ? change(criteria) : void query.refetch())}>
              {cursor ? m.knowledge_collaboration_first_page() : m.board_directory_retry()}
            </Button>
          )}
        </div>
      )}
      {data && !data.items.length && !sparse.pending && !cycle ? (
        <p role="status" className="py-6 text-muted-foreground">
          {data.next ? m.board_discussion_search_sparse() : m.tpl_gallery_empty()}
        </p>
      ) : null}
      {data?.items.length ? (
        <ul className="divide-y border-y">
          {data.items.map((card) => (
            <GalleryEntry
              key={card.id}
              address={address}
              card={card}
              choose={choose}
              subjectLink={(subjectId) => {
                const next = { ...address, subjectId };
                delete next.cursor;
                return galleryHref(locale, next);
              }}
              filterTag={(tag) => {
                const next = { ...address, tag };
                delete next.cursor;
                changeFilters(next);
              }}
            />
          ))}
        </ul>
      ) : null}
      <VisitedPageNavigation
        current={address.cursor}
        offered={cycle ? undefined : data?.next}
        section={m.tpl_gallery_title()}
        trail={trail}
        busy={query.isPending || sparse.pending}
        onSelect={(target) => {
          const next = { ...address };
          if (target) next.cursor = target;
          else delete next.cursor;
          change(next);
        }}
      />
    </div>
  );
}

export function TemplateGallery(props: Controls) {
  const { address } = props;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 py-4 sm:px-6 sm:py-6">
      {address.new ? (
        <a
          className="inline-flex items-center gap-1 text-sm"
          href={galleryHref(getLocale(), address.realmId ? { scope: 'realm', realmId: address.realmId } : {})}
        >
          <ChevronLeft aria-hidden />
          {m.tpl_gallery_title()}
        </a>
      ) : null}
      {address.new && <PageHeading>{address.realmId ? m.tpl_gallery_realm_new() : m.tpl_gallery_new()}</PageHeading>}
      <TemplateBoundary scope={JSON.stringify(address)}>
        <PreviewScope>
          <List {...props} />
        </PreviewScope>
      </TemplateBoundary>
    </div>
  );
}

export function TemplatePicker({ onChoose }: { onChoose: Choose }) {
  const [address, change] = useState<GalleryAddress>({});
  return (
    <TemplateBoundary scope="picker">
      <PreviewScope>
        <List address={address} change={(next) => change(next)} choose={onChoose} />
      </PreviewScope>
    </TemplateBoundary>
  );
}
