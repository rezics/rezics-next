import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  sameBookDocument,
  sameBookSource,
  type BookDocument,
  type BookStructure,
  type PublicationReview,
  type PublicationRecord,
} from './contract';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptPlacementLink, type BookTocRow } from './book-toc';
import type { StudioController } from './controller';
import type { HostedOwnedBook } from './hosted-contract';
import { readPointVersion, type PointVersion } from './hosted-draft-point-version';
import { HostedPointVersion } from './hosted-draft-point-version-view';
import { bookReleaseCopy } from './book-release-copy';
import { ExactVersionDetails } from './revisions';

type Chapter = PublicationRecord['entries'][number];

export function releaseChapters(release: PublicationRecord | null) {
  return new Map(release?.entries.map((entry) => [entry.occurrenceId, entry]));
}

export function versionLabel(previous: Chapter | undefined, document: BookDocument) {
  const copy = bookReleaseCopy[getLocale()];
  return !previous ? copy.added : sameBookDocument(previous.document, document) ? copy.same : copy.replaces;
}

export function canCompare(previous: Chapter | undefined, document: BookDocument): previous is Chapter {
  return (
    !!previous &&
    'documentId' in previous.document &&
    'documentId' in document &&
    !sameBookDocument(previous.document, document)
  );
}

type Peer = {
  occurrenceId: string;
  document: BookDocument;
  position: number;
  title: string;
  outside?: boolean;
};

/** Match the visible title, then prefer a reused exact pin over an earlier version or a namesake. */
export function publicationPeers(rows: readonly BookTocRow[], includeFirst = false) {
  const names = identityPeers(
    rows,
    ({ placement }) => placement.occurrenceId,
    ({ placement }) => [placement.target.kind, placement.title],
  );
  const titles = new Map<string, Peer>();
  const sources = new Map<string, Peer>();
  const pins = new Map<string, Peer>();
  const peers = new Map<string, Peer>();
  let position = 0;
  for (const { placement } of rows) {
    const { occurrenceId, target, title } = placement;
    if (target.kind !== 'chapter') continue;
    const { document } = target;
    position++;
    const name = names.get(occurrenceId)?.[0];
    if (!name) continue;
    const source = JSON.stringify(
      'documentId' in document ? [name, document.catalogueId, document.documentId] : [name, document.postId],
    );
    const pin = JSON.stringify([source, document.revisionId, document.sha256]);
    const peer = pins.get(pin) ?? sources.get(source) ?? titles.get(name);
    const item = { occurrenceId, document, position, title };
    if (peer) {
      peers.set(occurrenceId, peer);
      if (includeFirst && !peers.has(peer.occurrenceId)) peers.set(peer.occurrenceId, item);
    }
    if (!titles.has(name)) titles.set(name, item);
    if (!sources.has(source)) sources.set(source, item);
    if (!pins.has(pin)) pins.set(pin, item);
  }
  return peers;
}

type Preview = 'version' | 'pair';
export function ChapterNotes({
  document,
  peer,
  start,
  version,
}: {
  document: BookDocument;
  peer: Peer | undefined;
  start: string | undefined;
  version: string | undefined;
}) {
  const locale = getLocale();
  const copy = bookReleaseCopy[locale];
  if (!start && !peer && !version) return null;
  return (
    <span className="studio-help block wrap-anywhere">
      {start && <strong className="block text-foreground">{start}</strong>}
      {peer && (
        <span className="block">
          {(sameBookDocument(peer.document, document)
            ? copy.sameText
            : sameBookSource(peer.document, document)
              ? copy.otherVersion
              : copy.otherSource
          ).replace('{n}', peer.position.toLocaleString(locale))}
          {peer.outside && <> ({copy.excluded})</>}
        </span>
      )}
      {version}
    </span>
  );
}

export function ChapterActions({
  previous,
  peer,
  position,
  title,
  disabled,
  description,
  ...chapter
}: ChapterProps & {
  previous: Chapter | undefined;
  peer: Peer | undefined;
  position: number | undefined;
  title: string;
  disabled: boolean;
  description: string;
}) {
  const locale = getLocale();
  const copy = bookReleaseCopy[locale];
  const [open, setOpen] = useState<{ scope: ChapterProps['scope']; preview: Preview }>();
  useLayoutEffect(() => {
    if (open && chapter.scope !== open.scope) setOpen(undefined);
  }, [open, chapter.scope]);
  function action(preview: Preview, label: string) {
    const pair = preview === 'pair';
    const selected = open?.preview === preview && open.scope === chapter.scope;
    return (
      <Dialog open={selected} onOpenChange={(next) => setOpen(next ? { scope: chapter.scope, preview } : undefined)}>
        <DialogTrigger
          render={
            <Button
              type="button"
              disabled={disabled}
              aria-describedby={description}
              variant={pair ? 'link' : 'outline'}
              className={
                pair
                  ? 'ui-control h-auto max-w-full px-0 text-start whitespace-normal underline wrap-anywhere'
                  : 'ui-control h-auto max-w-full whitespace-normal wrap-anywhere'
              }
            />
          }
        >
          {label}
        </DialogTrigger>
        <DialogContent className="gap-3 sm:max-w-5xl">
          <DialogTitle>
            {label} · <bdi>{title}</bdi>
          </DialogTitle>
          {selected && (
            <PublicationChapter
              {...chapter}
              previous={previous}
              comparison={pair && peer && position ? { peer, position, title } : undefined}
            />
          )}
        </DialogContent>
      </Dialog>
    );
  }
  const inspect = action(
    'version',
    canCompare(previous, chapter.document) ? copy.compare : m.studio_book_history_inspect({}, { locale }),
  );
  if (!peer || sameBookDocument(peer.document, chapter.document)) return inspect;
  return (
    <div className="studio-chapter-actions flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      {inspect}
      {action('pair', copy.compareChapters)}
    </div>
  );
}

type ChapterProps = {
  owner: HostedOwnedBook;
  controller: StudioController;
  scope: PublicationReview | BookStructure;
  occurrenceId: string;
  manuscriptHref: string | undefined;
  document: BookDocument;
};

function PublicationChapter({
  previous,
  comparison,
  ...props
}: ChapterProps & {
  previous?: Chapter | undefined;
  comparison?: { peer: Peer; position: number; title: string } | undefined;
}) {
  if (comparison) {
    const locale = getLocale();
    const { peer, position, title } = comparison;
    const chapter = { position, title, occurrenceId: props.occurrenceId, document: props.document };
    const items: Peer[] = peer.position < position ? [peer, chapter] : [chapter, peer];
    return (
      <div className="mt-2 grid min-w-0 gap-4 md:grid-cols-2">
        {peer.outside && <h4 className="studio-help col-span-full">{m.studio_book_outline_heading({}, { locale })}</h4>}
        {items.map((item) => (
          <section className="min-w-0" key={item.occurrenceId}>
            <h5 className="mb-2 font-semibold wrap-anywhere">
              {item.position.toLocaleString(locale)}. <bdi>{item.title}</bdi>
              {item.outside && <span className="studio-help block">{bookReleaseCopy[locale].excluded}</span>}
            </h5>
            <Version
              {...props}
              occurrenceId={item.occurrenceId}
              document={item.document}
              comparison="next"
              manuscriptHref={undefined}
            />
          </section>
        ))}
      </div>
    );
  }
  if (!canCompare(previous, props.document)) return <Version {...props} />;
  const outline = 'bookOutline' in props.scope ? props.scope.bookOutline : props.scope;
  const title = outline?.placements.find((entry) => entry.occurrenceId === props.occurrenceId)?.title;
  return (
    <div className="mt-3 grid min-w-0 gap-5 lg:grid-cols-2">
      <section className="min-w-0">
        <h5 className="mb-2 font-semibold">{m.studio_book_history_current_release()}</h5>
        {title !== previous.title ? <bdi className="block mb-2 wrap-anywhere">{previous.title}</bdi> : null}
        <Version {...props} document={previous.document} manuscriptHref={undefined} comparison="current" />
      </section>
      <section className="min-w-0">
        <h5 className="mb-2 font-semibold">
          {'bookOutline' in props.scope ? bookReleaseCopy[getLocale()].next : m.studio_book_outline_heading()}
        </h5>
        <Version {...props} comparison="next" />
      </section>
    </div>
  );
}

/** Mounted for one occurrence in one outline or frozen review. Never substitute a draft head or a public edition. */
function Version({
  comparison,
  owner,
  controller,
  scope,
  occurrenceId,
  manuscriptHref,
  document,
}: ChapterProps & { comparison?: 'current' | 'next' }) {
  const locale = getLocale();
  const options = { locale };
  const preview = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [version, setVersion] = useState<PointVersion | null | 'failed'>(null);
  const current = useCallback(() => {
    const state = controller.snapshot();
    return controller.current() && (state.review ?? state.structure) === scope;
  }, [controller, scope]);

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    async function read() {
      if (!current()) return;
      const result =
        'postId' in document
          ? await controller.port.revision({ projectId: controller.input.projectId, document }, signal)
          : await readPointVersion(
              { owner, locale, manuscripts: (await import('./manuscript-actions')).manuscriptNative },
              document,
              undefined,
              signal,
            );
      if (!signal.aborted && current()) {
        setVersion(result.ok && sameBookDocument(document, result.value.exact) ? result.value : 'failed');
      }
    }
    void read().catch(() => {
      if (!signal.aborted && current()) setVersion('failed');
    });
    return () => request.abort();
  }, [attempt, controller, current, document, locale, owner]);

  const outline = 'bookOutline' in scope ? scope.bookOutline : scope;
  let content: ReactNode;
  if (!version) content = <p role="status">{m.studio_book_history_exact_loading({}, options)}</p>;
  else if (version === 'failed')
    content = (
      <div className="studio-stack">
        <p role="alert">{m.studio_book_chapter_unavailable({}, options)}</p>
        <ExactVersionDetails exact={document} />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            preview.current?.focus({ preventScroll: true });
            setVersion(null);
            setAttempt((value) => value + 1);
          }}
        >
          {m.own_drafts_retry({}, options)}
        </Button>
      </div>
    );
  else
    content = (
      <div className="studio-stack min-w-0 max-w-prose border-s ps-3 wrap-anywhere">
        <HostedPointVersion version={version} locale={locale} current={current} comparison={comparison} />
        {manuscriptHref && outline && 'documentId' in document ? (
          <div>
            <ShellPathLink
              className="studio-skip min-h-11 font-medium"
              {...manuscriptPlacementLink(manuscriptHref, occurrenceId, outline.revision)}
            >
              {m.studio_release_edit_draft({}, options)}
            </ShellPathLink>
            <p className="studio-help">{m.studio_release_edit_help({}, options)}</p>
          </div>
        ) : null}
      </div>
    );
  return (
    <div tabIndex={-1} ref={preview} className="min-w-0 outline-offset-4">
      {content}
    </div>
  );
}
