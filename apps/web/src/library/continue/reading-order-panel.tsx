import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { languageName } from '../../subject/language';
import { PlanOrder } from '../collections/plan/order';
import type { QueueOwner } from './chapter-queue';
import { admittedPick, orderWindow, windowKey, type Admission, type ReadingPick } from './reading-order';
import { readingOrderCopy } from './reading-order-copy';

type Open = (href: string, pick: ReadingPick) => void;

// Only review loads labels. Moving a row doesn't read the same window again.
function useOffers(items: readonly ReadingPick[], viewer: string, locale: Locale, current: () => boolean) {
  const [offers, setOffers] = useState(() => new Map<ReadingPick, Admission>());
  const [opening, setOpening] = useState<ReadingPick>();
  const request = useRef<AbortController | null>(null);
  const [original] = useState(items);
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const windows = [...new Map(original.map((pick) => [windowKey(pick), pick])).values()];
    async function load() {
      while (!signal.aborted && current()) {
        const pick = windows.shift();
        if (!pick) break;
        const page = await orderWindow(pick, viewer, locale, signal);
        if (signal.aborted || !current()) return;
        setOffers((previous) => {
          const updated = new Map(previous);
          for (const entry of original)
            if (windowKey(pick) === windowKey(entry)) updated.set(entry, admittedPick(entry, page));
          return updated;
        });
      }
    }
    void load();
    void load();
    function cancel() {
      controller.abort();
      request.current?.abort();
      request.current = null;
    }
    window.addEventListener('pagehide', cancel);
    return () => {
      cancel();
      window.removeEventListener('pagehide', cancel);
    };
  }, [original, viewer, locale]);

  async function choose(pick: ReadingPick, open: Open) {
    if (request.current || !current()) return;
    const controller = new AbortController();
    request.current = controller;
    setOpening(pick);
    const result = admittedPick(pick, await orderWindow(pick, viewer, locale, controller.signal));
    if (controller.signal.aborted || !current()) return;
    request.current = null;
    setOpening(undefined);
    setOffers((previous) => new Map(previous).set(pick, result));
    // A retry only restores the offer. It cannot replay a previous request to leave the page.
    if (result.state === 'ready' && offers.get(pick)?.state === 'ready') open(result.chapter.href, pick);
  }
  return { offers, opening, choose };
}

function details(pick: ReadingPick, offer: Admission | undefined, locale: Locale) {
  if (offer?.state !== 'ready') return '';
  const work = offer.work;
  const language = pick.language && languageName(pick.language, locale);
  return [work?.value, work?.edition?.value, language].filter(Boolean).join(' · ');
}

function PickAction({
  pick,
  locale,
  read,
  open,
  suffix,
  index,
  disabled,
}: {
  pick: ReadingPick;
  locale: Locale;
  read: ReturnType<typeof useOffers>;
  open: Open;
  suffix?: string | undefined;
  index: number;
  disabled?: boolean;
}) {
  const options = { locale };
  const offer = read.offers.get(pick);
  if (!offer) return <p role="status">{m.gaprelease_checking({}, options)}</p>;
  if (offer.state === 'changed') return <p role="status">{readingOrderCopy[locale].changed}</p>;
  const label = details(pick, offer, locale);
  const pending = read.opening === pick;
  return (
    <div className="min-w-0">
      {offer.state === 'unavailable' && <p role="status">{m.gapedition_error({}, options)}</p>}
      <button
        type="button"
        data-order-index={index}
        className="ui-control-sm flex max-w-full items-center gap-2 rounded-sm py-1.5 text-start wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
        aria-disabled={!!read.opening || disabled}
        aria-busy={pending}
        onClick={() => {
          if (!disabled) void read.choose(pick, open);
        }}
      >
        <span className="min-w-0">
          {offer.state === 'ready' ? (
            <>
              <span className="block text-xs text-muted-foreground">{label}</span>
              <span className="font-medium text-destination underline-offset-4 hover:underline">
                <bdi lang={pick.language}>{offer.chapter.title}</bdi>
                {suffix && (
                  <>
                    {' '}
                    · <bdi dir="ltr">{suffix}</bdi>
                  </>
                )}
              </span>
            </>
          ) : (
            <span className="text-destination">{m.gaprelease_retry({}, options)}</span>
          )}
          {pending && (
            <span className="block text-muted-foreground" role="status">
              {m.gaprelease_checking({}, options)}
            </span>
          )}
        </span>
        <ArrowRight className="size-4 shrink-0 text-destination rtl:rotate-180" aria-hidden />
      </button>
    </div>
  );
}

export function ReadingOrderPanel({ owner, locale, onOpen }: { owner: QueueOwner; locale: Locale; onOpen: Open }) {
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  const { items, opened } = owner.order;
  const read = useOffers(items, owner.viewer, locale, owner.current);
  const peers = identityPeers(
    items,
    (pick) => pick.occurrence,
    (pick) => {
      const offer = read.offers.get(pick);
      return [details(pick, offer, locale), offer?.state === 'ready' ? offer.chapter.title : pick.occurrence];
    },
  );
  const suffix = (pick: ReadingPick) => {
    const tied = peers.get(pick.occurrence);
    return tied && shortenIdentifier(pick.occurrence, tied);
  };
  const current = opened ? items.indexOf(opened) : -1;
  useLayoutEffect(() => {
    if (current < 0 || !list.current || !opened || !read.offers.has(opened) || !owner.current()) return;
    const target = list.current.querySelector<HTMLElement>(`[data-order-index="${current}"]`) ?? list.current;
    if (
      restoreHistoryReturnFocus(router, 'saved-chapters', list.current, owner.viewer, () => target) &&
      document.activeElement === target
    )
      target.scrollIntoView({ block: 'nearest' });
  }, [current, opened, read.offers, router, owner.viewer]);
  return (
    <div ref={list} tabIndex={-1} className="min-w-0 focus-visible:outline-ring">
      <PlanOrder
        items={items}
        name={(pick) => {
          const offer = read.offers.get(pick);
          return offer?.state === 'ready'
            ? [details(pick, offer, locale), offer.chapter.title, suffix(pick)].filter(Boolean).join(' · ')
            : String(items.indexOf(pick) + 1);
        }}
        change={(next) => {
          if (read.opening || !owner.current()) return;
          owner.changeOrder({
            items: next,
            mode: next.length ? 'review' : 'choose',
            ...(opened && next.includes(opened) && { opened }),
          });
        }}
        render={(pick, index) => (
          <>
            {index === current && <span className="block text-xs font-medium">{readingOrderCopy[locale].recent}</span>}
            <PickAction pick={pick} index={index} locale={locale} read={read} open={onOpen} suffix={suffix(pick)} />
          </>
        )}
      />
    </div>
  );
}

export function NextInOrder({
  pick,
  viewer,
  locale,
  index,
  total,
  open,
  back,
  disabled,
  stale,
  current,
}: {
  pick: ReadingPick | undefined;
  viewer: string;
  locale: Locale;
  index: number;
  total: number;
  open: Open;
  back: () => void;
  disabled: boolean;
  stale: boolean;
  current: () => boolean;
}) {
  const copy = readingOrderCopy[locale];
  const read = useOffers(pick ? [pick] : [], viewer, locale, current);
  return (
    <div className="min-w-0 border-s-2 border-destination ps-3 text-sm wrap-anywhere">
      <p className="font-semibold">
        {pick ? copy.next : copy.last} · {pick ? index + 2 : total}/{total}
      </p>
      {stale ? (
        <p role="status">{copy.changed}</p>
      ) : (
        pick && <PickAction pick={pick} index={index + 1} locale={locale} read={read} open={open} disabled={disabled} />
      )}
      <Button
        type="button"
        size="sm"
        variant="link"
        className="ui-control-sm h-auto max-w-full whitespace-normal px-0"
        onClick={back}
        disabled={disabled || !!read.opening}
      >
        {copy.back}
      </Button>
    </div>
  );
}
