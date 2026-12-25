import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Check, Eye } from 'lucide-react';
import { useRef } from 'react';
import type { FollowActionPresentation } from '../library/follow-control';
import { FollowTargetControl } from '../library/follow-target-control';
import { m } from '../paraglide/messages.js';
import { ResourceMoreActions } from '../report/content-actions';

function ZoneFollow({ entry, following, visibility, openOptions }: FollowActionPresentation) {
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
    <Button
      type="button"
      variant="outline"
      className="ui-control min-w-0 shrink whitespace-normal wrap-anywhere"
      {...secondary}
      aria-keyshortcuts={options ? 'Shift+F10' : undefined}
      disabled={entry.disabled}
      focusableWhenDisabled
      aria-description={!following && options && entry.label !== m.library_follow() ? entry.label : undefined}
      aria-haspopup={manage ? 'dialog' : undefined}
      onClick={(event) => (manage ? openOptions?.(event.currentTarget) : entry.onSelect())}
    >
      {manage ? (
        <>
          <Check aria-hidden />
          {m.library_following()}
        </>
      ) : options ? (
        m.library_follow()
      ) : (
        entry.label
      )}
    </Button>
  );
}

export function ZoneHeaderActions({
  zoneId,
  name,
  shareHref,
  shareTitle = name,
  visibility,
  followTargetId,
}: {
  zoneId: string;
  name: string;
  shareHref: string | undefined;
  shareTitle?: string;
  visibility?: 'private' | 'public' | 'unlisted';
  followTargetId?: string | undefined;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const audience =
    visibility === 'private'
      ? m.zones_owner_private()
      : visibility === 'unlisted'
        ? m.zones_owner_unlisted()
        : undefined;
  const resource = {
    target: { kind: 'zone' as const, id: zoneId },
    ...(shareHref ? { canonicalHref: shareHref, shareTitle } : { showCopyLink: false }),
    contentTitle: audience ? [shareTitle, audience].join(' · ') : shareTitle === name ? undefined : shareTitle,
  };
  if (!followTargetId) return <ResourceMoreActions {...resource} />;
  return (
    <FollowTargetControl
      targetId={followTargetId}
      panelTarget={name}
      renderAction={(action) => {
        const { visibility, openOptions } = action;
        return (
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
            <ZoneFollow {...action} />
            <ResourceMoreActions
              {...resource}
              triggerRef={opener}
              extraEntries={
                visibility?.type === 'item'
                  ? [{ ...visibility, icon: <Eye />, onSelect: () => openOptions?.(opener.current ?? undefined) }]
                  : []
              }
            />
          </div>
        );
      }}
    />
  );
}
