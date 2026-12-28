import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { MessagingReturn } from './window';

export function MessagingWindowReturn({
  actions,
  disabled,
}: {
  actions: MessagingReturn;
  disabled?: boolean | undefined;
}) {
  return (
    <>
      {actions.newer && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm"
          disabled={disabled}
          focusableWhenDisabled
          onClick={actions.newer}
        >
          {m.messaging_newer_page()}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="ui-control-sm"
        disabled={disabled}
        focusableWhenDisabled
        onClick={actions.latest}
      >
        {m.messaging_back_latest()}
      </Button>
    </>
  );
}
