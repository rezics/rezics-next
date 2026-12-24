import {
  developerPublicUrl,
  developerPublication,
  type DeveloperClient,
  type DeveloperPublication,
} from '@rezics/auth-contract';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode, type FormEvent } from 'react';
import { ErrorAlert } from './alert';
import { appDirectoryMessages } from './app-directory-messages';
import { AuthNotice, authFocusClass } from './auth-task-view';
import { AuthButton } from './button';
import type { Change } from './developer-apps';
import { developerMessages } from './developer-messages';
import { m } from './paraglide/messages.js';

const links = ['homepage', 'privacy', 'support'] as const;
type LinkField = (typeof links)[number];

export function PublicationDetails({ client }: { client: DeveloperClient }) {
  const { publication, feedback, status } = client;
  if (!publication) return null;
  const t = developerMessages();
  const directory = appDirectoryMessages();
  return (
    <>
      <dl className="grid gap-2 border-t pt-3">
        {links.map((field) => (
          <div key={field} className="grid gap-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
            <dt className="text-muted-foreground">{directory[field]}</dt>
            <dd dir="ltr">
              <a
                className={authFocusClass + ' wrap-anywhere underline underline-offset-4'}
                href={publication[field]}
                target="_blank"
                rel="noopener noreferrer"
              >
                {publication[field]}
                <ArrowUpRight className="ms-1 inline" size={14} aria-hidden="true" />
              </a>
            </dd>
          </div>
        ))}
        <div className="grid gap-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
          <dt className="text-muted-foreground">{directory.heading}</dt>
          <dd className="font-medium">
            {publication.listed ? (status === 'submitted' ? t.requested : t.listed) : t.notListed}
          </dd>
        </div>
      </dl>
      {feedback ? (
        <AuthNotice>
          <strong>{status === 'retired' ? t.suspended : t.rejected}</strong>
          <p>{t.feedback[feedback]}</p>
        </AuthNotice>
      ) : null}
    </>
  );
}

export function PublicationForm({
  client,
  target,
  invalid,
  busy,
  submit,
  cancel,
}: {
  client: DeveloperClient;
  target: ReactNode;
  invalid: boolean;
  busy: boolean;
  submit: (change: Change) => void;
  cancel: () => void;
}) {
  const t = developerMessages();
  const directory = appDirectoryMessages();
  const id = useId();
  const inputs = useRef<Partial<Record<LinkField, HTMLInputElement | null>>>({});
  const [listed, setListed] = useState(false);
  const [issue, setIssue] = useState<LinkField>();
  const origin = new URL(client.redirect_uri).origin;

  useLayoutEffect(() => {
    const fields = links.map((name) => {
      const input = inputs.current[name];
      if (input) input.value = client.publication?.[name] ?? '';
      return input;
    });
    inputs.current.homepage?.focus();
    return () => {
      for (const field of fields) {
        if (!field) continue;
        field.value = '';
      }
    };
  }, [client.publication]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const draft: DeveloperPublication = {
      homepage: inputs.current.homepage?.value.trim() ?? '',
      privacy: inputs.current.privacy?.value.trim() ?? '',
      support: inputs.current.support?.value.trim() ?? '',
      listed,
    };
    const publication = developerPublication(draft, client.redirect_uri);
    if (!publication) {
      const field = links.find((key) => !developerPublicUrl(draft[key], client.redirect_uri)) ?? 'homepage';
      setIssue(field);
      inputs.current[field]?.focus();
      return;
    }
    setIssue(undefined);
    submit({ action: 'submit', client_id: client.client_id, publication });
  }

  return (
    <form method="post" autoComplete="off" noValidate onSubmit={send} aria-busy={busy}>
      <FormSection
        title={client.feedback ? t.resubmit : t.submit}
        headingLevel={4}
        description={t.publishNotice}
        className="rounded-2xl bg-muted/50 p-4 sm:p-5"
      >
        <p id={id + '-rule'} className="grid gap-1 text-sm">
          {t.linkRule}
          <code dir="ltr" className="select-all font-medium">
            {origin}
          </code>
        </p>
        <FormFields>
          {links.map((field) => (
            <Field key={field} className="gap-2 sm:col-span-2">
              <FieldLabel htmlFor={id + field}>{directory[field]}</FieldLabel>
              <Input
                ref={(node) => {
                  inputs.current[field] = node;
                }}
                type="url"
                name={field}
                id={id + field}
                placeholder={origin + '/' + (field === 'homepage' ? '' : field)}
                required
                readOnly={busy}
                dir="ltr"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={issue === field}
                aria-describedby={id + '-rule' + (issue === field ? ' ' + id + '-error' : '')}
                onChange={() => {
                  if (issue === field) setIssue(undefined);
                }}
              />
              {issue === field ? (
                <FieldError id={id + '-error'}>
                  {t.linkError}{' '}
                  <code dir="ltr" className="select-all">
                    {origin}
                  </code>
                </FieldError>
              ) : null}
            </Field>
          ))}
          <Field orientation="horizontal" className="sm:col-span-2">
            <Checkbox id={id + '-listed'} name="listed" checked={listed} disabled={busy} onCheckedChange={setListed} />
            <FieldLabel className="min-h-11" htmlFor={id + '-listed'}>
              {t.optIn}
            </FieldLabel>
          </Field>
        </FormFields>
        {target}
        {invalid ? <ErrorAlert>{t.invalid}</ErrorAlert> : null}
        <FormActions>
          <AuthButton type="submit" disabled={busy} aria-busy={busy}>
            {t.submit}
          </AuthButton>
          <AuthButton variant="ghost" disabled={busy} onClick={cancel}>
            {m.auth_inventory_cancel()}
          </AuthButton>
        </FormActions>
      </FormSection>
    </form>
  );
}
