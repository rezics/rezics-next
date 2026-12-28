import { Button } from '@rezics/ui/shadcn/button';
import { GitCompare, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { ArchivePick, PickedTurn } from './archive-answer';
import { help, row } from './common';

export function pickNumber({ index, side }: PickedTurn) {
  return side ?? '#' + (index + 1);
}

export function pickLabel(pick: PickedTurn) {
  return pickNumber(pick) + ' · ' + m.conversation_message() + ' #' + (pick.turn + 1);
}

export type PickControl = {
  picks: ArchivePick[];
  choose: (turn: PickedTurn) => void;
};

export function PickButton({
  target,
  control,
  disabled,
}: {
  target: PickedTurn;
  control: PickControl;
  disabled: boolean;
}) {
  const { picks, choose } = control;
  const same = picks.find((pick) => pick.index === target.index);
  const selected = same?.turn === target.turn;
  if (!selected && (same || picks.length === 2)) return null;
  const label = selected ? m.condition_remove() : m.board_compare_action();
  return (
    <Button
      type="button"
      className="ui-control-sm shrink"
      size="sm"
      variant={selected ? 'secondary' : 'outline'}
      aria-label={label + ' · ' + pickLabel(target)}
      disabled={disabled}
      onClick={() => choose(target)}
    >
      {selected ? <X aria-hidden /> : <GitCompare aria-hidden />}
      {label}
    </Button>
  );
}

export function ArchivePicks({
  control,
  disabled,
  compare,
  returnTo,
}: {
  control: PickControl;
  disabled: boolean;
  compare: () => void;
  returnTo: (pick: ArchivePick) => void;
}) {
  const { picks, choose } = control;
  if (!picks.length) return null;
  return (
    <section className="grid min-w-0 gap-1 border-y py-2">
      <div className={row}>
        {picks.map((pick) => (
          <div key={pick.index} className="flex min-w-0 items-center">
            <Button
              type="button"
              variant="ghost"
              className="ui-control shrink"
              disabled={disabled}
              onClick={() => returnTo(pick)}
            >
              {pickLabel(pick)}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="ui-touch-target"
              size="icon"
              disabled={disabled}
              aria-label={m.condition_remove() + ' · ' + pickLabel(pick)}
              onClick={() => choose(pick)}
            >
              <X aria-hidden />
            </Button>
          </div>
        ))}
        {picks.length === 2 && (
          <Button type="button" disabled={disabled} onClick={compare}>
            {m.conversation_compare()}
          </Button>
        )}
      </div>
      {picks.length === 1 && (
        <p className={help} role="status">
          {m.conversation_pair_choose()}
        </p>
      )}
    </section>
  );
}
