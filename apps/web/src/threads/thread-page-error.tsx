import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { threadLocation } from './thread-href';

const postIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ThreadPageError({
  threadId,
  sort,
  post,
  placeReturn,
  pollReturn,
  subjectReturn,
}: {
  threadId: string;
  sort?: 'new' | undefined;
  post?: string | undefined;
  placeReturn?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  const locale = getLocale();
  const thread = { id: threadId };
  // Resolve the post again under current access without replaying a cursor or history command.
  const retry =
    post && postIdPattern.test(post)
      ? threadLocation(locale, thread, undefined, post, undefined, placeReturn, pollReturn, subjectReturn, sort)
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
