import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Check, ChevronDown } from 'lucide-react';
import type { FollowActionPresentation } from '../library/follow-control';
import { FollowTargetControl } from '../library/follow-target-control';
import { m } from '../paraglide/messages.js';

function ZoneFollowActions({ entry, following, visibility, openOptions }: FollowActionPresentation) {
  const options = visibility?.type === 'item' ? visibility : null;
  const secondary = useSecondaryAction((button) => openOptions?.(button), !options || options.disabled);
  if (entry?.type === 'link')
    return (
      <a className={buttonVariants({ variant: 'outline', className: 'ui-control' })} href={entry.href}>
        {entry.label}
      </a>
    );
  if (entry?.type !== 'item') return following ? <span role="status">{m.library_following()}</span> : null;
  const manage = following && options;
  return (
    <div className="inline-flex min-w-0 items-center">
      <Button
        type="button"
        variant="outline"
        className={
          options && !following
            ? 'ui-control min-w-0 shrink rounded-e-none border-e-0 whitespace-normal wrap-anywhere'
            : 'ui-control min-w-0 shrink whitespace-normal wrap-anywhere'
        }
        {...secondary}
        aria-keyshortcuts={options ? 'Shift+F10' : undefined}
        disabled={entry.disabled}
        aria-haspopup={manage ? 'dialog' : undefined}
        onClick={(event) => (manage ? openOptions?.(event.currentTarget) : entry.onSelect())}
      >
        {manage ? (
          <>
            <Check aria-hidden />
            {m.library_following()}
          </>
        ) : (
          entry.label
        )}
      </Button>
      {options && !following && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="ui-control rounded-s-none"
          aria-haspopup="dialog"
          aria-label={options.label}
          title={options.label}
          disabled={options.disabled}
          onClick={(event) => openOptions?.(event.currentTarget)}
        >
          <ChevronDown aria-hidden />
        </Button>
      )}
    </div>
  );
}

export function ZoneFollow({ targetId, panelTarget }: { targetId: string; panelTarget: string }) {
  return (
    <FollowTargetControl
      targetId={targetId}
      panelTarget={panelTarget}
      renderAction={(action) => <ZoneFollowActions {...action} />}
    />
  );
}
