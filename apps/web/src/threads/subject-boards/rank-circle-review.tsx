import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { BoardItem } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { useRef, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { position } from './challenge-comparison';
import { identity } from './challenge-model';
import type { Contribution } from './rank-circle-model';

export function place(source: Contribution, key: string) {
  const entry = source.positions.get(key);
  return entry === null ? m.rank_challenge_ambiguous() : position(source.board, entry, false, source.answer);
}

export function reason(source: Contribution, key: string) {
  const entry = source.positions.get(key);
  return entry ? source.answer?.reasons.get(entry.item.key) : undefined;
}

type Roster = {
  roster: Contribution['positions'];
  name: (item: BoardItem) => string;
};

export function OutsideChoices({ source, roster, name }: Roster & { source: Contribution }) {
  const outside = source.board.items.filter((item) => !roster.has(identity(item)));
  if (!outside.length) return null;
  return (
    <NativeDisclosure label={m.rank_circle_outside({ count: outside.length })}>
      <ul>
        {outside.map((item) => (
          <li key={item.key}>
            <bdi>{name(item)}</bdi>
          </li>
        ))}
      </ul>
    </NativeDisclosure>
  );
}

const cell = 'px-1 py-2 text-start whitespace-normal wrap-anywhere sm:px-3';

export function ReplacementReview({
  current,
  incoming,
  roster,
  name,
  opener,
  cancel,
  apply,
}: Roster & {
  current: Contribution;
  incoming: Contribution;
  opener: RefObject<HTMLButtonElement | null>;
  cancel: () => void;
  apply: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Use the same evidence as the pair view. Fresh download keys do not identify a voter or a choice.
  const changes = [...roster].flatMap(([key, entry]) => {
    if (!entry) return [];
    const before = place(current, key);
    const after = place(incoming, key);
    const previous = reason(current, key);
    const next = reason(incoming, key);
    if (before === after && previous === next) return [];
    return [{ key, title: name(entry.item), before, after, previous, next }];
  });
  const number = current.id;
  const changed = m.rank_circle_changes({ count: changes.length });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <DialogContent
        className="grid-cols-1 gap-4 p-4 wrap-anywhere sm:max-w-xl sm:p-6 [&>[data-slot=table-container]]:overflow-visible"
        initialFocus={heading}
        finalFocus={opener}
      >
        <DialogHeader>
          <DialogTitle ref={heading} tabIndex={-1} className="outline-none">
            {m.rank_circle_review({ number })}
          </DialogTitle>
          <DialogDescription className="grid gap-1">
            <span>
              {m.rank_circle_current()} · <bdi>{current.filename}</bdi>
            </span>
            <span>
              {m.rank_circle_incoming()} · <bdi>{incoming.filename}</bdi>
            </span>
            {!current.included ? <strong>{m.rank_circle_excluded()}</strong> : null}
          </DialogDescription>
        </DialogHeader>
        {changes.length ? (
          <Table className="table-fixed tabular-nums" aria-label={changed}>
            <TableHeader className="sticky -top-4 z-10 bg-popover sm:-top-6">
              <TableRow>
                <TableHead className={cell + ' w-[44%]'}>{changed}</TableHead>
                <TableHead className={cell}>{m.rank_circle_current()}</TableHead>
                <TableHead className={cell}>{m.rank_circle_incoming()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {changes.map(({ key, title, before, after, previous, next }) => (
                <TableRow key={key}>
                  <TableCell className={cell}>
                    <bdi>{title}</bdi>
                  </TableCell>
                  <TableCell className={cell}>
                    {before}
                    {previous ? <bdi className="block text-muted-foreground">{previous}</bdi> : null}
                  </TableCell>
                  <TableCell className={cell}>
                    {after}
                    {next ? <bdi className="block text-muted-foreground">{next}</bdi> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p>{m.rank_circle_unchanged()}</p>
        )}
        <OutsideChoices source={incoming} roster={roster} name={name} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="ui-control" onClick={cancel}>
            {m.action_cancel()}
          </Button>
          <Button type="button" className="ui-control" onClick={apply}>
            {m.rank_circle_confirm({ number })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
