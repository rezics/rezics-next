import type { FicDraft, FicItem } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { useLocation } from '@tanstack/react-router';
import { ArrowLeft, LockKeyhole, Monitor } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOperationAdmission } from '../../kernel/exposure';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { PageHeading } from '../../shell/page-heading';
import { useCollectionCurrentAdmission } from '../collections/reader/collection-current-admission';
import { accountShelf } from './account';
import { ficAddress, type FicStart } from './address';
import { FicCommunity, FicRequest } from './community';
import { ficCopy } from './copy';
import { deviceShelf } from './device';
import { FicDiscovery, FicYear, type ReadingMatches } from './discovery';
import { FicEditor } from './editor';
import { ficEntryCopy } from './entry-copy';
import { ShelfPage, TodayPage } from './home';
import { readCopy } from './read-copy';
import { FicRecord } from './record';
import { FicTransfer } from './transfer';
import { useFicPanels } from './panels';
import type { FicShelf } from './shelf';
import { FicAuthorControls } from './source-notice';
import { control, FicVisit } from './visit';

export function FicPage() {
  // The shell can retain its last resolved match. Retire the old disclosure as soon as the address changes.
  const start = ficAddress(useLocation({ select: (location) => location.search as Record<string, unknown> }));
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const admission = useCollectionCurrentAdmission('fic-' + JSON.stringify(start));
  const access = useOperationAdmission('fic.list');
  const locale = getLocale();
  const [version, bump] = useState(0);
  const shelf = useMemo(
    () => (viewer ? accountShelf(viewer, admission) : deviceShelf(admission.observed)),
    [viewer, admission.episode, version],
  );
  const ready = (session.state === 'signed-out' || !!viewer) && shelf.isCurrent();
  if (!start) return null;
  const failed =
    session.state === 'unavailable' ||
    (session.state === 'signed-in' &&
      (!viewer || !session.csrfToken?.trim() || access === 'denied' || access === 'unavailable'));
  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-5 text-sm text-foreground wrap-anywhere">
      {!ready && <PageHeading>REZICS Fic</PageHeading>}
      {ready ? (
        <Visit
          key={JSON.stringify([viewer, locale])}
          start={start}
          shelf={shelf}
          viewer={viewer ?? null}
          refresh={() => bump((n) => n + 1)}
        />
      ) : failed ? (
        <div className="space-y-3">
          <p role="alert">{readCopy[locale].blocked}</p>
          <Button className={control} type="button" variant="outline" onClick={() => window.location.reload()}>
            {ficCopy[locale].retry}
          </Button>
          <FicAuthorControls />
        </div>
      ) : (
        <p role="status">{readCopy[locale].loading}</p>
      )}
    </article>
  );
}

function Visit({
  start,
  shelf,
  viewer,
  refresh,
}: {
  start: FicStart;
  shelf: FicShelf;
  viewer: string | null;
  refresh: () => void;
}) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const menu = ficEntryCopy[locale];
  const copy = readCopy[locale];
  const {
    entry,
    section,
    select,
    panel,
    present,
    base,
    panelTop,
    close,
    savedShelf,
    saved,
    version,
    rememberVersion,
    group,
  } = useFicPanels(start);
  const origin = useMemo(
    () => (entry.subject ? { subject: entry.subject } : entry.character ? { character: entry.character } : undefined),
    [entry.subject, entry.character],
  );
  const open = (item: FicItem, notes?: ReadingMatches) => present({ kind: 'item', id: item.id, notes });
  const add = (seed: Partial<FicDraft> = {}) => present({ kind: 'new', seed });
  const openPost = (id: string, version?: string) => present({ kind: 'post', id, version });
  return (
    <FicVisit.Provider
      value={{
        shelf,
        viewer,
        open,
        openPost,
        group,
        refresh,
        savedShelf,
        active: !panel,
        version,
        rememberVersion,
      }}
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <PageHeading>REZICS Fic</PageHeading>
        {panel?.kind !== 'post' && panel?.kind !== 'ask' && (panel || section !== 'friends') && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            {viewer ? <LockKeyhole aria-hidden className="size-4" /> : <Monitor className="size-4" aria-hidden />}
            {text[shelf.kind]}
          </span>
        )}
      </header>
      <nav
        aria-label="REZICS Fic"
        className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 border-b sm:justify-start sm:gap-x-6"
      >
        {(['today', 'shelf', 'find', 'friends', 'year'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            aria-current={tab === section ? 'page' : undefined}
            className="ui-touch-target flex items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
            onClick={() => {
              if (panel || section !== tab) select(tab);
            }}
          >
            {menu[tab]}
          </button>
        ))}
      </nav>
      <div ref={base} tabIndex={-1} hidden={!!panel} className="min-w-0 scroll-mt-20 space-y-5 focus:outline-none">
        {section === 'find' && (
          <FicDiscovery locale={locale} shelf={shelf} origin={origin} visible={!panel} onOpen={open} onAdd={add} />
        )}
        {section === 'year' && <FicYear locale={locale} shelf={shelf} visible={!panel} onOpen={open} />}
        {section === 'friends' && (!panel || entry.realm) && (
          <FicCommunity viewer={viewer} realmId={entry.realm} isCurrent={shelf.isCurrent} />
        )}
        {section === 'today' && (
          <TodayPage add={() => add()} ask={() => present({ kind: 'ask' })} all={() => select('shelf')} />
        )}
        {section === 'shelf' && (
          <ShelfPage
            key={saved ? 'saved' : 'browse'}
            saved={!!saved}
            add={() => add()}
            transfer={() => present({ kind: 'transfer' })}
          />
        )}
        {!viewer && section !== 'friends' && (
          <p className="max-w-prose leading-relaxed text-muted-foreground">{copy.guest}</p>
        )}
        <FicAuthorControls />
      </div>
      {panel && (
        <div ref={panelTop} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-4 focus:outline-none">
          <Button type="button" variant="ghost" className={control} onClick={close}>
            <ArrowLeft aria-hidden className="size-4" />
            {text.back}
          </Button>
          {panel.kind === 'post' && (
            <FicCommunity viewer={viewer} postId={panel.id} posted={panel.posted} isCurrent={shelf.isCurrent} />
          )}
          {panel.kind === 'ask' && (
            <FicRequest
              viewer={viewer}
              isCurrent={shelf.isCurrent}
              cancel={close}
              sent={(id) => present({ kind: 'post', id, posted: true }, true)}
            />
          )}
          {panel.kind === 'new' && (
            <FicEditor seed={panel.seed} close={close} saved={(id) => present({ kind: 'item', id }, true)} />
          )}
          {panel.kind === 'item' && <FicRecord key={panel.id} id={panel.id} notes={panel.notes} close={close} />}
          {panel.kind === 'transfer' && <FicTransfer saved={(id) => present({ kind: 'item', id })} />}
        </div>
      )}
    </FicVisit.Provider>
  );
}
