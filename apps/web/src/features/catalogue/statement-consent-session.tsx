import { websiteSignInHref } from '../../session/return-target';
import { csrfHeaders } from '../../session/browser-state';
import { useSession } from '../../session/query';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { editorRequest } from './editor-request';
import { SubjectEditHeading } from './subject-edit-layout';
import type { ConsentAddress } from './statement-consent';
import { readConsent, changeConsent, refreshConsentPublic } from './statement-consent-actions';
import { StatementConsentPage } from './statement-consent-view';

export function StatementConsentSession({
  address,
  label,
  locale,
}: {
  address: ConsentAddress;
  label: string;
  locale: string;
}) {
  const { id, property, candidate } = address;
  const visitKey = JSON.stringify([address, locale]);
  const editorWork = useCatalogueLifetime(visitKey);
  const { state } = useSession();
  const href = subjectHref({ id, label }, locale).href;
  const query = new URLSearchParams({ property, candidate, ...address.slot });
  if (state === 'unknown')
    return (
      <p role="status" className="p-6">
        {m.candidate_loading()}
      </p>
    );
  if (state !== 'signed-in')
    return (
      <article className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6">
        <SubjectEditHeading title={m.statement_consent_title()} identity={{ href, label: label || m.sources_back() }}>
          <p>{m.statement_consent_intro()}</p>
        </SubjectEditHeading>
        {state === 'signed-out' ? (
          <a
            className="inline-flex ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            href={websiteSignInHref(`${href}/statement-consent?${query}`)}
          >
            {m.account_sign_in()}
          </a>
        ) : (
          <p role="status">{m.statement_consent_unavailable()}</p>
        )}
      </article>
    );
  return (
    <StatementConsentPage
      key={visitKey}
      publicLabel={label}
      address={address}
      locale={locale}
      transport={{
        read: (cursor, session) =>
          readConsent({ data: editorRequest({ ...address, cursor, session }, editorWork), headers: csrfHeaders() }),
        change: (data) => changeConsent({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        public: (session, terminal) =>
          refreshConsentPublic({
            data: editorRequest({ ...address, session, terminal }, editorWork),
            headers: csrfHeaders(),
          }),
      }}
    />
  );
}
