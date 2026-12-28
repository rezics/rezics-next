import { type RefObject, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { historySpeakers, findLoadedHistory, type HistoryMatch, type HistorySpeaker } from './history-search';
import type { Member, Message } from './model';
import type { MessagingReturn } from './window';

const iconSize = 'ui-touch-target shrink-0';

export function HistoryFind({
  viewport,
  messages,
  members,
  viewerAccountId,
  self,
  locale,
  olderLabel,
  returns,
  selected,
  select,
  revealLatest,
}: {
  viewport: RefObject<HTMLDivElement | null>;
  messages: readonly Message[];
  members: readonly Member[] | undefined;
  viewerAccountId: string;
  self: string;
  locale: Locale;
  olderLabel: string | undefined;
  returns: MessagingReturn | undefined;
  selected: HistoryMatch | null;
  select: (match: HistoryMatch | null) => void;
  revealLatest: (() => void) | undefined;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const open = query !== null;
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const helpId = useId();
  const options = { locale };
  const label = m.rwdmfind_label({}, options);
  const close = m.header_search_close({}, options);
  const before = m.reader_find_previous({}, options);
  const after = m.reader_find_next({}, options);
  const returnLabel = m.rwdmfind_latest({}, options);
  const anyone = m.rwdmfind_anyone({}, options);
  const unavailable = m.rwdmfind_unavailable({}, options);
  const [speaker, setSpeaker] = useState<HistorySpeaker | 'lost' | null>(null);
  const speakers = useMemo(
    () =>
      open
        ? historySpeakers(messages, members, viewerAccountId, self, [
            anyone,
            unavailable,
            m.messaging_chat_unknown_sender({}, { locale }),
            m.messaging_page_unavailable_account({}, { locale }),
          ])
        : [],
    [open, messages, members, viewerAccountId, self, anyone, unavailable, locale],
  );
  const matches = useMemo(
    () => findLoadedHistory(messages, query ?? '', selected, speakers, speaker),
    [messages, query, selected, speakers, speaker],
  );
  const { lost } = matches;
  const [outside, setOutside] = useState<'older' | 'newer' | null>(null);
  const oldest = messages[0]?.id;
  const previousOldest = useRef(oldest);

  // Never broaden a narrowed search or reapply it if the member later reappears.
  useLayoutEffect(() => {
    if (lost) setSpeaker('lost');
  }, [lost]);

  useLayoutEffect(() => {
    const popup = panel.current;
    const history = viewport.current;
    if (!open || !popup || !history) return;
    input.current?.focus();
    // Let the very first match scroll clear of the finder, including when the sender list wraps.
    const measure = () => history.style.setProperty('--finder-height', `${popup.offsetHeight}px`);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(popup);
    return () => {
      observer?.disconnect();
      history.style.removeProperty('--finder-height');
    };
  }, [open, viewport]);

  useLayoutEffect(() => {
    const prior = previousOldest.current;
    previousOldest.current = oldest;
    if (prior !== oldest) {
      // Loading older pages keeps the previous first message. A return replaces the window.
      if (selected && !messages.some(({ id }) => id === selected.id)) {
        setOutside(messages.some(({ id }) => id === prior) ? 'newer' : 'older');
      } else setOutside(null);
    }
    if (selected && !matches.position) select(null);
  }, [matches.position, messages, oldest, select, selected]);

  function choose(match: HistoryMatch | null) {
    setOutside(null);
    select(match);
  }

  function dismiss() {
    choose(null);
    setSpeaker(null);
    setQuery(null);
    toggle.current?.focus();
  }

  const latest = returns?.latest ?? revealLatest;
  if (!open && !latest) return null;
  const recovery =
    outside === 'older'
      ? olderLabel
      : outside === 'newer' && returns
        ? returns.newer
          ? m.messaging_newer_page({}, options)
          : m.messaging_back_latest({}, options)
        : undefined;
  const status = lost
    ? m.rwdmfind_choose({}, options)
    : !query?.trim()
      ? ''
      : !matches.count
        ? m.rwdmfind_empty({}, options)
        : matches.position
          ? m.reader_find_position({ position: matches.position, count: matches.count }, options)
          : m.rwdmfind_count({ count: matches.count }, options);

  return (
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        if (
          open &&
          event.key === 'Escape' &&
          !event.defaultPrevented &&
          !event.nativeEvent.isComposing &&
          event.currentTarget.contains(event.target as Node)
        ) {
          event.preventDefault();
          dismiss();
        }
      }}
    >
      <Button
        ref={toggle}
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm"
        aria-expanded={open}
        aria-controls={open ? helpId + '-search' : undefined}
        onClick={() => (open ? dismiss() : setQuery(''))}
      >
        <Search aria-hidden />
        {label}
      </Button>
      {open && (
        <div
          role="search"
          ref={panel}
          id={helpId + '-search'}
          aria-label={label}
          className="absolute inset-x-1 top-full z-20 mx-auto max-h-[min(35dvh,14rem)] max-w-lg overflow-y-auto overscroll-contain rounded-xl border bg-popover p-2 text-popover-foreground shadow-md"
        >
          <div className="flex flex-wrap items-center">
            <Input
              ref={input}
              type="search"
              className="min-w-24 flex-1"
              aria-label={label}
              aria-describedby={helpId}
              placeholder={label}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(event) => {
                choose(null);
                setQuery(event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                const match = event.shiftKey ? matches.previous : matches.next;
                if (match) choose(match);
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={iconSize}
              aria-label={before}
              title={before}
              disabled={!matches.previous}
              onClick={() => choose(matches.previous)}
            >
              <ChevronUp aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={iconSize}
              aria-label={after}
              title={after}
              disabled={!matches.next}
              onClick={() => choose(matches.next)}
            >
              <ChevronDown aria-hidden />
            </Button>
            {latest ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={iconSize}
                aria-label={returnLabel}
                title={returnLabel}
                onClick={() => {
                  if (!returns) choose(null);
                  latest();
                }}
              >
                <ArrowDownToLine aria-hidden />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={iconSize}
              aria-label={close}
              title={close}
              onClick={dismiss}
            >
              <X aria-hidden />
            </Button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-xs wrap-anywhere">
            <div className="flex min-w-0 flex-1 basis-72 items-center gap-2">
              <span className="shrink-0 text-muted-foreground">{m.rwdmfind_from({}, options)}</span>
              <ChoiceField
                wrap
                required
                aria-label={m.rwdmfind_from({}, options)}
                value={lost || speaker === 'lost' ? unavailable : (speaker?.label ?? anyone)}
                items={[
                  { value: anyone, label: anyone },
                  ...(lost ? [{ value: unavailable, label: unavailable, disabled: true }] : []),
                  ...speakers.map(({ label }) => ({ value: label, label: <bdi>{label}</bdi> })),
                ]}
                onValueChange={(value) => {
                  const next = speakers.find((item) => item.label === value);
                  if (value !== anyone && !next) return;
                  choose(null);
                  setSpeaker(next ?? null);
                }}
              />
            </div>
            <span role="status" aria-atomic="true" className="font-medium tabular-nums empty:hidden">
              {recovery && (
                <span id={helpId} className="block">
                  {m.rwdmfind_outside({ action: recovery }, options)}
                </span>
              )}
              {status}
            </span>
            {!recovery && (
              <span
                id={helpId}
                className={
                  query?.trim() && !matches.count && !olderLabel && !lost ? 'sr-only' : 'text-muted-foreground'
                }
              >
                {olderLabel ? m.rwdmfind_older({}, options) : m.rwdmfind_scope({}, options)}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
