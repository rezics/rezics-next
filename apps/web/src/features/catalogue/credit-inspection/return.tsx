import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { CreditAssertion, CreditVisit } from './model';
import { creditReturn, creditReturnMatches } from './navigation';

/** Lives inside the association's disclosure gate, including its dialog portal. */
export function CreditInspectionAction({
  statement,
  onOpen,
  onRetire,
  children,
  locale,
}: {
  statement: string;
  onOpen: (trigger: HTMLButtonElement) => void;
  onRetire: () => void;
  children?: ReactNode;
  locale: string;
}) {
  const retire = useRef(onRetire);
  retire.current = onRetire;
  useEffect(() => () => retire.current(), []);
  return (
    <>
      <Button
        variant="outline"
        className="mt-2 h-auto min-h-7 max-w-full justify-start whitespace-normal py-1 text-start [overflow-wrap:anywhere] max-md:min-h-11"
        data-credit-statement={statement}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        {m.credit_inspect({}, { locale: locale as never })}
      </Button>
      {children}
    </>
  );
}

export type CreditReturnItem = {
  credit?: CreditAssertion | undefined;
  gated: boolean;
  statement?: string | undefined;
  label: { text: string };
};

/** Only a freshly mounted current page can consume a return locator; hash changes never revive a reading. */
export function CreditVisitReturn({
  visit,
  items,
  root,
  open,
  retired,
  locale,
}: {
  visit: CreditVisit;
  items: CreditReturnItem[];
  root: RefObject<HTMLDivElement | null>;
  open: (item: CreditReturnItem, trigger: HTMLButtonElement) => void;
  retired: boolean;
  locale: string;
}) {
  const consumed = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (consumed.current || !root.current) return;
    const url = new URL(window.location.href);
    const locator = creditReturn(url.hash);
    const path = url.pathname.split('/');
    if (
      !locator ||
      path.length !== 6 ||
      path[1] !== locale ||
      path[2] !== 'subjects' ||
      path[3] !== visit.person ||
      path[5] !== 'works' ||
      url.searchParams.get('node') !== visit.node
    )
      return;
    consumed.current = true;
    const selectedCursor = visit.stream.kind === 'links' ? visit.stream.cursor : undefined;
    const matches = items.filter((item) => item.credit && creditReturnMatches(locator, visit, item.credit));
    const item = matches.length === 1 ? matches[0] : undefined;
    const exact =
      item &&
      !item.gated &&
      (url.searchParams.get('cursor') ?? undefined) === selectedCursor &&
      (url.searchParams.get('realm') ?? undefined) === visit.realm;
    const triggers = exact
      ? [...root.current.querySelectorAll<HTMLButtonElement>('button[data-credit-statement]')].filter(
          (button) => button.dataset.creditStatement === item.statement,
        )
      : [];
    const trigger = triggers.length === 1 ? triggers[0] : undefined;
    const active = document.activeElement;
    const mayFocus = !active || active === document.body || root.current.contains(active);
    if (trigger && item) {
      // Opening moves focus into the shared dialog; deliberate user movement always wins.
      if (mayFocus) open(item, trigger);
    } else {
      setUnavailable(true);
      if (mayFocus) root.current.focus();
    }
  }, [visit, items, root, open, locale]);
  useEffect(() => {
    if (!retired || !root.current) return;
    const active = document.activeElement;
    if (!active || active === document.body) root.current.focus();
  }, [retired, root]);
  return unavailable || retired ? (
    <p role="status">{m.credit_return_unavailable({}, { locale: locale as never })}</p>
  ) : null;
}
