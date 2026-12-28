import type { AtlasCard, AtlasQuery } from '@rezics/document/atlas';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, ChevronLeft, ChevronRight, Map, Pencil, Plus, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { realmHomePath } from '../community/realm-destination';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading, ProductHeading } from '../shell/page-heading';
import { PickSubject } from '../threads/subject-boards/pick-subject';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { atlasHref, atlasListHref, atlasNewHref } from './address';
import { useAtlasSession } from './reader-session';
import { useAtlasList } from './api';
import { useGalleryNavigation } from './gallery-navigation';
import { useAtlasRelease } from './release';
import { AtlasReader } from './reader';
import { atlasActions, firstPage } from './gallery-model';
import {
  AtlasFailure,
  AtlasPending,
  AtlasStatus,
  AtlasSubject,
  control,
  link,
  previewDialog,
  previewTitle,
  usePageWindow,
  versionLabel,
} from './gallery-parts';

type GalleryProps = { query: AtlasQuery };
type Change = (next: AtlasQuery, resetScroll?: boolean) => void;

function Filters({ query, change }: GalleryProps & { change: Change }) {
  const scopeLabel =
    query.scope === 'mine' ? m.atlas_gallery_mine() : query.realmId ? m.atlas_gallery_realm() : m.atlas_gallery_title();
  const preset = useMemo(
    () => ({
      list: {
        label: m.atlas_gallery_search(),
        scopeLabel,
        query: query.q ?? '',
        maxLength: 200,
        onSubmit: (text: string) => change(firstPage(query, text), true),
      },
    }),
    [change, query, scopeLabel],
  );
  const inHeader = useRegisterHeaderSearchPreset(preset);
  const [search, setSearch] = useState(query.q ?? '');
  useEffect(() => setSearch(query.q ?? ''), [query.q]);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
      {!inHeader ? (
        <form
          role="search"
          aria-label={scopeLabel}
          className="flex w-full flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            change(firstPage(query, search));
          }}
        >
          <Input
            type="search"
            className="w-auto min-w-32 flex-1"
            value={search}
            maxLength={200}
            placeholder={m.atlas_gallery_search()}
            aria-label={m.atlas_gallery_search()}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          <Button type="submit" className={control}>
            <Search aria-hidden />
            {m.search_submit()}
          </Button>
        </form>
      ) : null}
      {query.subjectId ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-sm font-medium">{m.home_card_kind_subject()}</span>
          <AtlasSubject id={query.subjectId} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={m.library_remove()}
            className="ui-touch-target shrink-0"
            onClick={() => change(firstPage(query, query.q, ''))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ) : (
        <Dialog>
          <DialogTrigger
            render={
              <Button type="button" variant="ghost" className="ui-control-sm h-auto max-w-full whitespace-normal" />
            }
          >
            {m.atlas_gallery_filter()}
          </DialogTrigger>
          <DialogContent className="@container gap-3 sm:max-w-2xl">
            <DialogTitle>{m.atlas_gallery_filter()}</DialogTitle>
            <PickSubject choose={(id) => change(firstPage(query, query.q, id))} />
          </DialogContent>
        </Dialog>
      )}
      {query.q || query.subjectId ? (
        <Button
          type="button"
          variant="ghost"
          className={control}
          onClick={() => {
            setSearch('');
            change(firstPage(query, '', ''));
          }}
        >
          {m.tpl_gallery_reset()}
        </Button>
      ) : null}
    </div>
  );
}

type EntryProps = {
  atlas: AtlasCard;
  open: ReturnType<typeof useGalleryNavigation>['open'];
};

function GalleryPreview({ atlas, open }: EntryProps) {
  const [show, toggle] = useState(false);
  return (
    <Dialog open={show} onOpenChange={toggle}>
      <DialogTrigger render={<Button type="button" size="sm" variant="outline" className="ui-control-sm" />}>
        <Map aria-hidden />
        {m.studio_workspace_preview()}
        <span className="sr-only"> · {atlas.title}</span>
      </DialogTrigger>
      <DialogContent className={previewDialog}>
        {show ? <GalleryDrawing atlas={atlas} open={open} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GalleryDrawing({ atlas, open }: EntryProps) {
  const release = useAtlasRelease({ id: atlas.id, revision: atlas.revision });
  const version = release.data;
  return (
    <>
      <DialogTitle className={previewTitle}>
        <bdi>{version?.title ?? m.studio_workspace_preview()}</bdi>
      </DialogTitle>
      {version ? (
        <AtlasReader
          atlas={version}
          preview
          header={(view, hasDrawing) => (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <AtlasStatus atlas={version} />
              {hasDrawing ? (
                <a
                  data-history-return-key={atlas.id + '/' + atlas.revision}
                  onClick={open}
                  href={atlasHref(view)}
                  className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
                >
                  {m.atlas_reader_link()}
                  <ArrowRight aria-hidden className="rtl:rotate-180" />
                </a>
              ) : null}
            </div>
          )}
        />
      ) : release.status === 'error' || release.status === 'unavailable' ? (
        <AtlasFailure unavailable={release.status === 'unavailable'} retry={release.retry} />
      ) : (
        <AtlasPending />
      )}
    </>
  );
}

function Entry({
  query,
  atlas,
  open,
  writable,
  date,
  peers,
}: GalleryProps & EntryProps & { writable: boolean; date: Intl.DateTimeFormat; peers: readonly string[] | undefined }) {
  const { edit } = atlasActions(atlas, writable);
  const released = !atlas.retired && atlas.published === atlas.revision;
  const view = { id: atlas.id, revision: atlas.revision };
  return (
    <li className="grid min-w-0 items-start gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-1.5">
        <h2 className="min-w-0 text-lg leading-snug font-semibold wrap-anywhere">
          <a
            data-history-return-key={atlas.id + '/' + atlas.revision}
            onClick={open}
            className="ui-touch-target hover:underline"
            href={atlasHref(view)}
          >
            <bdi>{atlas.title}</bdi>
          </a>
        </h2>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {released && (query.scope ?? 'public') === 'public' ? (
            <span>{versionLabel(atlas.revision)}</span>
          ) : (
            <AtlasStatus atlas={atlas} />
          )}
          <time dateTime={atlas.updatedAt}>{date.format(new Date(atlas.updatedAt))}</time>
          {peers ? <ResourceIdentifier value={atlas.id} peers={peers} label={atlas.title} /> : null}
        </div>
        {atlas.description ? <p className="line-clamp-3 text-sm leading-6 wrap-anywhere">{atlas.description}</p> : null}
        {atlas.subjectIds.length ? (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {atlas.subjectIds.slice(0, 2).map((id) => (
              <AtlasSubject key={id} id={id} href={atlasListHref(firstPage(query, query.q, id))} />
            ))}
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {released ? <GalleryPreview atlas={atlas} open={open} /> : null}
        {edit ? (
          <a
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
            href={atlasHref(view, 'edit')}
          >
            <Pencil aria-hidden />
            {m.library_collection_edit()}
            <span className="sr-only"> · {atlas.title}</span>
          </a>
        ) : null}
      </div>
    </li>
  );
}

function emptyMessage(query: AtlasQuery) {
  if (query.cursor) return m.board_directory_restart();
  if (query.q || query.subjectId) return m.atlas_gallery_no_matches();
  if (query.scope === 'mine') return m.atlas_gallery_empty_mine();
  if (query.scope === 'realm') return m.atlas_gallery_empty_realm();
  return m.atlas_gallery_empty();
}

type GallerySession = Pick<ReturnType<typeof useAtlasSession>, 'reader' | 'writable'>;

function Gallery({ query, session }: GalleryProps & { session: GallerySession }) {
  const remote = useAtlasList(!session.reader && (query.scope ?? 'public') !== 'public' ? null : query);
  return <GalleryContent query={query} session={session} remote={remote} />;
}

export function GalleryContent({
  query,
  session,
  remote,
}: GalleryProps & { session: GallerySession; remote: ReturnType<typeof useAtlasList> }) {
  const router = useRouter();
  const scope = query.scope ?? 'public';
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' });
  const signedOut = !session.reader;
  const needsLogin = signedOut && scope !== 'public';

  const result = useMemo(() => remote.data && { query, list: remote.data }, [query, remote.data]);
  const { page } = usePageWindow(remote.status, result);
  const peers = identityPeers(
    page?.list.items ?? [],
    (item) => item.id,
    (item) => [item.title, item.revision, item.published, item.retired, date.format(new Date(item.updatedAt))],
  );
  const pending = remote.status === 'loading';
  const navigation = useGalleryNavigation(query, remote.status === 'ready');
  const failed = remote.status === 'error' || remote.status === 'unavailable';
  const createHref = atlasNewHref(undefined, query.realmId);
  const canCreate =
    (signedOut && scope === 'public') ||
    (session.writable && (scope !== 'realm' || (remote.status === 'ready' && page?.list.canManageRealm)));
  const change = useCallback<Change>(
    (next, resetScroll = false) => void router.navigate({ href: atlasListHref(next), resetScroll }),
    [router],
  );
  const scopes: { label: string; destination: AtlasQuery }[] = [
    { label: m.atlas_entry_public(), destination: { scope: 'public' } },
    { label: m.atlas_gallery_mine(), destination: { scope: 'mine' } },
  ];
  if (query.realmId)
    scopes.push({ label: m.atlas_gallery_realm(), destination: { scope: 'realm', realmId: query.realmId } });
  return (
    <>
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {query.realmId ? (
          <PageHeading className="w-full">{m.atlas_gallery_realm()}</PageHeading>
        ) : (
          <ProductHeading product="worlds" />
        )}
        <nav aria-label={m.atlas_gallery_title()} className="flex flex-wrap items-center gap-x-1 gap-y-1">
          {scopes.map(({ label, destination }) => (
            <a
              key={destination.scope}
              aria-current={scope === destination.scope ? 'page' : undefined}
              href={atlasListHref(destination)}
              className={buttonVariants({
                variant: scope === destination.scope ? 'secondary' : 'ghost',
                className: control,
              })}
            >
              {label}
            </a>
          ))}
          {!signedOut ? (
            <a
              ref={navigation.exploration}
              data-history-return-key="exploration"
              className={buttonVariants({ variant: 'ghost', className: control })}
              href={localizeHref('/library/exploration')}
              onClick={navigation.open}
            >
              {m.atlas_entry_exploration()}
            </a>
          ) : null}
        </nav>
        {canCreate ? (
          <a
            className={buttonVariants({ className: control })}
            href={signedOut ? websiteSignInHref(createHref) : createHref}
          >
            <Plus aria-hidden />
            {query.realmId ? m.atlas_gallery_new_realm() : m.atlas_gallery_new()}
          </a>
        ) : needsLogin ? (
          <a
            className={buttonVariants({ variant: 'outline', className: control })}
            href={websiteSignInHref(atlasListHref(query))}
          >
            {m.account_sign_in()}
          </a>
        ) : null}
      </header>
      {needsLogin ? (
        <p role="status">{m.atlas_gallery_login()}</p>
      ) : (
        <PreviewScope identity={atlasListHref(page?.query ?? query)}>
          {page &&
          !page.list.items.length &&
          !page.list.next &&
          !query.q &&
          !query.cursor &&
          !query.subjectId ? null : (
            <Filters query={query} change={change} />
          )}
          {failed ? <AtlasFailure retry={remote.retry} unavailable={remote.status === 'unavailable'} /> : null}
          {!page && !failed ? <AtlasPending /> : null}
          {page ? (
            <div ref={navigation.root} tabIndex={-1} aria-busy={pending} className="min-w-0">
              {page.list.items.length ? (
                <ul className="divide-y border-y">
                  {page.list.items.map((atlas) => (
                    <Entry
                      open={navigation.open}
                      writable={session.writable}
                      date={date}
                      peers={peers.get(atlas.id)}
                      key={atlas.id + '/' + atlas.revision}
                      atlas={atlas}
                      query={page.query}
                    />
                  ))}
                </ul>
              ) : (
                <div className="grid max-w-prose gap-3 border-t py-6">
                  <p role="status" className="font-medium">
                    {page.list.next ? m.board_discussion_search_sparse() : emptyMessage(page.query)}
                  </p>
                  {canCreate && !page.list.next && !page.query.q && !page.query.cursor && !page.query.subjectId ? (
                    <>
                      <p className="text-sm leading-6 text-muted-foreground">{m.atlas_studio_start_help()}</p>
                      {scope === 'mine' ? (
                        <a href={atlasListHref()} className={link + ' w-fit'}>
                          {m.atlas_world_find_copy()}
                        </a>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}
          {query.cursor || page?.list.next ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {query.cursor ? (
                <Button
                  type="button"
                  className={control}
                  variant="outline"
                  disabled={pending}
                  onClick={() => change(firstPage(query), true)}
                >
                  <ChevronLeft aria-hidden />
                  {m.library_collections_first_page()}
                </Button>
              ) : null}
              {page?.list.next ? (
                <Button
                  type="button"
                  variant="outline"
                  className={control + ' ms-auto'}
                  disabled={pending}
                  onClick={() => {
                    if (page.list.next) change({ ...page.query, cursor: page.list.next }, true);
                  }}
                >
                  {m.board_directory_next()}
                  <ChevronRight aria-hidden />
                </Button>
              ) : null}
            </div>
          ) : null}
        </PreviewScope>
      )}
    </>
  );
}

export function AtlasGallery({ query }: GalleryProps) {
  const session = useAtlasSession();
  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 px-3 py-5 sm:px-6">
      {query.realmId ? (
        <a className={link + ' inline-flex items-center gap-1'} href={'/' + getLocale() + realmHomePath(query.realmId)}>
          <ChevronLeft aria-hidden className="size-4" />
          {m.realm_resource_label()}
        </a>
      ) : null}
      {session.ready ? (
        <Gallery
          key={JSON.stringify([session.identity, getLocale(), query.scope, query.realmId])}
          query={query}
          session={session}
        />
      ) : (
        <AtlasPending />
      )}
    </div>
  );
}
