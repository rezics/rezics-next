import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, Plus } from 'lucide-react';
import { m } from '../paraglide/messages.js';

export function ZoneFollowButton({
  following,
  label,
  disabled,
  onSelect,
  openOptions,
}: {
  following: boolean;
  label: string;
  disabled?: boolean | undefined;
  onSelect: () => void;
  openOptions?: ((source: HTMLButtonElement) => void) | undefined;
}) {
  const secondary = useSecondaryAction((source) => openOptions?.(source), disabled || !openOptions);
  return (
    <Button
      {...secondary}
      aria-keyshortcuts={openOptions ? 'Shift+F10' : undefined}
      type="button"
      variant="ghost"
      className="ui-control px-2 text-start"
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={onSelect}
    >
      {following ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
      <span className="min-w-0 wrap-anywhere">{following ? m.library_following() : label}</span>
    </Button>
  );
}
