import { ContentSectionTitleLink } from '@rezics/ui/content-section';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { cn } from '@rezics/ui/utils';
import { ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages';
import type { Locale } from '../paraglide/runtime';
import { ResourceIdentifier } from '../resource-identifier';
import { languageName } from '../subject/language';
import { storyAccountCopy } from './account-copy';
import { narrataPlayHref, narrataPlayLabel, storySavesHref } from './book';
import { ReaderFailure } from './contract';
import { narrataReaderCopy } from './reader-copy';
import { savesCopy } from './save-copy';
import type { SavedEdition, SavedEditions, SavesTransport } from './saved-editions';

type Position = { before: string | null; previous: (string | null)[] };
const newest: Position = { before: null, previous: [] };
type State = {
  position: Position;
  busy?: true;
  page?: SavedEditions;
  failure?: ReaderFailure['kind'];
  notice?: string;
};
type Deletion = {
  item: SavedEdition;
  key: string;
  stage?: 'deleting' | 'checking' | 'checkFailed' | 'retry' | 'refused';
  delay?: number;
};
type Props = {
  locale: Locale;
  preview: boolean;
  linked?: boolean;
  source: SavesTransport;
  current(): boolean;
  onRetire(retire: () => void): () => void;
};

function usage(page: SavedEditions) {
  return Math.max(page.usedBytes / page.maxBytes, page.usedRecords / page.maxRecords);
}

function SaveRow({
  item,
  peers,
  currentEdition,
  offerLatest,
  locale,
  preview,
  retry,
  remove,
}: {
  item: SavedEdition;
  peers: readonly string[] | undefined;
  currentEdition: boolean;
  offerLatest: boolean;
  locale: Locale;
  preview: boolean;
  retry(): void;
  remove: ((button: HTMLButtonElement) => void) | undefined;
}) {
  const story = narrataReaderCopy(locale);
  const copy = savesCopy(locale);
  const { catalogueId, releaseId, language, latest, availability } = item;
  const edition = !item.title || peers ? shortenIdentifier(releaseId, peers) : undefined;
  const label = item.earlier ? copy.old : currentEdition ? copy.current : undefined;
  const spoken = [
    label,
    edition,
    story.visit + ' ' + (item.cursor + 1),
    language && (languageName(language, locale) ?? language),
    savedTime(item, locale),
  ]
    .filter(Boolean)
    .join(' · ');
  const href = narrataPlayHref(catalogueId, releaseId, locale, language ? { language } : {});
  return (
    <li className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 border-t py-2 wrap-anywhere sm:py-3">
      <div className="grid min-w-0 flex-1 basis-48 gap-1">
        {availability === 'ready' ? (
          <a
            className="ui-touch-target inline-flex min-w-0 items-center gap-1 justify-self-start rounded-sm font-medium hover:text-destination hover:underline"
            href={href}
          >
            <bdi>{item.title ?? copy.edition}</bdi>
            <span className="sr-only">
              {story.resume} · {spoken}
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-destination rtl:rotate-180" />
          </a>
        ) : (
          <span className="font-medium">{availability === 'unavailable' ? story.unavailable : copy.missing}</span>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span>
            {story.visit} {item.cursor + 1}
          </span>
          {language && <bdi>{languageName(language, locale) ?? language}</bdi>}
          {(label || edition) && (
            <span>
              {label ?? copy.edition}
              {edition && (
                <>
                  {' '}
                  <bdi dir="ltr">{edition}</bdi>
                </>
              )}
            </span>
          )}
          <time dateTime={item.updatedAt}>{savedTime(item, locale)}</time>
        </div>
        {!preview && (item.bookmarks > 0 || item.endings > 0) && (
          <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground tabular-nums">
            {item.bookmarks > 0 && (
              <span>
                {story.bookmarks} {item.bookmarks}
              </span>
            )}
            {item.endings > 0 && (
              <span>
                {story.endings} {item.endings}
              </span>
            )}
          </div>
        )}
      </div>
      {!preview && (offerLatest || remove || availability === 'unavailable') && (
        <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-4 gap-y-1 sm:basis-auto sm:justify-end">
          {latest && offerLatest && (
            <a
              className="ui-control inline-flex items-center text-sm text-destination hover:underline"
              href={narrataPlayHref(catalogueId, latest, locale)}
            >
              {copy.latest}
              {item.title && <span className="sr-only"> · {item.title}</span>}
            </a>
          )}
          {availability === 'unavailable' && (
            <Button variant="outline" className="ui-control" type="button" onClick={retry}>
              {story.retry}
            </Button>
          )}
          {remove && (
            <Button
              variant="ghost"
              className="ui-control ms-auto h-auto min-w-0 whitespace-normal text-destructive"
              type="button"
              onClick={(event) => remove(event.currentTarget)}
            >
              <Trash2 aria-hidden />
              {copy.remove}
              <span className="sr-only">
                {' '}
                {item.title ?? copy.edition} · {spoken}
              </span>
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function savedTime(item: SavedEdition, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.updatedAt));
}

export function SavedStories({ locale, preview, linked, source, current, onRetire }: Props) {
  const copy = savesCopy(locale);
  const account = storyAccountCopy(locale);
  const story = narrataReaderCopy(locale);
  const [state, set] = useState<State>({ position: newest, busy: true });
  const [requested, setRequested] = useState(false);
  const [deletion, confirm] = useState<Deletion>();
  const [manage, setManage] = useState<boolean>();
  const section = useRef<HTMLElement>(null);
  const followedLink = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const operation = useRef<AbortController>(null);

  const load = useCallback(
    async (position: Position, notice?: string) => {
      if (!current()) return;
      operation.current?.abort();
      const controller = new AbortController();
      operation.current = controller;
      set({ busy: true, position, notice });
      try {
        const page = await source.list(position.before, controller.signal);
        if (current() && !controller.signal.aborted) set({ page, position, notice });
      } catch (error) {
        if (current() && !controller.signal.aborted)
          set({ position, failure: error instanceof ReaderFailure ? error.kind : 'unavailable', notice });
      }
    },
    [source, current],
  );
  useEffect(() => {
    const stop = onRetire(() => operation.current?.abort());
    void load(newest);
    return () => {
      operation.current?.abort();
      stop();
    };
  }, [load, onRetire]);

  const { page, busy, failure, position } = state;
  useEffect(() => {
    if (!linked || preview || followedLink.current || busy || !section.current) return;
    followedLink.current = true;
    section.current.focus({ preventScroll: true });
    section.current.scrollIntoView({ block: 'start' });
  }, [preview, linked, busy]);
  function move(to: Position) {
    setRequested(true);
    section.current?.focus({ preventScroll: true });
    void load(to);
  }
  function closeDeletion() {
    operation.current?.abort();
    confirm(undefined);
  }
  function refreshAfterDeletion(notice: string) {
    closeDeletion();
    trigger.current = null;
    setManage(true);
    void load(newest, notice);
  }
  function denied(error: unknown) {
    if (!(error instanceof ReaderFailure && error.kind === 'denied')) return false;
    closeDeletion();
    trigger.current = null;
    set({ position: newest, failure: 'denied' });
    return true;
  }
  useVisibleRead(deletion, deletion?.stage === 'checking' ? (deletion.delay ?? 0) : null, () => void checkProgress());
  async function checkProgress() {
    if (!deletion || deletion.stage !== 'checking' || !current()) return;
    const { item, key } = deletion;
    const controller = new AbortController();
    operation.current = controller;
    try {
      const status = await source.status(item, controller.signal);
      if (!current() || controller.signal.aborted) return;
      // An older replica cannot authorize retrying the original deletion.
      if (
        status.generation < item.generation ||
        (status.generation === item.generation && status.revision < item.revision)
      ) {
        confirm({ item, key, stage: 'checkFailed' });
        return;
      }
      if (status.generation === item.generation && status.revision === item.revision && status.writable) {
        confirm({ item, key, stage: 'retry' });
        return;
      }
      const result = !status.revision
        ? copy.absent
        : status.generation !== item.generation || status.revision !== item.revision
          ? copy.changed
          : story.readOnly;
      refreshAfterDeletion(copy.uncertain + ' ' + result);
    } catch (error) {
      if (!current() || controller.signal.aborted || denied(error)) return;
      confirm({ item, key, stage: 'checkFailed' });
    }
  }
  async function remove() {
    if (!deletion || (deletion.stage && deletion.stage !== 'retry') || !current()) return;
    const { item, key } = deletion;
    const controller = new AbortController();
    operation.current = controller;
    confirm({ item, key, stage: 'deleting' });
    try {
      await source.trash(item, key, controller.signal);
      if (!current() || controller.signal.aborted) return;
      refreshAfterDeletion(copy.erased);
    } catch (error) {
      if (!current() || controller.signal.aborted || denied(error)) return;
      if (error instanceof ReaderFailure) {
        if (error.kind === 'conflict') return refreshAfterDeletion(copy.changed);
        if (error.kind !== 'uncertain') {
          confirm({ item, key, stage: 'refused' });
          return;
        }
      }
      const delay = error instanceof ReaderFailure && error.retryAfter ? Math.max(0, error.retryAfter - Date.now()) : 0;
      confirm({ item, key, stage: 'checking', delay });
    }
  }
  if (preview && (failure === 'denied' || busy || page?.items.length === 0)) return null;
  // Only the initial empty section yields to active progress. A direct visit, retry or deletion needs a result.
  if (!linked && !requested && !state.notice && page && !page.before && !page.items.length && !page.usedRecords)
    return null;
  const label = narrataPlayLabel(locale);
  const showManagement = !preview && (manage ?? (!!page && usage(page) >= 0.9));
  // The current edition may have its own save or be shared by several older saves.
  // Offer one destination per page. A newer reading-only release still dates an earlier save.
  const currentEditions = new Set(page?.items.map((item) => item.latest).filter(Boolean));
  const latestLinks = new Map<string, SavedEdition>();
  for (const item of page?.items ?? []) {
    if (
      item.latest &&
      !latestLinks.has(item.latest) &&
      !page?.items.some((other) => other.releaseId === item.latest && other.availability === 'ready')
    )
      latestLinks.set(item.latest, item);
  }
  const peers = identityPeers(
    page?.items ?? [],
    (item) => item.releaseId,
    (item) => [
      item.title,
      item.availability,
      item.earlier,
      currentEditions.has(item.releaseId),
      item.language && (languageName(item.language, locale) ?? item.language),
      item.cursor,
      savedTime(item, locale),
    ],
  );
  return (
    <section
      ref={section}
      id="interactive-reading"
      aria-labelledby="saved-stories-heading"
      aria-busy={!!busy}
      tabIndex={-1}
      className={cn(
        'min-w-0 scroll-mt-24 space-y-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring',
        preview && 'md:col-span-full',
      )}
    >
      <div className="grid min-w-0 grid-cols-1 gap-2">
        {preview ? (
          <ContentSectionTitleLink
            id="saved-stories-heading"
            className="text-lg tracking-tight"
            href={storySavesHref(locale)}
          >
            {label}
          </ContentSectionTitleLink>
        ) : (
          <h2 id="saved-stories-heading" className="text-2xl leading-snug font-semibold tracking-tight text-balance">
            {label}
          </h2>
        )}
        {!preview && page && page.items.length > 0 && (
          <Button
            className="ui-control h-auto w-full justify-between whitespace-normal"
            variant="outline"
            type="button"
            aria-expanded={showManagement}
            onClick={() => setManage(!showManagement)}
          >
            {account.manage}
            <ChevronDown aria-hidden className={cn('size-4 shrink-0', showManagement && 'rotate-180')} />
          </Button>
        )}
      </div>
      <div className="text-sm text-muted-foreground empty:hidden" role="status">
        {state.notice && <p>{state.notice}</p>}
        {busy && <p>{story.loading}</p>}
        {failure && <p>{failure === 'denied' ? story.denied : copy.unavailable}</p>}
        {page && !page.items.length && <p>{copy.empty}</p>}
        {page?.items.length && !page.writable ? <p>{story.readOnly}</p> : null}
      </div>
      {failure && (
        <Button type="button" variant="outline" className="ui-control" onClick={() => move(position)}>
          {story.retry}
        </Button>
      )}
      {page && showManagement && (
        <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground tabular-nums">
          <span>
            {copy.storage}{' '}
            {new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(usage(page))}
          </span>
          <span>
            {Math.ceil(page.usedBytes / 1024).toLocaleString(locale)} /{' '}
            {Math.ceil(page.maxBytes / 1024).toLocaleString(locale)} KiB
          </span>
          <span>
            {copy.records} {page.usedRecords.toLocaleString(locale)} / {page.maxRecords.toLocaleString(locale)}
          </span>
        </p>
      )}
      {page && page.items.length > 0 && (
        <ul
          className={cn('grid min-w-0 gap-x-6', preview && 'grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]')}
        >
          {page.items.map((item) => (
            <SaveRow
              key={item.catalogueId + '/' + item.releaseId}
              item={item}
              peers={peers.get(item.releaseId)}
              currentEdition={currentEditions.has(item.releaseId)}
              offerLatest={!!item.latest && latestLinks.get(item.latest) === item}
              locale={locale}
              preview={preview}
              retry={() => move(position)}
              remove={
                page.writable && showManagement
                  ? (button) => {
                      trigger.current = button;
                      confirm({ item, key: crypto.randomUUID() });
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {!preview && page && (page.before || position.before) && (
        <nav aria-label={label} className="flex flex-wrap gap-2">
          {position.before && (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => move(newest)}>
              {copy.newest}
            </Button>
          )}
          {position.previous.length > 0 && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() =>
                move({ before: position.previous.at(-1) ?? null, previous: position.previous.slice(0, -1) })
              }
            >
              {copy.newer}
            </Button>
          )}
          {page.before && (
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => move({ before: page.before, previous: [...position.previous.slice(-7), position.before] })}
            >
              {copy.older}
            </Button>
          )}
        </nav>
      )}
      {!preview && (
        <ResponsiveDialog
          open={!!deletion}
          title={copy.confirm}
          description={copy.effect}
          closeLabel={m.library_entry_reading_close({}, { locale })}
          finalFocus={() => trigger.current ?? section.current ?? false}
          onOpenChange={(open) => {
            if (!open && deletion?.stage !== 'deleting') closeDeletion();
          }}
        >
          {deletion && (
            <div className="grid min-w-0 gap-4 wrap-anywhere">
              <div className="grid gap-1">
                <strong>
                  <bdi>{deletion.item.title ?? copy.edition}</bdi>
                </strong>
                <p>
                  {story.visit} {deletion.item.cursor + 1}
                  {deletion.item.language && (
                    <>
                      {' '}
                      · <bdi>{languageName(deletion.item.language, locale) ?? deletion.item.language}</bdi>
                    </>
                  )}
                  {' · '}
                  {savedTime(deletion.item, locale)}
                </p>
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {deletion.item.earlier ? copy.old : copy.edition}
                  {peers.has(deletion.item.releaseId) && (
                    <bdi dir="ltr">
                      {shortenIdentifier(deletion.item.releaseId, peers.get(deletion.item.releaseId))}
                    </bdi>
                  )}
                  <ResourceIdentifier full label={copy.edition} value={deletion.item.releaseId} locale={locale} />
                </div>
              </div>
              {deletion.stage && (
                <p role="status" className="text-sm">
                  {deletion.stage === 'deleting'
                    ? story.loading
                    : deletion.stage === 'refused'
                      ? copy.refused
                      : copy.uncertain +
                        ' ' +
                        (deletion.stage === 'checking'
                          ? story.loading
                          : deletion.stage === 'retry'
                            ? copy.stillSaved
                            : copy.unavailable)}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={deletion.stage === 'deleting'}
                  onClick={closeDeletion}
                >
                  {account.cancel}
                </Button>
                {deletion.stage === 'checkFailed' || deletion.stage === 'checking' ? (
                  <Button
                    type="button"
                    className="ui-control h-auto whitespace-normal"
                    disabled={deletion.stage === 'checking'}
                    onClick={() => confirm({ item: deletion.item, key: deletion.key, stage: 'checking' })}
                  >
                    {story.reload}
                  </Button>
                ) : (
                  deletion.stage !== 'refused' && (
                    <Button
                      type="button"
                      variant="destructive"
                      className="ui-control h-auto whitespace-normal"
                      disabled={deletion.stage === 'deleting'}
                      onClick={() => void remove()}
                    >
                      {deletion.stage === 'retry' ? copy.retryDelete : copy.remove}
                    </Button>
                  )
                )}
              </div>
            </div>
          )}
        </ResponsiveDialog>
      )}
    </section>
  );
}
