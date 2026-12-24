import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useOperationAdmission } from '../../kernel/exposure';
import { SaveLinkIdentity } from '../../library/save-link-identity';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import type { SubjectFrameData } from './subject-frame-model';
import { SubjectLibraryLeaf } from './subject-library-leaf';

export function SubjectSaveReview({
  frame,
  typeLabel,
  facts,
}: {
  frame: SubjectFrameData;
  facts: string[];
  typeLabel: string | undefined;
}) {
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
      <SaveLinkIdentity frame={frame} typeLabel={typeLabel} facts={facts} locale={locale} href={href} />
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
    </section>
  );
}
