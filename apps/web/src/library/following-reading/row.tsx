import type { ReactNode } from 'react';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { SidebarItemActions } from '../../shell/sidebar-controls';
import { SubjectCover } from '../subject-row';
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
  const { follow, title, actionTitle, targetKind, kind, destination } = row;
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
      className={`scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] px-1 sm:px-3 ${selected ? 'bg-muted/60' : ''}`}
      title={title.text}
      {...(actionTitle !== title.text ? { primaryLinkLabel: actionTitle } : {})}
      {...(title.lang ? { titleLang: title.lang } : {})}
      {...(href ? { href } : {})}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('a'))
          followingDestinationClick(event, current, frontier);
      }}
      visual={follow.target?.cover ? <SubjectCover subject={follow.target} ratio="2:3" /> : undefined}
      metadata={
        <>
          <span className="font-medium text-foreground/80">{targetKind}</span>
          {row.handle && <bdi className="wrap-anywhere">{row.handle}</bdi>}
          {row.reference && <bdi className="font-mono wrap-anywhere">{row.reference}</bdi>}
          {kind !== targetKind ? <span>{kind}</span> : null}
          {follow.target && !suspended && (follow.reason === 'library' || follow.reason === 'membership') ? (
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
      actions={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {controls}
          {href &&
          !disabled &&
          follow.target &&
          follow.target.id === follow.targetId &&
          follow.targetType !== 'realm_category' ? (
            <SidebarItemActions kind={follow.target.accountKind ?? follow.targetType} id={follow.targetId} />
          ) : null}
          <Button
            data-following-inspect=""
            className="ui-control max-w-full whitespace-normal"
            variant={selected ? 'secondary' : 'ghost'}
            disabled={disabled}
            aria-disabled={suspended || undefined}
            aria-expanded={selected}
            aria-controls={selected ? 'following-inspection' : undefined}
            aria-label={m.following_reading_inspect_target({ title: actionTitle })}
            onClick={(event) => inspect(event.currentTarget)}
          >
            {m.following_reading_inspect()}
          </Button>
        </div>
      }
    />
  );
}
