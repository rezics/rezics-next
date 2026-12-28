import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useOperation, useOperationAdmission } from '../../kernel/exposure';
import { SaveLinkIdentity } from '../../library/save-link-identity';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSession } from '../../session/query';
import { websiteAccountSwitchHref, websiteSignInHref, websiteSignUpHref } from '../../session/return-target';
import { readMenuIdentity } from '../../shell/account-menu-identity';
import { PageHeading } from '../../shell/page-heading';
import { RouteState } from '../../shell/route-state';
import { subjectHref } from '../../subject/subject-href';
import type { SubjectFrameData } from './subject-identity-frame';
import { SubjectLibraryLeaf } from './subject-library-leaf';

function EditionLibraryOwner({ viewer, review }: { viewer: string; review: string }) {
  const { data } = useQuery({
    queryKey: ['edition-library-owner', viewer],
    queryFn: () => readMenuIdentity(),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const owner = data?.id === viewer ? data : null;
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 border-y py-1 text-sm sm:py-2">
      <p className="flex min-w-0 flex-wrap items-baseline gap-2 wrap-anywhere">
        <span className="text-muted-foreground">{m.nav_library()}</span>
        {owner?.handle || owner?.name ? (
          <bdi className="font-medium">{owner.handle ? `@${owner.handle}` : owner.name}</bdi>
        ) : (
          <ResourceIdentifier value={viewer} />
        )}
      </p>
      <a
        className="ui-touch-target inline-flex items-center text-destination underline-offset-4 hover:underline"
        href={websiteAccountSwitchHref(review)}
      >
        {m.account_switch()}
      </a>
    </div>
  );
}

export function MissingSaveReview({ originalId }: { originalId?: string }) {
  const session = useSession();
  const canList = useOperation('library_entry.list');
  const library = session.state === 'signed-in' && canList && (
    <a
      className="ui-touch-target inline-flex items-center justify-center text-sm text-destination underline underline-offset-4"
      href={`/${getLocale()}/library`}
    >
      {m.library_history_open_library()}
    </a>
  );
  if (originalId) {
    return (
      <section aria-labelledby="save-title" className="mx-auto grid w-full max-w-lg gap-5 py-6 sm:py-12">
        <PageHeading id="save-title">{m.library_review_changed()}</PageHeading>
        <p>{m.library_review_changed_hint()}</p>
        <a className={buttonVariants({ className: 'ui-control' })} href={`/${getLocale()}/subjects/${originalId}`}>
          {m.library_review_view_current()}
        </a>
        {library}
      </section>
    );
  }
  return (
    <RouteState
      kind="missing"
      heading={m.save_to_rezics_unavailable()}
      message={m.library_review_missing()}
      recovery={library}
    />
  );
}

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
  const edition = frame.type === 'bf:Instance';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!edition) return;
    const active = document.activeElement;
    if (active === document.body || active === document.getElementById('main-content'))
      heading.current?.focus({ preventScroll: true });
  }, [edition]);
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
      <PageHeading id="save-title" ref={heading} tabIndex={-1}>
        {edition ? m.library_subject_entry() : m.save_to_rezics_title()}
      </PageHeading>
      <SaveLinkIdentity frame={frame} typeLabel={typeLabel} facts={facts} locale={locale} {...(!edition && { href })} />
      {edition && session.state === 'signed-in' && session.subject ? (
        <EditionLibraryOwner viewer={session.subject} review={review} />
      ) : !edition || session.state === 'signed-out' ? (
        <p className="text-sm text-muted-foreground">
          {edition ? m.library_edition_guest_hint() : m.save_to_rezics_privacy()}
        </p>
      ) : null}
      {session.state === 'signed-out' ? (
        <div className="grid gap-3">
          <a className={buttonVariants({ className: 'ui-control' })} href={websiteSignInHref(review)}>
            {m.account_sign_in()}
          </a>
          {edition && (
            <a
              className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
              href={websiteSignUpHref(review)}
            >
              {m.account_action_create_account()}
            </a>
          )}
        </div>
      ) : loading ? (
        <p role="status">{m.save_to_rezics_loading()}</p>
      ) : available ? (
        <SubjectLibraryLeaf frame={frame} locale={locale} session={session} saveOnly />
      ) : (
        <p role="alert">
          {edition ? m.library_edition_unverified() : m.save_to_rezics_unavailable()}{' '}
          <a href={review} className="underline underline-offset-4">
            {m.library_follow_retry()}
          </a>
        </p>
      )}
      {edition && (
        <a
          className="ui-touch-target inline-flex items-center justify-center text-sm text-destination underline-offset-4 hover:underline"
          href={href}
        >
          {m.library_edition_return()}
        </a>
      )}
    </section>
  );
}
