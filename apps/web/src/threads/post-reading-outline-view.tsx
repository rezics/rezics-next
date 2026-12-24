import { createPortal } from 'react-dom';
import { ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import { BottomSheet } from '@rezics/ui/bottom-sheet';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { ReadingOutline } from './post-reading-outline';
import type { PostReadingPosition } from './post-reading-position';

// Per document, one active visit. The registration holds no document text and is removed on retirement.
const activeOutlines = new WeakMap<Document, () => void>();
const control = 'ui-control text-start';

// Count only displayed labels, including collisions after truncation. Source positions can skip hidden headings.
function repeatedSectionContext(entries: ReadingOutline['entries']) {
  const counts = new Map<string, number>();
  for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1);

  const seen = new Map<string, number>();
  const parents: string[] = [];
  return entries.map(({ depth, label }) => {
    parents.length = depth;
    const parent = parents.at(-1);
    parents.push(label);
    const total = counts.get(label)!;
    if (total === 1) return null;
    const occurrence = (seen.get(label) ?? 0) + 1;
    seen.set(label, occurrence);
    return { parent, occurrence, total };
  });
}

function moveSectionFocus(event: KeyboardEvent<HTMLOListElement>) {
  const { key } = event;
  if (
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)
  )
    return;

  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-section-position]'));
  const index = buttons.findIndex((button) => button === event.target);
  if (index < 0) return;

  let target = index;
  if (key === 'Home') target = 0;
  else if (key === 'End') target = buttons.length - 1;
  else if (key === 'ArrowUp') target = Math.max(0, index - 1);
  else if (key === 'ArrowDown') target = Math.min(buttons.length - 1, index + 1);
  event.preventDefault();
  buttons[target]?.focus();
}

export function PostReadingOutlineView({
  outline,
  position,
  locale,
}: {
  outline: ReadingOutline;
  position: PostReadingPosition;
  locale: string;
}) {
  const [enhanced, setEnhanced] = useState(false);
  const [open, setOpen] = useState(false);
  const [returning, setReturning] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const sectionList = useRef<HTMLOListElement>(null);
  const pendingHeading = useRef<number | null>(null);
  const lastHeading = useRef<number | null>(null);
  const activeDocument = useRef<Document | null>(null);
  const transferFocus = useRef(false);
  const mobile = useIsMobile();
  const id = `post-sections-${useId().replaceAll(':', '')}`;
  const contexts = useMemo(() => repeatedSectionContext(outline.entries), [outline.entries]);
  const options = { locale: locale as never };
  const title = m.post_sections_title({}, options);
  const closeLabel = m.post_sections_close({}, options);

  const closeOther = useCallback(() => {
    transferFocus.current = true;
    pendingHeading.current = null;
    position.cancel();
    setOpen(false);
  }, [position]);

  useEffect(() => {
    setEnhanced(true);
    return () => {
      const document = activeDocument.current;
      if (document && activeOutlines.get(document) === closeOther) activeOutlines.delete(document);
      position.cancel();
    };
  }, [position, closeOther]);

  function changeOpen(next: boolean) {
    if (!position.isCurrent()) return;
    if (next) {
      if (!position.open()) return;
      const document = launcher.current?.ownerDocument;
      if (document) {
        const previous = activeOutlines.get(document);
        if (previous && previous !== closeOther) previous();
        activeDocument.current = document;
        activeOutlines.set(document, closeOther);
      }
      transferFocus.current = false;
      pendingHeading.current = null;
      setUnavailable(false);
    } else if (!transferFocus.current) {
      pendingHeading.current = null;
      position.cancel();
    }
    setOpen(next);
  }
  function complete(next: boolean) {
    if (!position.isCurrent()) return;
    if (next) {
      const list = sectionList.current;
      const heading = lastHeading.current;
      if (open && list && heading !== null && !list.contains(list.ownerDocument.activeElement)) {
        list.querySelector<HTMLButtonElement>(`button[data-section-position="${heading}"]`)?.focus();
      }
      return;
    }
    const result = position.complete();
    if (!position.isCurrent()) return;
    if (result === 'jumped') lastHeading.current = pendingHeading.current;
    pendingHeading.current = null;
    if (result) {
      setUnavailable(result === 'unavailable');
      setReturning(position.canReturn);
    }
    // Keep automatic focus restoration suppressed for this closed visit, including late cleanup.
    const document = launcher.current?.ownerDocument;
    if (document && activeOutlines.get(document) === closeOther) activeOutlines.delete(document);
  }
  function choose(target: number) {
    if (!position.choose(target)) return;
    pendingHeading.current = target;
    transferFocus.current = true;
    setOpen(false);
  }
  // Base UI owns Escape, outside dismissal, focus trapping and sheet gestures. Local jumps never use Back.
  const finalFocus = () => (position.isCurrent() && !transferFocus.current ? (launcher.current ?? false) : false);
  const content = (
    <nav aria-label={title} id={id} className="min-w-0 space-y-3" lang={locale}>
      <p className="text-sm text-muted-foreground">
        {m.post_sections_count({ count: outline.entries.length }, options)}
      </p>
      <ol
        ref={sectionList}
        className="m-0 list-none space-y-1 p-0"
        onKeyDown={(event) => {
          if (position.isCurrent()) moveSectionFocus(event);
        }}
      >
        {outline.entries.map((entry, index) => {
          const context = contexts[index];
          const descriptionId = context ? `${id}-context-${index}` : undefined;
          return (
            <li
              key={entry.position}
              data-heading-level={entry.level}
              style={{ paddingInlineStart: `${entry.depth}rem` }}
            >
              <Button
                variant="ghost"
                className={`${control} w-full justify-start py-2`}
                data-section-position={entry.position}
                aria-label={m.post_sections_entry({ level: entry.level, label: entry.label }, options)}
                aria-describedby={descriptionId}
                onClick={() => choose(entry.position)}
              >
                <span className="min-w-0 whitespace-normal">
                  <bdi dir="auto">{entry.label}</bdi>
                  {context ? (
                    <span id={descriptionId} className="block text-xs font-normal text-muted-foreground">
                      <bdi dir="ltr">
                        {context.occurrence} / {context.total}
                      </bdi>
                      {context.parent ? (
                        <>
                          {' · '}
                          <bdi dir="auto">{context.parent}</bdi>
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </span>
              </Button>
            </li>
          );
        })}
      </ol>
      {outline.overflow ? (
        <p className="text-sm text-muted-foreground">
          {m.post_sections_overflow({ count: outline.overflow }, options)}
        </p>
      ) : null}
    </nav>
  );

  if (!enhanced || !outline.entries.length) return null;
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
        <Button
          type="button"
          variant="ghost"
          className={control}
          onClick={() => {
            if (!position.requestReturn()) return;
            const result = position.complete();
            if (!position.isCurrent()) return;
            setReturning(position.canReturn);
            setUnavailable(result === 'unavailable');
          }}
        >
          {m.post_sections_return({}, options)}
        </Button>
      ) : null}
      {unavailable ? (
        <p role="status" className="max-w-prose basis-full p-2 text-sm">
          {m.post_sections_unavailable({}, options)}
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
          {content}
        </BottomSheet>
      ) : (
        <Dialog open={open} onOpenChange={changeOpen} onOpenChangeComplete={complete}>
          <DialogContent showCloseButton={false} finalFocus={finalFocus} className="gap-3 motion-reduce:animate-none">
            <div className="flex min-w-0 items-start gap-2">
              <DialogTitle className="min-w-0 flex-1 break-words">{title}</DialogTitle>
              <Button variant="ghost" className={control} onClick={() => changeOpen(false)}>
                {closeLabel}
              </Button>
            </div>
            {content}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** Navigate the disclosed headings of this visit, independently of a work's table of contents. */
export function InlineReadingOutline({
  outline,
  position,
  locale,
}: {
  outline: ReadingOutline;
  position: PostReadingPosition;
  locale: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [jump, setJump] = useState<{ heading: HTMLHeadingElement; opener: HTMLButtonElement; nodeId: string }>();
  const id = useId();
  const entries = outline.entries;
  const contexts = useMemo(() => repeatedSectionContext(entries), [entries]);
  if (entries.length < 2) return null;
  const options = { locale: locale as never };
  const title = m.book_reader_outline({}, options);
  const preview = 3;
  const visible = expanded ? entries : entries.slice(0, preview);
  return (
    <nav className="my-4 text-sm" aria-label={title}>
      <p className="mb-1 text-base font-semibold">{title}</p>
      <ol id={id} className="m-0 list-none ps-3" onKeyDown={moveSectionFocus}>
        {visible.map((entry, index) => {
          const context = contexts[index];
          return (
            <li key={entry.nodeId} style={{ paddingInlineStart: `${entry.depth}rem` }}>
              <button
                type="button"
                className="ui-control-sm flex max-w-full cursor-pointer items-center gap-1 rounded-sm text-start font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                data-section-position={entry.position}
                onClick={(event) => {
                  const heading = position.jumpToHeading(entry.position);
                  if (heading) setJump({ heading, opener: event.currentTarget, nodeId: entry.nodeId });
                }}
              >
                <bdi dir="auto" className="min-w-0 wrap-anywhere">
                  {entry.label}
                </bdi>
                {context && (
                  <span className="text-xs text-muted-foreground">
                    {context.occurrence} / {context.total}
                  </span>
                )}
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>
      {expanded && outline.overflow > 0 && (
        <p className="text-muted-foreground">{m.post_sections_overflow({ count: outline.overflow }, options)}</p>
      )}
      {entries.length > preview && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm mx-auto flex text-muted-foreground"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={(event) => {
            setJump(undefined);
            setExpanded(!expanded);
            if (!expanded && event.detail === 0) {
              const toggle = event.currentTarget;
              requestAnimationFrame(() => {
                if (!position.isCurrent() || toggle.ownerDocument.activeElement !== toggle) return;
                toggle.ownerDocument.getElementById(id)?.querySelectorAll('button')[preview]?.focus();
              });
            }
          }}
        >
          {expanded ? m.book_reader_collapse_outline({}, options) : m.book_reader_expand_outline({}, options)}
          <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
        </Button>
      )}
      {jump &&
        visible.some((entry) => entry.nodeId === jump.nodeId) &&
        createPortal(
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target ms-2 align-middle text-muted-foreground"
            title={m.post_sections_return({}, options)}
            aria-label={m.post_sections_return({}, options)}
            onClick={() => {
              if (!position.isCurrent() || !jump.opener.isConnected) return;
              jump.opener.scrollIntoView({ block: 'center', behavior: 'instant' });
              jump.opener.focus({ preventScroll: true });
              setJump(undefined);
            }}
          >
            <ArrowUp aria-hidden />
          </Button>,
          jump.heading,
        )}
    </nav>
  );
}
