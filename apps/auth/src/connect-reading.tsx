import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { AuthIdentifier } from './auth-identifier';
import { authLinkClass } from './button';
import { connectClaimMessages } from './connect-claim-messages';
import type { ConnectReview } from './connect-review';
import { m } from './paraglide/messages.js';

export function ReadingDetails({
  review,
  stepUpHref,
  busy,
}: {
  review: ConnectReview;
  stepUpHref: string | undefined;
  busy: boolean;
}) {
  const t = connectClaimMessages();
  const {
    reading,
    claims: { reading_status: preview },
  } = review;
  if (!reading) return null;
  return (
    <div className="grid gap-2">
      {preview ? (
        <div className="grid gap-0.5 rounded-lg bg-muted/50 p-3">
          <span className="text-xs text-muted-foreground">{t.localTitle}</span>
          <bdi className="select-all whitespace-pre-wrap font-semibold">{preview.title}</bdi>
        </div>
      ) : null}
      {preview ? (
        <>
          <div className="flex flex-wrap items-center gap-x-2">
            <span>{preview.subject_type === 'schema:Book' ? t.book : t.edition}</span>
            <span aria-hidden="true">·</span>
            <span>{t.readingState}</span>
            <bdi className="select-all whitespace-pre-wrap font-medium">{preview.state}</bdi>
          </div>
          <details key={reading.subject_id}>
            <NativeDisclosureSummary className="auth-disclosure">{t.sharedValues}</NativeDisclosureSummary>
            <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
              <dt className="text-muted-foreground">{t.subjectId}</dt>
              <dd>
                <AuthIdentifier full value={reading.subject_id} label={t.subjectId} />
              </dd>
              <dt className="text-muted-foreground">{t.subjectType}</dt>
              <dd>
                <code dir="ltr" className="select-all text-xs">
                  {preview.subject_type}
                </code>
              </dd>
            </dl>
          </details>
        </>
      ) : (
        <AuthIdentifier value={reading.subject_id} label={t.subjectId} />
      )}
      <p>{t.snapshot}</p>
      {reading.step_up && stepUpHref ? (
        <>
          <p>{t.verifyHelp}</p>
          {!busy ? (
            <a href={stepUpHref} className={authLinkClass('outline', 'w-fit')} referrerPolicy="no-referrer">
              {t.verifyPreview}
            </a>
          ) : null}
        </>
      ) : !preview ? (
        <p className="text-muted-foreground">{m.auth_consent_not_available()}</p>
      ) : null}
    </div>
  );
}
