import {
  numberedDestinations,
  numberedPageClass,
  NumberedPagePosition,
  PageButton,
  PageJump,
  PageLink,
  PageNavigation,
} from '@rezics/ui/page-navigation';
import { Fragment, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { startTrail, type PageMove, type PageTrail } from './visited-pages';

export type PageActivation = { href: string; trigger: HTMLElement; keyboard: boolean };

type Destination =
  | {
      href: (cursor: string | undefined) => string;
      /** Return false to leave a native link to the browser. */
      onMove?:
        | ((activation: PageActivation, target: string | undefined, movement: PageMove) => void | false)
        | undefined;
      onSelect?: never;
    }
  | {
      href?: never;
      onMove?: never;
      onSelect: (target: string | undefined, movement: PageMove, trigger: HTMLButtonElement, keyboard: boolean) => void;
    };

type Position = { cursor: string | undefined; move: PageMove };
const first: Position = { cursor: undefined, move: 'first' };

/** Both replacing readers and readers retaining a forward path supply a contiguous interval. */
export function RetainedPageNumbers({
  page,
  from,
  to,
  position,
  busy,
  locale,
  onJump,
  children,
}: {
  page: number;
  from: number;
  to: number;
  position: string;
  busy?: boolean | undefined;
  locale?: string | undefined;
  onJump: (number: number, trigger: HTMLButtonElement) => void;
  children: (number: number) => ReactNode;
}) {
  const numbers = numberedDestinations(page, to, from);
  const items = (gap: (first: number, last: number) => ReactNode) =>
    numbers.map((number, index) => {
      if (number === null) return gap(numbers[index - 1]! + 1, numbers[index + 1]! - 1);
      if (number === page) return <NumberedPagePosition key={page} page={page} label={position} />;
      return <Fragment key={number}>{children(number)}</Fragment>;
    });
  if (!numbers.includes(null)) return items(() => null);
  return (
    <PageJump
      key={JSON.stringify([from, page, to, !!busy])}
      from={from}
      to={to}
      page={page}
      locale={locale ?? getLocale()}
      disabled={busy}
      onJump={(number, trigger) => {
        trigger.focus({ preventScroll: true });
        onJump(number, trigger);
      }}
    >
      {items}
    </PageJump>
  );
}

export function VisitedPageNavigation({
  current,
  offered,
  section,
  trail = startTrail(current),
  href,
  onMove,
  onSelect,
  nextLinkProps,
  busy,
  footer = false,
  allowEmptyCursor = false,
  locale,
}: {
  current: string | undefined;
  offered: string | null | undefined;
  section: string;
  trail?: PageTrail | undefined;
  busy?: boolean;
  /** A native continuation may also own a live region within a larger stream. */
  nextLinkProps?: { 'aria-describedby': string; 'data-slot': string };
  footer?: boolean;
  /** Collection readback distinguishes the empty token from a missing address. */
  allowEmptyCursor?: boolean;
  locale?: string;
} & Destination) {
  const options = locale ? { locale: locale as never } : undefined;
  const { page, prior } = trail;
  const next =
    offered != null && (allowEmptyCursor || offered !== '') && offered !== current && !prior.includes(offered)
      ? offered
      : undefined;
  // The first visible page can have a cursor when earlier windows supplied no rows.
  if ((current === undefined || (!allowEmptyCursor && current === '') || page === 1) && next === undefined) return null;

  const pageName = (number: number) => m.library_window_number({ page: number }, options);
  const labels = {
    first: m.library_collections_first_page({}, options),
    previous: page === null ? m.prq_previous({}, options) : m.search_window_previous({}, options),
    next: page === null ? m.prq_next({}, options) : m.search_window_next({}, options),
  };
  function action({ cursor, move }: Position, number?: number) {
    const adjacent = page === null ? move !== 'first' : number !== undefined && Math.abs(number - page) === 1;
    const direction: 'previous' | 'next' | undefined = adjacent ? (move === 'next' ? 'next' : 'previous') : undefined;
    const label = number === undefined ? labels[move] : pageName(number);
    const props = {
      'data-page-direction': direction,
      direction: number === undefined ? direction : undefined,
      compact: true,
      className: number === undefined ? undefined : numberedPageClass,
      'aria-label': [direction && number !== undefined && labels[direction], label, section]
        .filter(Boolean)
        .join(' · '),
      title: label,
      'aria-disabled': busy || undefined,
    };
    if (onSelect)
      return (
        <PageButton
          key={number ?? move}
          {...props}
          onClick={(event) => !busy && onSelect(cursor, move, event.currentTarget, !event.detail)}
        >
          {number ?? label}
        </PageButton>
      );
    const address = href(cursor);
    return (
      <PageLink
        key={number ?? move}
        {...props}
        {...(move === 'next' ? nextLinkProps : {})}
        rel={direction === 'previous' ? 'prev' : direction}
        href={address}
        onClick={(event) => {
          const trigger = event.currentTarget;
          if (
            event.defaultPrevented ||
            event.button ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey ||
            (trigger.target && trigger.target !== '_self') ||
            trigger.hasAttribute('download')
          )
            return;
          if (busy || (onMove && onMove({ href: address, trigger, keyboard: !event.detail }, cursor, move) !== false))
            event.preventDefault();
        }}
      >
        {number ?? label}
      </PageLink>
    );
  }

  function choices() {
    // A deep link can resume a list without revealing its rank.
    if (page === null)
      return (
        <>
          {current !== undefined && action(first)}
          {prior.length > 0 && action({ cursor: prior.at(-1), move: 'previous' })}
          {next !== undefined && action({ cursor: next, move: 'next' })}
        </>
      );

    // A clipped trail keeps a contiguous suffix. A separate reset cannot bridge a missing cursor.
    const earliest = page - prior.length;
    const from = earliest <= 2 ? 1 : earliest;
    const to = next === undefined ? page : page + 1;
    const destination = (number: number): Position => {
      // A retained first result may start beyond skipped windows. A fresh start belongs
      // to canonical first pages and to trails which no longer retain that address.
      if (number === 1 && (earliest !== 1 || prior[0] === undefined)) return first;
      if (number === page + 1) return { cursor: next, move: 'next' };
      return { cursor: prior[number - earliest], move: 'previous' };
    };
    return (
      <>
        {from > 1 && action(first)}
        <RetainedPageNumbers
          from={from}
          to={to}
          page={page}
          position={pageName(page)}
          locale={locale}
          busy={busy}
          onJump={(number, trigger) => {
            const { cursor, move } = destination(number);
            if (onSelect) return onSelect(cursor, move, trigger, true);
            const address = href(cursor);
            if (!onMove || onMove({ href: address, trigger, keyboard: true }, cursor, move) === false)
              window.location.assign(address);
          }}
        >
          {(number) => action(destination(number), number)}
        </RetainedPageNumbers>
      </>
    );
  }

  return (
    <PageNavigation
      className="w-auto max-w-full gap-0"
      aria-label={footer ? [section, m.rwshelfspot_page_links({}, options)].join(' · ') : section}
      aria-busy={busy || undefined}
    >
      {choices()}
    </PageNavigation>
  );
}
