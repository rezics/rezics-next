import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Cover, sharedRatio } from '@rezics/ui/cover';
import { ContentItem } from '@rezics/ui/content-item';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { subjectTitle, type ThreadSubject } from './subjects';
import { subjectHref, subjectViewHref } from '../subject/subject-href';
import { questionListReturn } from './publication-return';

/** The subjects a thread is attached to, each as its cover frame and title linked to its page. */
export function ThreadSubjects({
  subjects,
  realm,
  placeReturn,
  review = false,
  subjectReturn,
}: {
  subjects: readonly ThreadSubject[];
  realm?: string | undefined;
  placeReturn?: string | undefined;
  review?: boolean;
  /** The header has already admitted this address against the thread and current locale. */
  subjectReturn?: string | undefined;
}) {
  if (subjects.length === 0) return null;
  const locale = getLocale();
  const listing = questionListReturn(placeReturn, realm, locale);
  const search = new URLSearchParams({
    ...(realm ? { realm } : {}),
    ...(listing ? { placeReturn: listing } : {}),
  }).toString();
  const returnPath = subjectReturn?.split(/[?#]/u, 1)[0];
  const titled = subjects.map((subject) => {
    const title = subjectTitle(subject, locale) ?? m.threads_untitled();
    const target = { id: subject.id, label: title };
    const origin = returnPath?.startsWith(`/${locale}/subjects/${encodeURIComponent(subject.id)}/`)
      ? subjectReturn
      : undefined;
    return {
      ...subject,
      origin,
      title,
      href: (review && origin) || subjectHref(target, locale).href,
      questionsHref: subjectViewHref(target, locale, 'questions', search),
    };
  });
  const ratio = sharedRatio(titled);
  const labels = {
    withheld: m.thread_cover_withheld(),
    reveal: m.thread_cover_reveal(),
    credit: m.thread_cover_credit(),
    via: m.thread_cover_via(),
  };
  const list = (
    <ul
      aria-label={m.thread_subjects_heading()}
      className={
        titled.length === 1
          ? review
            ? 'w-full min-w-0'
            : 'min-w-0 max-w-full grow basis-56'
          : 'grid w-full min-w-0 gap-x-4 sm:grid-cols-2'
      }
    >
      {titled.map((subject) => (
        <ContentItem
          key={subject.id}
          title={subject.title}
          href={subject.href}
          {...(review && subject.origin ? { primaryLinkDataSlot: 'thread-subject-return' } : {})}
          metadata={
            review ? null : (
              <a
                href={subject.origin ?? subject.questionsHref}
                data-content-item-link={subject.origin ? 'thread-subject-return' : undefined}
                aria-description={subject.title}
                className="ui-control-sm inline-flex items-center rounded-sm text-primary underline-offset-4 hover:underline"
              >
                {subject.origin && !returnPath?.endsWith('/questions')
                  ? m.subject_discussion()
                  : m.thread_discussion_question_view()}
              </a>
            )
          }
          density="compact"
          className="min-h-11 max-w-full items-center gap-2 py-1 [overflow-wrap:anywhere] sm:gap-2 [&_[data-content-item-slot=metadata]]:mt-0"
          visual={
            <Cover
              cover={subject.cover}
              decorative
              labels={labels}
              ratio={ratio}
              size="xs"
              maxBlockSize={review ? 40 : 56}
              src={coverSrc}
              subject={subject}
            />
          }
        />
      ))}
    </ul>
  );
  return titled.length <= 4 ? (
    list
  ) : (
    <details className="min-w-0">
      <NativeDisclosureSummary className="cursor-pointer py-3 text-sm font-medium focus-visible:outline-ring">
        {m.thread_subjects_heading()} ({titled.length})
      </NativeDisclosureSummary>
      {list}
    </details>
  );
}
