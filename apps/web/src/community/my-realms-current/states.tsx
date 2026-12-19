import { useId, type MouseEvent, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { MediaImage } from '@rezics/ui/media-image';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { initials } from '../../threads/initials';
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
          ? m.realm_leave_owner_required()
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
  const actions = row.current.actions;
  const banner = row.current.banner;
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
          <h2 id={headingId} className="text-lg leading-snug font-semibold">
            {row.name}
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
          {date}
        </header>
      </div>
      <div className="min-w-0 space-y-1">
        {actions.enter.state === 'available' || actions.manage.state === 'available' ? (
          <nav
            aria-label={row.name}
            className="flex min-w-0 flex-wrap gap-2"
          >
            {actions.enter.state === 'available' ? (
              <Link
                to="/realms/$id"
                params={{ id: row.realmId }}
                className={cn(buttonVariants({ variant: 'outline' }), entryLinkClass)}
                data-history-return-key={`${row.realmId}:enter`}
                onClick={onOpen}
              >
                {m.my_realms_open()}
              </Link>
            ) : null}
            {actions.manage.state === 'available' ? (
              <Link
                to="/realms/$id/members"
                params={{ id: row.realmId }}
                className={cn(buttonVariants({ variant: 'ghost' }), entryLinkClass)}
                data-history-return-key={`${row.realmId}:manage`}
                onClick={onOpen}
              >
                {m.my_realms_manage()}
              </Link>
            ) : null}
          </nav>
        ) : null}
        <AdviceStatus action="enter" advice={actions.enter} />
      </div>
      <footer className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-2 text-sm empty:hidden">
        {actions.manage.state !== 'available' || actions.leave.state !== 'available' ? (
          <NativeDisclosure label={m.realm_membership_label()} className="text-muted-foreground">
            <AdviceStatus action="manage" advice={actions.manage} />
            <AdviceStatus action="leave" advice={actions.leave} />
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
        ) : actions.leave.state === 'available' ? (
          <p className="text-sm text-muted-foreground">{m.my_realms_read_only()}</p>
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
