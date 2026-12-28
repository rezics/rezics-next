import { Button } from '@rezics/ui/shadcn/button';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';

export function OrderActions({
  locale,
  index,
  length,
  label,
  locked,
  removable = true,
  move,
  remove,
}: {
  locale: Locale;
  index: number;
  length: number;
  label: string;
  locked?: boolean;
  removable?: boolean;
  move: (index: number, to: number) => void;
  remove: (index: number) => void;
}) {
  const o = { locale };
  return (
    <>
      {(
        [
          [m.condition_languages_up({}, o), ArrowUp, index === 0, () => move(index, index - 1)],
          [m.condition_languages_down({}, o), ArrowDown, index === length - 1, () => move(index, index + 1)],
          [m.condition_languages_remove_action({}, o), Trash2, !removable, () => remove(index)],
        ] as const
      ).map(([action, Icon, disabled, run]) => (
        <Button
          key={action}
          type="button"
          variant="ghost"
          className="ui-touch-target"
          size="icon"
          title={action}
          aria-label={`${action} ${label}`}
          disabled={locked || disabled}
          onClick={run}
        >
          <Icon aria-hidden />
        </Button>
      ))}
    </>
  );
}
