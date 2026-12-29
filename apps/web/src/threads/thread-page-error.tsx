import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { websiteSignInHref } from '../session/return-target';
import { isThreadCredentialChallenge } from './thread-page-errors';
import { threadLocation } from './thread-href';

const postIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A new sign-in can belong to another reader. Resolve the title and position again by ID. */
export function threadSignInRecovery(
  error: unknown,
  id: string,
  post?: string,
  sort?: 'new',
  board?: string,
  video?: string,
) {
  if (!isThreadCredentialChallenge(error)) return null;
  const target = post && postIdPattern.test(post) ? post : undefined;
  const path = threadLocation(
    getLocale(),
    { id },
    undefined,
    target,
    undefined,
    undefined,
    undefined,
    undefined,
    sort,
    board,
    video,
  );
  return (
    <a
      className="ui-control inline-flex items-center font-medium text-foreground underline underline-offset-4"
      href={websiteSignInHref(path)}
    >
      {m.lifecycle_signed_out()}
    </a>
  );
}

/** The requested fragment has no focus target. Do not substitute another post. */
export function UnavailableInboxPost({
  back,
  title,
  opening,
}: {
  back: ReactNode;
  title: string;
  opening?: { href: string; isCurrent: () => boolean } | undefined;
}) {
  const status = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const target = heading.current;
    if (!target) return;
    const active = target.ownerDocument.activeElement;
    if (active === target.ownerDocument.body || active === target.closest('main#main-content')) target.focus();
  }, [opening?.href]);
  return (
    <section className="mx-auto max-w-3xl space-y-3 p-4">
      <PageHeading
        ref={heading}
        tabIndex={-1}
        aria-describedby={opening ? status : undefined}
        className="w-fit text-2xl sm:text-3xl"
      >
        {title}
      </PageHeading>
      {opening ? (
        <p id={status} role="status">
          {m.thread_post_notice_unavailable()}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {back}
        {opening ? (
          <a
            className="ui-control inline-flex items-center font-medium underline underline-offset-4"
            href={opening.href}
            onClick={(event) => {
              if (!opening.isCurrent()) event.preventDefault();
            }}
          >
            {m.thread_reading_position_restart()}
          </a>
        ) : null}
      </div>
    </section>
  );
}

export function ThreadPageError({
  threadId,
  sort,
  post,
  board,
  video,
  placeReturn,
  pollReturn,
  subjectReturn,
}: {
  threadId: string;
  sort?: 'new' | undefined;
  post?: string | undefined;
  board?: string | undefined;
  video?: string | undefined;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  const locale = getLocale();
  const thread = { id: threadId };
  // Resolve the post again under current access without replaying a cursor or history command.
  const retry =
    post && postIdPattern.test(post)
      ? threadLocation(
          locale,
          thread,
          undefined,
          post,
          undefined,
          placeReturn,
          pollReturn,
          subjectReturn,
          sort,
          board,
          video,
        )
      : undefined;
  const className = 'ui-control';
  return (
    <section className="min-w-0 space-y-4 p-4" role="alert">
      <h1>{m.error_heading()}</h1>
      <p>{m.thread_page_invalid_cursor()}</p>
      <div className="flex flex-wrap gap-2">
        <a
          className={buttonVariants({ variant: 'outline', className })}
          href={threadLocation(
            locale,
            thread,
            undefined,
            undefined,
            undefined,
            placeReturn,
            pollReturn,
            subjectReturn,
            sort,
          )}
        >
          {m.thread_page_restart()}
        </a>
        {retry ? (
          <a className={buttonVariants({ variant: 'outline', className })} href={retry}>
            {m.thread_write_retry()}
          </a>
        ) : null}
      </div>
    </section>
  );
}
