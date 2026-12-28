import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { CircleHelp } from 'lucide-react';
import { type ComponentProps, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { fullDateTime, timeText } from './byline-time';
import { exactRevisionHref } from './exact-revision-href';
import { RevisionArticle } from './exact-revision-view';
import { PostHistory } from './post-history';

type Props = Omit<ComponentProps<typeof RevisionArticle>, 'renderTools' | 'inlineOutline'> & {
  headingLevel: 2 | 3;
  placement: { kind: 'about'; title: string } | { kind: 'review-summary' };
};

/** Keep the disclosure inside the reading visit so a replacement retires its tools. */
export function SubjectPostArticle({ headingLevel, placement, ...article }: Props) {
  return (
    <article
      data-slot={placement.kind === 'about' ? 'about-post' : 'review-summary-post'}
      className="post-reading-frame w-full min-w-0 wrap-anywhere"
    >
      <RevisionArticle
        {...article}
        inlineOutline={placement.kind === 'about'}
        renderTools={(tools) => (
          <ArticleHeader {...article} headingLevel={headingLevel} placement={placement}>
            {tools}
          </ArticleHeader>
        )}
      />
    </article>
  );
}

function ArticleHeader({
  headingLevel,
  placement,
  page,
  identity,
  readingIdentity,
  children,
}: Props & { children: ReactNode }) {
  const locale = getLocale();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const date = page.revision.revisedAt ?? page.revision.createdAt;
  const label = m.conversation_post_details();
  return (
    <header dir="auto">
      <div className="flex items-center gap-1">
        <Heading className={placement.kind === 'review-summary' ? 'text-base font-semibold' : 'text-2xl font-semibold'}>
          {placement.kind === 'about' ? placement.title : m.subject_review_editorial()}
        </Heading>
        <Dialog>
          <DialogTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                title={label}
                className="ui-touch-target text-muted-foreground aria-expanded:bg-muted"
              />
            }
          >
            <CircleHelp aria-hidden />
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
            <DialogTitle className="pe-8">{label}</DialogTitle>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b pb-2 text-sm">
              <div className="flex basis-full flex-wrap gap-x-3 text-xs text-muted-foreground">
                <time dateTime={date} title={fullDateTime(date, locale)}>
                  {timeText(date, page.now, locale)}
                </time>
                <span>
                  {m.thread_history_licence()} {page.revision.licence}
                </span>
              </div>
              <a
                className="inline-flex ui-control items-center text-primary underline-offset-4 underline focus-visible:outline-2 focus-visible:outline-ring"
                href={exactRevisionHref(identity, locale)}
              >
                {m.subject_review_summary_post()}
              </a>
              {placement.kind === 'review-summary' && (
                <PostHistory postId={identity.postId} threadId={page.thread.id} exposure={readingIdentity} />
              )}
              {children}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </header>
  );
}
