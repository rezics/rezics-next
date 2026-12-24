import { isDeveloperOrganizationId, type DeveloperOrganization } from '@rezics/auth-contract';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Building2, UserRound } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { authFocusClass } from './auth-task-view';
import { AuthButton } from './button';
import { developerMessages } from './developer-messages';
import { useInterfaceLocale } from './locale-observation';
import { m } from './paraglide/messages.js';
import { websiteOrigin } from './recovery-navigation';

const link = authFocusClass + ' inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4';

export function DeveloperPublisher({
  accountId,
  organizationId,
  organization,
  editing = false,
}: {
  accountId?: string | undefined;
  organizationId: string | undefined;
  organization?: DeveloperOrganization | undefined;
  editing?: boolean;
}) {
  const locale = useInterfaceLocale();
  const t = developerMessages(locale);
  const origin = websiteOrigin(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com');
  const personal = organizationId === undefined;
  const Icon = personal ? UserRound : Building2;
  return (
    <section className="grid min-w-0 gap-1 border-b pb-2" aria-labelledby="publisher-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id="publisher-heading" className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {personal ? t.personal : t.organization}
          {organization ? <bdi className="wrap-anywhere">@{organization.handle}</bdi> : null}
        </h2>
        {!editing && !personal ? (
          <a href="/developers" className={link}>
            {t.personal}
          </a>
        ) : null}
      </div>
      {accountId ? (
        <details className="text-sm text-muted-foreground">
          <NativeDisclosureSummary className="auth-disclosure">
            {organization ? m.auth_account_identity_heading() : m.auth_home_account_id()}
          </NativeDisclosureSummary>
          <code dir="ltr" className="select-all">
            {accountId}
          </code>
        </details>
      ) : null}
      {organizationId ? (
        <p className="grid gap-1 text-sm">
          <span className="text-muted-foreground">{t.orgId}</span>
          <code dir="ltr" className="select-all">
            {organizationId}
          </code>
        </p>
      ) : null}
      {organization ? <p className="text-sm text-muted-foreground">{t.orgOwnership}</p> : null}
      {!editing ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4">
          {personal ? (
            <NativeDisclosure label={t.organization} className="flex-1 basis-40 open:basis-full sm:open:basis-80">
              <OrganizationForm />
            </NativeDisclosure>
          ) : !organizationId ? (
            <OrganizationForm invalid />
          ) : null}
          {origin ? (
            <a href={origin + '/' + locale + '/accounts'} className={link} referrerPolicy="no-referrer">
              {m.auth_home_directory()}
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function OrganizationForm({ invalid = false }: { invalid?: boolean }) {
  const t = developerMessages();
  const id = useId();
  const [error, setError] = useState(invalid);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const field = input.current;
    function clear() {
      if (field) field.value = '';
    }
    window.addEventListener('pagehide', clear);
    return () => {
      window.removeEventListener('pagehide', clear);
      clear();
    };
  }, []);

  return (
    <form
      method="get"
      action="/developers"
      autoComplete="off"
      noValidate
      className="grid min-w-0 gap-3 pt-2"
      onSubmit={(event) => {
        if (isDeveloperOrganizationId(input.current?.value)) return;
        event.preventDefault();
        setError(true);
        input.current?.focus();
      }}
    >
      <p id={id + '-help'} className="text-sm text-muted-foreground">
        {t.orgHelp}
      </p>
      <Field className="gap-2">
        <FieldLabel htmlFor={id}>{t.orgId}</FieldLabel>
        <Input
          ref={input}
          id={id}
          name="organization_id"
          dir="ltr"
          autoCapitalize="none"
          spellCheck={false}
          autoCorrect="off"
          required
          aria-invalid={error}
          aria-describedby={id + '-help' + (error ? ' ' + id + '-error' : '')}
          onChange={() => setError(false)}
        />
        {error ? <FieldError id={id + '-error'}>{t.orgError}</FieldError> : null}
      </Field>
      <AuthButton type="submit" variant="outline" className="justify-self-start">
        {t.openOrg}
      </AuthButton>
    </form>
  );
}
