import { Cover } from '@rezics/ui/cover';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon } from 'lucide-react';
import { useOperationAdmission } from '../../kernel/exposure';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { PageHeading } from '../../shell/page-heading';
import { defaultReader } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import type { SubjectFrameData } from './subject-frame-model';
import { SubjectLibraryLeaf } from './subject-library-leaf';

export function SubjectSaveReview({ frame, typeLabel }: { frame: SubjectFrameData; typeLabel: string | undefined }) {
  const locale = getLocale();
  const title = frame.title.text || m.subject_value_unlabelled();
  const { href } = subjectHref({ id: frame.id, label: title }, locale);
  const review = `${href}?slot=save`;
  const session = useSession();
  const read = useOperationAdmission('library_entry.get');
  const write = useOperationAdmission('library_entry.put');
  const loading =
    session.state === 'unknown' || (session.state === 'signed-in' && (read === 'unknown' || write === 'unknown'));

  const available =
    session.state === 'signed-in' &&
    session.subject &&
    session.csrfToken &&
    read === 'available' &&
    write === 'available';

  return (
    <section aria-labelledby="save-title" className="mx-auto grid w-full max-w-lg gap-5 py-6 sm:py-12">
      <PageHeading id="save-title">{m.save_to_rezics_title()}</PageHeading>
      <div className="flex min-w-0 items-center gap-4 border-y py-4">
        <Cover
          subject={coverSubject(frame.id, title, frame.summary ?? undefined, frame.type)}
          cover={coverOf(frame.summary ?? undefined)}
          size="sm"
          src={coverSrc}
          suitability={defaultReader.suitability}
          decorative
          ratio="5:7"
        />
        <div className="min-w-0 space-y-1 wrap-anywhere">
          <h2 lang={frame.title.lang} className="text-lg font-semibold">
            <a className="hover:underline underline-offset-4" href={href}>
              {title} <ChevronRightIcon className="inline size-4" aria-hidden />
            </a>
          </h2>
          {frame.original && <p lang={frame.original.lang}>{frame.original.text}</p>}
          <p className="text-sm text-muted-foreground">{[typeLabel, frame.date].filter(Boolean).join(' · ')}</p>
          <code className="text-xs text-muted-foreground">{frame.id}</code>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{m.save_to_rezics_privacy()}</p>
      {session.state === 'signed-out' ? (
        <a className={buttonVariants({ className: 'ui-control' })} href={websiteSignInHref(review)}>
          {m.account_sign_in()}
        </a>
      ) : loading ? (
        <p role="status">{m.save_to_rezics_loading()}</p>
      ) : available ? (
        <SubjectLibraryLeaf frame={frame} locale={locale} session={session} saveOnly />
      ) : (
        <p role="alert">
          {m.save_to_rezics_unavailable()}{' '}
          <a href={review} className="underline underline-offset-4">
            {m.library_follow_retry()}
          </a>
        </p>
      )}
      <a className="w-fit text-sm underline underline-offset-4" href={`/${locale}/search`}>
        {m.header_search_global()}
      </a>
    </section>
  );
}
