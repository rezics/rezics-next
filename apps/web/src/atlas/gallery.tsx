import type { AtlasCard, AtlasQuery } from '@rezics/document/atlas';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Plus, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { realmHomePath } from '../community/realm-destination';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { PickSubject } from '../threads/subject-boards/picker';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { atlasHref, atlasListHref, atlasNewHref, useAtlasList, useAtlasSession } from './api';
import { firstPage } from './gallery-model';
import { AtlasFailure, AtlasPending, AtlasStatus, AtlasSubject, control, link, usePageWindow } from './gallery-parts';

type GalleryProps = { query: AtlasQuery };
type Change = (next: AtlasQuery, resetScroll?: boolean) => void;

function Filters({ query, change }: GalleryProps & { change: Change }) {
  const [search, setSearch] = useState(query.q ?? '');
  useEffect(() => setSearch(query.q ?? ''), [query.q]);
  return (
    <div role="search" aria-label={m.atlas_gallery_title()} className="min-w-0 space-y-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          change(firstPage(query, search));
        }}
      >
        <Input
          type="search"
          className="w-auto min-w-32 flex-1 pointer-coarse:min-h-11"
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
      </form>
      {query.subjectId ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-sm font-medium">{m.home_card_kind_subject()}</span>
          <AtlasSubject id={query.subjectId} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={m.library_remove()}
            className="shrink-0 pointer-coarse:size-11"
            onClick={() => change(firstPage(query, search, ''))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ) : (
        <details className="max-w-md space-y-2">
          <NativeDisclosureSummary className="w-fit cursor-pointer py-1 text-sm font-medium">
            {m.atlas_gallery_filter()}
          </NativeDisclosureSummary>
          <PickSubject choose={(id) => change(firstPage(query, search, id))} />
        </details>
      )}
    </div>
  );
}

function Entry({ query, atlas }: GalleryProps & { atlas: AtlasCard }) {
  return (
    <li className="min-w-0 space-y-2 py-5">
      <h2 className="text-lg leading-snug font-semibold wrap-anywhere">
        <a className="hover:underline" href={atlasHref({ id: atlas.id, revision: atlas.revision })}>
          {atlas.title}
        </a>
      </h2>
      <AtlasStatus atlas={atlas} />
      {atlas.description ? <p className="line-clamp-3 text-sm leading-6 wrap-anywhere">{atlas.description}</p> : null}
      {atlas.subjectIds.length ? (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {atlas.subjectIds.slice(0, 2).map((id) => (
            <AtlasSubject key={id} id={id} href={atlasListHref(firstPage(query, query.q, id))} />
          ))}
        </div>
      ) : null}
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

function Gallery({ query, session }: GalleryProps & { session: ReturnType<typeof useAtlasSession> }) {
  const router = useRouter();
  const scope = query.scope ?? 'public';
  const signedOut = !session.reader;
  const needsLogin = signedOut && scope !== 'public';
  const remote = useAtlasList(needsLogin ? null : query);
  const result = useMemo(() => remote.data && { query, list: remote.data }, [query, remote.data]);
  const { page } = usePageWindow(remote.status, result);
  const pending = remote.status === 'loading';
  const failed = remote.status === 'error' || remote.status === 'unavailable';
  const canCreate = session.writable && (scope !== 'realm' || (remote.status === 'ready' && page?.list.canManageRealm));
  const change: Change = (next, resetScroll = false) =>
    void router.navigate({ href: atlasListHref(next), resetScroll });
  const scopes: { label: string; destination: AtlasQuery }[] = [
    { label: m.library_visibility_public(), destination: { scope: 'public' } },
    { label: m.atlas_gallery_mine(), destination: { scope: 'mine' } },
  ];
  if (query.realmId)
    scopes.push({ label: m.atlas_gallery_realm(), destination: { scope: 'realm', realmId: query.realmId } });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label={m.atlas_gallery_title()} className="flex flex-wrap gap-1">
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
        </nav>
        {canCreate ? (
          <a className={buttonVariants({ className: control })} href={atlasNewHref(undefined, query.realmId)}>
            <Plus aria-hidden />
            {query.realmId ? m.atlas_gallery_new_realm() : m.atlas_gallery_new()}
          </a>
        ) : signedOut ? (
          <a
            className={buttonVariants({ variant: 'outline', className: control })}
            href={websiteSignInHref(atlasListHref(query))}
          >
            {m.account_sign_in()}
          </a>
        ) : null}
      </div>
      {needsLogin ? (
        <p role="status">{m.atlas_gallery_login()}</p>
      ) : (
        <PreviewScope identity={atlasListHref(page?.query ?? query)}>
          <Filters query={query} change={change} />
          {failed ? <AtlasFailure retry={remote.retry} unavailable={remote.status === 'unavailable'} /> : null}
          {!page && !failed ? <AtlasPending /> : null}
          {page ? (
            <div aria-busy={pending} className="min-w-0">
              {page.list.items.length ? (
                <ul className="divide-y border-y">
                  {page.list.items.map((atlas) => (
                    <Entry key={atlas.id} atlas={atlas} query={page.query} />
                  ))}
                </ul>
              ) : (
                <p role="status" className="py-6 text-muted-foreground">
                  {page.list.next ? m.board_discussion_search_sparse() : emptyMessage(page.query)}
                </p>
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
    <div className="mx-auto w-full max-w-5xl space-y-5 px-3 py-6 sm:px-6">
      {query.realmId ? (
        <a className={link + ' inline-flex items-center gap-1'} href={'/' + getLocale() + realmHomePath(query.realmId)}>
          <ChevronLeft aria-hidden className="size-4" />
          {m.realm_resource_label()}
        </a>
      ) : null}
      <PageHeading>{query.realmId ? m.atlas_gallery_realm() : m.atlas_gallery_title()}</PageHeading>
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
