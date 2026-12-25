import { useId, type ReactNode } from 'react';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { Info } from 'lucide-react';
import { followingVisual } from './visual';
import type { FollowingRow } from './presentation';
import { followingDestinationClick, type FollowingReturnFrontier } from './return-context';

/** Presentation only: the page retains the single removal owner and selected-read lifetime. */
export function FollowingReadingRow({
  row,
  selected,
  suspended,
  disabled,
  canReadCollection,
  current,
  frontier,
  inspect,
  controls,
}: {
  row: FollowingRow;
  selected: boolean;
  suspended: boolean;
  disabled: boolean;
  canReadCollection: boolean;
  current: () => boolean;
  frontier: FollowingReturnFrontier | null;
  inspect: (trigger: HTMLButtonElement) => void;
  controls: ReactNode;
}) {
  const { follow, title, actionTitle, kind, destination } = row;
  const kindId = useId();
  const collectionWithdrawn = destination?.kind === 'collection' && !canReadCollection;
  const href = suspended || collectionWithdrawn ? undefined : destination?.href;
  const admission = suspended
    ? null
    : collectionWithdrawn
      ? m.following_reading_collection_withdrawn()
      : !follow.target
        ? m.following_reading_identity_unavailable()
        : !href
          ? m.following_reading_no_destination()
          : null;

  return (
    <ContentItem
      data-follow-target={follow.targetId || undefined}
      data-follow-target-type={follow.targetType}
      data-following-selected={selected || undefined}
      className={`scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] items-center px-1 sm:px-3 focus-within:bg-muted/50 ${selected ? 'bg-muted/60' : ''}`}
      title={title.text}
      {...(actionTitle !== title.text ? { primaryLinkLabel: actionTitle } : {})}
      {...(title.lang ? { titleLang: title.lang } : {})}
      {...(href ? { href } : {})}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('a'))
          followingDestinationClick(event, current, frontier);
      }}
      visual={<div className="flex w-12 justify-center">{followingVisual(follow)}</div>}
      railPlacement="beside"
      metadata={
        <>
          <Button
            data-following-inspect=""
            size="sm"
            title={m.following_reading_inspect()}
            className="-my-1 h-auto min-h-8 gap-1 px-0 text-inherit hover:underline"
            variant={selected ? 'secondary' : 'ghost'}
            disabled={disabled}
            aria-disabled={suspended || undefined}
            aria-expanded={selected}
            aria-describedby={row.handle ? undefined : kindId}
            aria-controls={selected ? 'following-inspection' : undefined}
            aria-label={m.following_reading_inspect_target({ title: actionTitle })}
            onClick={(event) => inspect(event.currentTarget)}
          >
            {row.handle ? (
              <bdi className="whitespace-normal wrap-anywhere">{row.handle}</bdi>
            ) : (
              <span id={kindId} className="whitespace-normal">
                {kind}
              </span>
            )}
            <Info className="size-3.5" aria-hidden />
          </Button>
          {row.reference && <bdi className="font-mono wrap-anywhere">{row.reference}</bdi>}
          {follow.target &&
          !follow.target.accountKind &&
          !suspended &&
          (follow.reason === 'library' || follow.reason === 'membership') ? (
            <span>{row.reason}</span>
          ) : null}
        </>
      }
      preview={
        admission ? (
          <p data-following-admission="" className="text-muted-foreground">
            {admission}
          </p>
        ) : undefined
      }
      actions={controls}
    />
  );
}
