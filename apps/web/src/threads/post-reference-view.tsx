import { BottomSheet } from '@rezics/ui/bottom-sheet';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { isExactRevisionCitation } from './exact-revision-href';
import { copyPostReferenceDestination } from './post-reference-copy';
import type { PostReferenceEntry, PostReferenceList } from './post-reference-list';
import type { PostReadingPosition } from './post-reading-position';

type CopyState = 'idle' | 'pending' | 'success' | 'denied' | 'unavailable';

// One References visit at a time in each document, even when several published posts are mounted.
const activeReferences = new WeakMap<Document, () => void>();
const control = 'ui-control text-start';

function webLocation(entry: PostReferenceEntry) {
  return entry.href.startsWith('/') ? entry.label : new URL(entry.href).hostname;
}

export function PostReferenceView({
  references,
  position,
  locale,
}: {
  references: PostReferenceList;
  position: PostReadingPosition;
  locale: string;
}) {
  const [enhanced, setEnhanced] = useState(false);
  const [open, setOpen] = useState(false);
  const [selection, setSelected] = useState<PostReferenceEntry | null>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [returning, setReturning] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const address = useRef<HTMLTextAreaElement>(null);
  const selectedRef = useRef<PostReferenceEntry | null>(null);
  const pendingSource = useRef<PostReferenceEntry | null>(null);
  const copyAttempt = useRef(0);
  const activeDocument = useRef<Document | null>(null);
  const transferFocus = useRef(false);
  const mobile = useIsMobile();
  const id = `post-references-${useId().replaceAll(':', '')}`;
  const addressId = `${id}-destination`;
  const options = { locale: locale as never };
  const title = m.post_references_title({}, options);
  const closeLabel = m.post_references_close({}, options);

  // Disclosures and resolved handles can change without replacing the document visit.
  // Never retain an old address or silently switch to a replacement at the same position.
  const current = selection && references.byPosition.get(selection.position);
  const selected =
    selection && current?.href === selection.href && current.label === selection.label ? selection : null;
  // Number distinct destinations within the disclosed list only. Repeated occurrences
  // keep their separate source controls, even when they cite the same revision.
  const revisions = new Map<string, number>();
  if (open) {
    for (const { href } of references.entries) {
      if (!revisions.has(href) && isExactRevisionCitation(href, window.location.origin))
        revisions.set(href, revisions.size + 1);
    }
  }

  useLayoutEffect(() => {
    if (!selection || selected) return;
    copyAttempt.current++;
    selectedRef.current = null;
    setCopyState('idle');
    setSelected(null);
    setUnavailable(open);
  }, [selection, selected, open]);

  const closeOther = useCallback(() => {
    transferFocus.current = true;
    pendingSource.current = null;
    position.cancel();
    copyAttempt.current++;
    setCopyState('idle');
    setOpen(false);
  }, [position]);

  useEffect(() => {
    setEnhanced(true);
    return () => {
      copyAttempt.current++;
      pendingSource.current = null;
      const document = activeDocument.current;
      if (document && activeReferences.get(document) === closeOther) activeReferences.delete(document);
      position.cancel();
    };
  }, [position, closeOther]);

  useLayoutEffect(() => {
    if ((!open && !pendingSource.current) || references.entries.length) return;
    if (pendingSource.current) setUnavailable(true);
    pendingSource.current = null;
    const document = activeDocument.current;
    if (document && activeReferences.get(document) === closeOther) activeReferences.delete(document);
    activeDocument.current = null;
    position.cancel();
    setOpen(false);
    if (position.isCurrent()) position.fallbackFocus()?.focus({ preventScroll: true });
  }, [open, references.entries.length, closeOther, position]);

  function retireCopy() {
    copyAttempt.current++;
    setCopyState('idle');
  }

  function changeOpen(next: boolean) {
    if (!position.isCurrent()) return;
    if (next) {
      if (!position.open()) return;
      pendingSource.current = null;
      const document = launcher.current?.ownerDocument;
      if (document) {
        const previous = activeReferences.get(document);
        if (previous && previous !== closeOther) previous();
        activeDocument.current = document;
        activeReferences.set(document, closeOther);
      }
      transferFocus.current = false;
      setUnavailable(false);
      retireCopy();
    } else {
      if (!transferFocus.current) position.cancel();
      retireCopy();
      const document = activeDocument.current;
      if (document && activeReferences.get(document) === closeOther) activeReferences.delete(document);
      activeDocument.current = null;
    }
    setOpen(next);
  }

  function complete(next: boolean) {
    if (next) return;
    const source = pendingSource.current;
    pendingSource.current = null;
    if (!position.isCurrent()) return;
    if (source) {
      const target = references.byPosition.get(source.position);
      if (target?.href !== source.href || target.label !== source.label) {
        position.cancel();
        setUnavailable(true);
        position.fallbackFocus()?.focus({ preventScroll: true });
        return;
      }
    }
    const result = position.complete();
    if (!position.isCurrent()) return;
    setReturning(position.canReturn);
    setUnavailable(result === 'unavailable');
    // Keep modal cleanup from stealing focus after the exact source occurrence receives it.
  }

  function choose(entry: PostReferenceEntry) {
    retireCopy();
    setUnavailable(false);
    selectedRef.current = entry;
    setSelected(entry);
  }

  function backToList() {
    retireCopy();
    selectedRef.current = null;
    setSelected(null);
  }

  function returnToSource() {
    if (!selected || !position.chooseReference(selected.position)) return;
    pendingSource.current = selected;
    retireCopy();
    selectedRef.current = null;
    setSelected(null);
    const document = activeDocument.current;
    if (document && activeReferences.get(document) === closeOther) activeReferences.delete(document);
    activeDocument.current = null;
    transferFocus.current = true;
    setOpen(false);
  }

  async function copyDestination() {
    const destination = selected;
    if (!destination || !position.isCurrent()) return;
    const attempt = ++copyAttempt.current;
    setCopyState('pending');
    const isLive = () => copyAttempt.current === attempt && selectedRef.current === destination && position.isCurrent();
    let clipboard: Clipboard | undefined;
    try {
      clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    } catch {
      if (isLive()) setCopyState('unavailable');
      return;
    }
    const result = await copyPostReferenceDestination(destination.href, clipboard);
    if (isLive()) setCopyState(result);
  }

  function selectAddress() {
    const input = address.current;
    if (!input) return;
    input.focus();
    input.select();
  }

  function returnToPreviousPosition() {
    if (!position.requestReturn()) return;
    const result = position.complete();
    if (!position.isCurrent()) return;
    setReturning(position.canReturn);
    setUnavailable(result === 'unavailable');
  }

  function revisionLink(entry: PostReferenceEntry) {
    const number = revisions.get(entry.href);
    if (!number) return null;
    const label = m.post_references_revision_link({}, options);
    return (
      <a
        key={entry.href}
        className={buttonVariants({ variant: 'outline', className: control })}
        href={entry.href}
        aria-describedby={selected ? addressId : `${id}-url-${entry.ordinal}`}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        onClick={(event) => {
          if (!position.isCurrent() || references.byPosition.get(entry.position)?.href !== entry.href)
            event.preventDefault();
        }}
      >
        {revisions.size > 1 ? `${label} #${number} · ` : null}
        {m.revision_history_open_exact({}, options)}
      </a>
    );
  }

  const finalFocus = () => (position.isCurrent() && !transferFocus.current ? (launcher.current ?? false) : false);
  const list = (
    <div id={id} className="max-h-[min(70vh,32rem)] min-w-0 space-y-3 overflow-y-auto" lang={locale}>
      {selected ? (
        <section aria-labelledby={`${id}-selected`} className="min-w-0 space-y-3">
          <h3 id={`${id}-selected`} className="break-words text-base font-semibold">
            <bdi dir="auto">{selected.label || m.post_references_unlabeled({}, options)}</bdi>
          </h3>
          <p className="min-w-0 break-words text-sm text-muted-foreground">
            <span>{m.post_references_location({}, options)}: </span>
            {selected.destination === 'email' ? (
              <span>{m.post_references_email_destination({}, options)}</span>
            ) : (
              <bdi dir="ltr" className="[unicode-bidi:plaintext]">
                {webLocation(selected)}
              </bdi>
            )}
          </p>
          <label htmlFor={addressId} className="block text-sm font-medium">
            {m.post_references_destination({}, options)}
          </label>
          <Textarea
            ref={address}
            id={addressId}
            aria-label={m.post_references_destination({}, options)}
            readOnly
            rows={4}
            wrap="soft"
            dir="ltr"
            className="min-h-24 w-full min-w-0 max-w-full resize-y font-mono text-sm [overflow-wrap:anywhere] [unicode-bidi:plaintext]"
            value={selected.href}
          />
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <a
              className={buttonVariants({ variant: 'outline', className: control })}
              href={selected.href}
              rel="noopener noreferrer nofollow ugc"
              onClick={(event) => {
                if (!position.isCurrent() || references.byPosition.get(selected.position)?.href !== selected.href)
                  event.preventDefault();
              }}
            >
              {m.post_references_follow({}, options)}
            </a>
            {revisionLink(selected)}
            <Button
              type="button"
              variant="outline"
              className={control}
              onClick={() => void copyDestination()}
              disabled={copyState === 'pending'}
            >
              {copyState === 'pending'
                ? m.post_references_copy_pending({}, options)
                : m.post_references_copy({}, options)}
            </Button>
            {copyState === 'denied' || copyState === 'unavailable' ? (
              <Button type="button" variant="ghost" className={control} onClick={selectAddress}>
                {m.post_references_select({}, options)}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" className={control} onClick={returnToSource}>
              {m.post_references_return({}, options)}
            </Button>
            <Button type="button" variant="ghost" className={control} onClick={backToList}>
              {m.post_references_back({}, options)}
            </Button>
          </div>
          {copyState !== 'idle' ? (
            <p role="status" className="max-w-prose break-words text-sm" aria-live="polite">
              {copyState === 'pending'
                ? m.post_references_copy_pending({}, options)
                : copyState === 'success'
                  ? m.post_references_copy_success({}, options)
                  : copyState === 'denied'
                    ? m.post_references_copy_denied({}, options)
                    : m.post_references_copy_unavailable({}, options)}
            </p>
          ) : null}
        </section>
      ) : (
        <nav aria-label={title} className="min-w-0">
          {unavailable ? <p role="status">{m.post_references_return_unavailable({}, options)}</p> : null}
          <p className="mb-3 text-sm text-muted-foreground">
            {m.post_references_count({ count: references.entries.length }, options)}
          </p>
          <ol className="m-0 list-none space-y-1 p-0">
            {references.entries.map((entry, index) => (
              <li key={entry.position}>
                <Button
                  type="button"
                  variant="ghost"
                  className={`${control} w-full justify-start py-2`}
                  aria-label={m.post_references_entry(
                    { number: index + 1, label: entry.label || m.post_references_unlabeled({}, options) },
                    options,
                  )}
                  onClick={() => choose(entry)}
                >
                  <span className="grid min-w-0 gap-1">
                    <bdi dir="auto" className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">
                      {entry.label || m.post_references_unlabeled({}, options)}
                    </bdi>
                    <span className="min-w-0 text-xs text-muted-foreground">
                      <span>{m.post_references_location({}, options)}: </span>
                      {entry.destination === 'email' ? (
                        m.post_references_email_destination({}, options)
                      ) : (
                        <bdi id={`${id}-url-${entry.ordinal}`} dir="ltr" className="[unicode-bidi:plaintext]">
                          {revisions.has(entry.href) ? entry.href : webLocation(entry)}
                        </bdi>
                      )}
                    </span>
                  </span>
                </Button>
                {revisionLink(entry)}
              </li>
            ))}
          </ol>
          {references.overflow ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {m.post_references_overflow({ count: references.overflow }, options)}
            </p>
          ) : null}
        </nav>
      )}
    </div>
  );

  if (!enhanced) return null;
  if (!references.entries.length)
    return unavailable ? <p role="status">{m.post_references_return_unavailable({}, options)}</p> : null;
  return (
    <>
      <Button
        ref={launcher}
        type="button"
        variant="outline"
        className={control}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => changeOpen(true)}
      >
        {title}
      </Button>
      {returning ? (
        <Button type="button" variant="ghost" className={control} onClick={returnToPreviousPosition}>
          {m.post_references_return_previous({}, options)}
        </Button>
      ) : null}
      {unavailable && !open ? (
        <p role="status" className="basis-full max-w-prose p-2 text-sm">
          {m.post_references_return_unavailable({}, options)}
        </p>
      ) : null}
      {mobile ? (
        <BottomSheet
          open={open}
          onOpenChange={changeOpen}
          onOpenChangeComplete={complete}
          finalFocus={finalFocus}
          title={title}
          closeLabel={closeLabel}
        >
          {list}
        </BottomSheet>
      ) : (
        <Dialog open={open} onOpenChange={changeOpen} onOpenChangeComplete={complete}>
          <DialogContent showCloseButton={false} finalFocus={finalFocus} className="gap-3 motion-reduce:animate-none">
            <div className="flex min-w-0 items-start gap-2">
              <DialogTitle className="min-w-0 flex-1 break-words">{title}</DialogTitle>
              <Button type="button" variant="ghost" className={control} onClick={() => changeOpen(false)}>
                {closeLabel}
              </Button>
            </div>
            {list}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
