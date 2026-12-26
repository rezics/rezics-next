import { AccountIdentifier } from './private-account';
import { developerClaims, type ConnectClaimPreview, type DeveloperClaim } from '@rezics/auth-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ArrowUpRight, Check } from 'lucide-react';
import { useId, useState } from 'react';
import { appDirectoryMessages } from './app-directory-messages';
import { AppPublisher } from './app-directory-publisher';
import { AuthActions, authFocusClass, AuthNotice, AuthTask, AuthTaskSection } from './auth-task-view';
import { AuthButton } from './button';
import { connectClaimMessages } from './connect-claim-messages';
import { ReadingDetails } from './connect-reading';
import type { ConnectReview } from './connect-review';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { sharingMessages } from './sharing-messages';

type Props = {
  review: ConnectReview;
  busy: boolean;
  login: string;
  stepUpHref?: string | undefined;
  decide: (allow: boolean, choices: DeveloperClaim[]) => void;
};

const linkClass = authFocusClass + ' inline-flex min-h-11 items-center gap-1 text-sm underline underline-offset-4';

function Details({ claim, claims }: { claim: 'profile' | 'email'; claims: ConnectClaimPreview }) {
  const t = connectClaimMessages();
  const { profile, email } = claims;
  if (claim === 'profile' && profile)
    return (
      <dl className="grid gap-x-3 gap-y-1 grid-cols-[fit-content(40%)_minmax(0,1fr)]">
        <dt className="text-muted-foreground">{t.name}</dt>
        <dd>
          <bdi className="select-all whitespace-pre-wrap">{profile.name ?? m.auth_consent_not_available()}</bdi>
        </dd>
        <dt className="text-muted-foreground">{m.auth_signup_handle()}</dt>
        <dd>
          <bdi dir="ltr" className="select-all">
            {profile.preferred_username ?? m.auth_consent_not_available()}
          </bdi>
        </dd>
      </dl>
    );
  if (claim === 'email' && email)
    return (
      <div className="flex flex-wrap items-center gap-2">
        <bdi dir="ltr" className="select-all">
          {email.email}
        </bdi>
        <Badge variant="secondary" className="h-auto">
          {email.email_verified ? t.verified : t.unverified}
        </Badge>
      </div>
    );
  return <p className="text-muted-foreground">{m.auth_consent_not_available()}</p>;
}

/** Selection lives only for this reviewed account, client and request. */
export function ConnectApproval({ review, busy, login, stepUpHref, decide }: Props) {
  const locale = useInterfaceLocale();
  const t = connectClaimMessages(locale);
  const labels = appDirectoryMessages(locale);
  const titles: Record<DeveloperClaim, string> = {
    profile: t.profile,
    email: m.auth_login_email(),
    reading_status: sharingMessages(locale).reading_status,
  };
  const { publication, claims } = review;
  const id = useId();
  const [checked, setChecked] = useState<Partial<Record<DeveloperClaim, boolean>>>({});
  const requested = developerClaims.filter((claim) => Object.hasOwn(claims, claim));
  const choices = requested.filter((claim) => claims[claim] && checked[claim]);

  return (
    <AuthTask aria-busy={busy}>
      <AuthTaskSection className="gap-1">
        <span className="text-sm text-muted-foreground">{m.auth_consent_request()}</span>
        <h2>
          <span className="text-xl font-semibold">
            <bdi className="wrap-anywhere">{review.name}</bdi>
          </span>
        </h2>
        <AppPublisher organization={review.organization} locale={locale} />
        <bdi dir="ltr" className="wrap-anywhere text-sm font-semibold">
          {new URL(review.redirect_uri).origin}
        </bdi>
        {publication ? (
          <div className="flex flex-wrap gap-x-4">
            {(['homepage', 'privacy', 'support'] as const).map((key) => (
              <a
                key={key}
                className={linkClass}
                href={publication[key]}
                referrerPolicy="no-referrer"
                rel="noopener noreferrer"
                target="_blank"
              >
                {labels[key]}
                <ArrowUpRight aria-hidden="true" size={14} />
              </a>
            ))}
          </div>
        ) : null}
        {review.testing ? (
          <p className="text-sm font-medium">{review.organization ? t.organizationTest : t.test}</p>
        ) : null}
      </AuthTaskSection>

      <AuthNotice className="gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-muted-foreground">{m.auth_account_identity_heading()}</span>
          <bdi dir="ltr" className="font-semibold">
            {review.email ?? <AccountIdentifier accountId={review.account_id} />}
          </bdi>
          {!busy ? (
            <a referrerPolicy="no-referrer" href={login + '&prompt=select_account'} className={linkClass}>
              {m.auth_login_switch_account()}
            </a>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{m.auth_home_sign_in()}</span>
          <Badge variant="outline" className="h-auto">
            {review.connected ? m.auth_consent_already_granted() : m.auth_consent_new()}
          </Badge>
        </div>
        <p>{t.identity}</p>
        {!requested.length ? <p>{t.plain}</p> : null}
      </AuthNotice>

      {requested.length ? (
        <fieldset disabled={busy} className="grid min-w-0 gap-3" aria-describedby={id + '-terms'}>
          <legend className="pb-1 font-semibold">{t.optional}</legend>
          <div id={id + '-terms'} className="grid gap-1 text-sm/relaxed">
            <p>{t.risk}</p>
            <p>{t.access}</p>
          </div>
          {requested.map((claim) => {
            const key = id + '-' + claim;
            const disabled = busy || !claims[claim];
            return (
              <Field
                key={claim}
                className="gap-0 rounded-xl border border-border px-4 pb-3 has-data-checked:border-primary/50"
              >
                <div className="flex items-center gap-3">
                  <Checkbox
                    id={key}
                    aria-describedby={key + '-details'}
                    checked={!!checked[claim]}
                    disabled={disabled}
                    onCheckedChange={(value) => {
                      if (!disabled) setChecked((current) => ({ ...current, [claim]: value }));
                    }}
                  />
                  <FieldLabel htmlFor={key} className="min-h-11 flex-1 items-center font-semibold">
                    {titles[claim]}
                  </FieldLabel>
                </div>
                <div id={key + '-details'} className="ps-7 text-sm/relaxed wrap-anywhere">
                  {claim === 'reading_status' ? (
                    <ReadingDetails review={review} stepUpHref={stepUpHref} busy={busy} />
                  ) : (
                    <Details claim={claim} claims={claims} />
                  )}
                </div>
              </Field>
            );
          })}
        </fieldset>
      ) : null}

      {requested.length || review.connected ? (
        <div className="text-sm/relaxed text-muted-foreground">
          <p>{t.revoke}</p>
          <a
            className={linkClass + ' text-foreground'}
            href="/sharing"
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {t.sharing}
            <ArrowUpRight aria-hidden="true" size={14} />
          </a>
        </div>
      ) : null}
      <AuthTaskSection className="gap-2 border-t pt-4 text-sm/relaxed">
        <div id={id + '-decision'} className="grid gap-2">
          {requested.length ? <p className="font-medium">{t.replace}</p> : null}
          {choices.length ? (
            <ul className="flex flex-wrap gap-2">
              {choices.map((claim) => (
                <li key={claim}>
                  <Badge variant="secondary" className="h-auto">
                    <Check aria-hidden="true" />
                    {titles[claim]}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
          <div id={id + '-destination'} className="grid gap-1">
            <p>{t.destination}</p>
            <p dir="ltr" className="wrap-anywhere font-mono text-sm">
              {review.redirect_uri}
            </p>
          </div>
        </div>
        <AuthActions>
          <AuthButton disabled={busy} aria-describedby={id + '-decision'} onClick={() => decide(true, choices)}>
            {choices.length ? t.share : requested.length ? t.only : m.auth_home_sign_in()}
          </AuthButton>
          <AuthButton
            disabled={busy}
            aria-describedby={id + '-destination'}
            variant="outline"
            onClick={() => decide(false, [])}
          >
            {m.auth_consent_decline()}
          </AuthButton>
        </AuthActions>
      </AuthTaskSection>
    </AuthTask>
  );
}
