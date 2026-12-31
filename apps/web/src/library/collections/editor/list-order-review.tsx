import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { notePreview } from '../reading-schedule';
import { placeOrder, type ListOrder, type OrderEntry } from './list-order';

export function OrderReview({
  entries,
  proposed,
  checking,
  retry,
  onApply,
  onAgain,
}: {
  entries: OrderEntry[];
  proposed: ListOrder;
  checking: boolean;
  retry: boolean;
  onApply: (placements: ReturnType<typeof placeOrder>) => void;
  onAgain: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [accepted, setAccepted] = useState(() => new Set(proposed.map(({ number }) => number)));
  const [order, setOrder] = useState(proposed);
  const slots = entries.filter(({ number }) => proposed.some((item) => item.number === number));
  const placements = placeOrder(slots, order, accepted);
  const changed = placements.filter(({ position, number }) => position !== number).length;
  const moving = order.filter(({ number }) => accepted.has(number));
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);

  function swap(number: number, other: number) {
    const next = [...order];
    const from = next.findIndex((entry) => entry.number === number);
    const to = next.findIndex((entry) => entry.number === other);
    [next[from], next[to]] = [next[to]!, next[from]!];
    setOrder(next);
  }

  return (
    <div className="grid min-w-0 gap-2">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold outline-none">
        {m.ai_handoff_list_review({ count: slots.length })}
      </h3>
      <p className="text-muted-foreground">{m.ai_handoff_list_keep()}</p>
      <ol className="min-w-0 divide-y border-t" data-list-order-review>
        {placements.map(({ member, number, position, title }) => {
          const suggestion = proposed.find((item) => item.number === number)!;
          const index = moving.findIndex((entry) => entry.number === number);
          const name = m.library_member_occurrence({ title, position: number });
          const repeated = entries.some((entry) => entry.title === title && entry.number !== number);
          return (
            <li key={member.id} className="grid min-w-0 gap-1 py-2">
              <div className="flex min-w-0 items-center gap-1">
                <label className="ui-touch-target flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <Checkbox
                    className="scroll-my-28"
                    checked={accepted.has(number)}
                    disabled={checking}
                    aria-label={m.ai_handoff_list_include({ entry: name })}
                    onCheckedChange={(checked) => {
                      const next = new Set(accepted);
                      if (checked) next.add(number);
                      else next.delete(number);
                      setAccepted(next);
                    }}
                  />
                  <span className="font-medium">
                    <span className="me-2 inline-block font-semibold tabular-nums" dir="ltr">
                      {number === position ? number : m.ai_handoff_list_positions({ before: number, after: position })}
                    </span>
                    <bdi>{title}</bdi>
                  </span>
                </label>
                {([-1, 1] as const).map((step) => {
                  const other = index < 0 ? undefined : moving[index + step];
                  const up = step === -1;
                  return (
                    <Button
                      key={step}
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="ui-touch-target scroll-my-28 aria-disabled:opacity-40"
                      aria-label={(up ? m.library_member_move_up() : m.library_member_move_down()) + ' · ' + name}
                      disabled={checking || !other}
                      focusableWhenDisabled
                      onClick={() => other && swap(number, other.number)}
                    >
                      {up ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                    </Button>
                  );
                })}
              </div>
              {repeated && member.note && (
                <p className="ms-6 line-clamp-2 border-s-2 ps-2">{notePreview(member.note)}</p>
              )}
              <p className="ms-6 text-muted-foreground">
                {suggestion.uncertain && (
                  <strong className="me-1 font-semibold text-foreground">{m.ai_handoff_list_uncertain()} ·</strong>
                )}
                <bdi>{suggestion.reason}</bdi>
              </p>
            </li>
          );
        })}
      </ol>
      <div className="sticky bottom-0 space-y-1 border-t bg-popover pt-2 after:absolute after:inset-x-0 after:top-full after:h-[max(1.5rem,env(safe-area-inset-bottom))] after:bg-popover">
        {retry && (
          <p role="alert" className="text-sm text-destructive">
            {m.ai_handoff_list_failed()}
          </p>
        )}
        <p className="text-sm text-muted-foreground" role="status">
          {checking ? m.ai_handoff_list_checking() : changed ? m.ai_handoff_list_draft() : m.ai_handoff_list_same()}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            className="ui-control"
            disabled={checking || !changed}
            onClick={() => onApply(placements)}
          >
            {m.ai_handoff_list_apply()}
          </Button>
          <Button type="button" className="ui-control" variant="ghost" disabled={checking} onClick={onAgain}>
            {m.ai_handoff_again()}
          </Button>
        </div>
      </div>
    </div>
  );
}
