import { useId, type MouseEvent, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MediaImage } from '@rezics/ui/media-image';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { UnavailableProductLink, useLocalProductPath } from '../../shell/path-link';
import { initials } from '@rezics/ui/avatar-initials';
import type {
  MyRealmsCurrentActionName,
  MyRealmsCurrentAdvice,
  MyRealmsCurrentController,
  MyRealmsCurrentRow,
} from './contract';

const entryLinkClass = 'ui-control';

function AdviceStatus({ action, advice }: { action: MyRealmsCurrentActionName; advice: MyRealmsCurrentAdvice }) {
  if (advice.state === 'available') return null;
  const label = action === 'enter' ? m.my_realms_open() : action === 'manage' ? m.my_realms_manage() : m.realm_leave();
  return (
    <p className="text-sm text-muted-foreground" data-action-state={advice.state}>
      {advice.state === 'prohibited'
        ? m.my_realms_action_prohibited({ action: label })
        : advice.reason === 'last_explicit_holder'
          ? m.my_realms_leave_owner()
          : m.my_realms_action_unavailable({ action: label })}
    </p>
  );
}

function Avatar({ row }: { row: MyRealmsCurrentRow }) {
  const avatar = row.current.avatar;
  return avatar.state === 'available' ? (
    <MediaImage
      media={avatar.value.id}
      width={avatar.value.width}
      height={avatar.value.height}
      placeholder={avatar.value.placeholder}
      variants={avatar.value.variants}
      src={({ media, format, width }) => coverSrc(media, format, width)}
      alt=""
      sizes="4rem"
      frame={1}
      className="size-14 shrink-0 overflow-hidden rounded-full sm:size-16"
    />
  ) : (
    <span
      aria-hidden="true"
      className="grid size-14 shrink-0 place-items-center rounded-full bg-muted text-lg font-semibold text-muted-foreground sm:size-16"
    >
      {initials(row.name)}
    </span>
  );
}

/** Current identity and each independent action come from the admitted inventory page. */
export function MyRealmsCurrentRowView({
  row,
  date,
  controller,
  onLeaveSelect,
  onOpen,
  reviewId,
  review,
}: {
  row: MyRealmsCurrentRow;
  date?: ReactNode;
  reviewId?: string | undefined;
  controller?: MyRealmsCurrentController | undefined;
  onOpen?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  onLeaveSelect?: ((trigger: HTMLButtonElement) => void) | undefined;
  review?: ReactNode | undefined;
}) {
  const headingId = useId();
  const localAuthorSearch = useLocalProductPath('/search/realm-author');
  const actions = row.current.actions;
  const banner = row.current.banner;
  const showAdvice =
    actions.manage.state === 'unavailable' || actions.leave.state !== 'available' || !controller?.ready;
  const selected = controller?.review?.row.realmId === row.realmId;
  return (
    <article
      aria-labelledby={headingId}
      className="min-w-0 [overflow-wrap:anywhere]"
      data-slot="my-realms-item"
      data-selected-leave={selected || undefined}
    >
      <div className="flex min-w-0 items-start gap-4">
        <Avatar row={row} />
        <header className="min-w-0 flex-1 space-y-1.5">
          <h2 id={headingId} dir="auto" className="text-lg leading-snug font-semibold">
            {actions.enter.state === 'available' ? (
              <Link
                to="/realms/$id"
                params={{ id: row.realmId }}
                className="rounded-sm underline decoration-border underline-offset-4 hover:decoration-current focus-visible:decoration-current"
                data-history-return-key={`${row.realmId}:enter`}
                onClick={onOpen}
              >
                {row.name}
              </Link>
            ) : (
              row.name
            )}
          </h2>
          {row.current.description ? (
            <p
              dir="auto"
              className={cn(
                'max-w-prose text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground',
                actions.enter.state === 'available' && 'line-clamp-3',
              )}
            >
              {row.current.description}
            </p>
          ) : null}
        </header>
      </div>
      <AdviceStatus action="enter" advice={actions.enter} />
      <footer className="flex min-w-0 flex-wrap items-start gap-x-2 gap-y-2 text-sm empty:hidden">
        {actions.enter.state === 'available' &&
          (localAuthorSearch ? (
            <Link
              to="/search/realm-author"
              search={{ realm: row.realmId, scope: 'self' }}
              preload={false}
              className={cn(buttonVariants({ variant: 'outline' }), entryLinkClass)}
              data-history-return-key={`${row.realmId}:contributions`}
              onClick={onOpen}
            >
              {m.my_realms_contributions()}
            </Link>
          ) : (
            <UnavailableProductLink>{m.my_realms_contributions()}</UnavailableProductLink>
          ))}
        {actions.manage.state === 'available' ? (
          <Link
            to="/realms/$id/members"
            params={{ id: row.realmId }}
            className={cn(buttonVariants({ variant: 'outline' }), entryLinkClass)}
            data-history-return-key={`${row.realmId}:manage`}
            onClick={onOpen}
          >
            {m.my_realms_manage()}
          </Link>
        ) : null}
        {date || showAdvice ? (
          <NativeDisclosure
            label={m.realm_membership_label()}
            className="grow basis-48 text-muted-foreground [&>summary]:min-h-11"
          >
            <div className="max-w-prose space-y-2">
              {date}
              {showAdvice && <AdviceStatus action="manage" advice={actions.manage} />}
              <AdviceStatus action="leave" advice={actions.leave} />
              {actions.leave.state === 'available' && !controller?.ready ? <p>{m.my_realms_read_only()}</p> : null}
            </div>
          </NativeDisclosure>
        ) : null}
        {actions.leave.state === 'available' && controller?.ready ? (
          <Button
            type="button"
            variant="ghost"
            aria-expanded={Boolean(selected)}
            aria-controls={selected ? reviewId : undefined}
            className="ui-control text-muted-foreground"
            onClick={(event) => {
              onLeaveSelect?.(event.currentTarget);
              controller.select(row);
            }}
          >
            {m.realm_leave()}
          </Button>
        ) : null}
        {review}
      </footer>
      {banner.state === 'available' ? (
        <MediaImage
          media={banner.value.id}
          width={banner.value.width}
          height={banner.value.height}
          placeholder={banner.value.placeholder}
          variants={banner.value.variants}
          src={({ media, format, width }) => coverSrc(media, format, width)}
          alt=""
          sizes="(min-width: 768px) 48rem, 100vw"
          frame={6}
          className="max-h-28 overflow-hidden rounded-lg"
        />
      ) : null}
    </article>
  );
}
