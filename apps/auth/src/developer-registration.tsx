import { developerClaims, type DeveloperClaim } from '@rezics/auth-contract';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorAlert } from './alert';
import { AuthButton } from './button';
import { platforms, redirectUri, validName, type Change, type Client, type Platform } from './developer-apps';
import { developerMessages } from './developer-messages';
import { DeveloperTarget } from './developer-target';
import { m } from './paraglide/messages.js';

export function RegistrationForm({
  app,
  clients,
  publisher,
  testing,
  busy,
  invalid,
  submit,
  cancel,
}: {
  app: Client | undefined;
  clients: Client[];
  publisher: string;
  testing: string;
  busy: boolean;
  invalid: boolean;
  submit: (change: Change) => void;
  cancel: () => void;
}) {
  const t = developerMessages();
  const id = useId();
  const nameField = useRef<HTMLInputElement>(null);
  const uriField = useRef<HTMLInputElement>(null);
  const platformButton = useRef<HTMLButtonElement>(null);
  const [draftName, setDraftName] = useState('');
  const [callback, setCallback] = useState<string | null>(null);
  const [platform, setPlatform] = useState<Platform>('web');
  const [selected, setSelected] = useState<Partial<Record<DeveloperClaim, boolean>>>({});
  const [issue, setIssue] = useState<'nameError' | 'nameTaken' | 'uriError' | 'uriTaken'>();
  const nameIssue = issue === 'nameError' || issue === 'nameTaken';
  const uriIssue = issue === 'uriError' || issue === 'uriTaken';

  useLayoutEffect(() => {
    const name = nameField.current;
    const uri = uriField.current;
    (name ?? platformButton.current)?.focus();
    return () => {
      if (name) name.value = '';
      if (uri) uri.value = '';
    };
  }, []);

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const name = app?.name ?? nameField.current?.value.trim() ?? '';
    const active = clients.filter((row) => row.status !== 'retired');
    const duplicateName = !app && active.some((row) => row.name === name);
    if (!validName(name) || duplicateName) {
      setIssue(duplicateName ? 'nameTaken' : 'nameError');
      nameField.current?.focus();
      return;
    }
    const redirect_uri = redirectUri(uriField.current?.value.trim() ?? '');
    const duplicateUri = active.some((row) => row.app_id === app?.app_id && row.redirect_uri === redirect_uri);
    if (!redirect_uri || duplicateUri) {
      setIssue(duplicateUri ? 'uriTaken' : 'uriError');
      uriField.current?.focus();
      return;
    }
    setIssue(undefined);
    const claims = developerClaims.filter((claim) => selected[claim]);
    submit({ action: 'create', name, platform, redirect_uri, claims, ...(app && { app_id: app.app_id }) });
  }

  const options = platforms.map((value) => ({ value, label: t[value] }));
  return (
    <form method="post" autoComplete="off" noValidate onSubmit={register} aria-busy={busy}>
      <FormSection
        title={app ? t.add : t.newApp}
        headingLevel={app ? 4 : 3}
        description={testing}
        className="rounded-2xl bg-muted/50 p-4 sm:p-5"
      >
        <FormFields>
          {app ? null : (
            <Field className="gap-2">
              <FieldLabel htmlFor={id + '-name'}>{t.name}</FieldLabel>
              <Input
                ref={nameField}
                id={id + '-name'}
                name="name"
                maxLength={80}
                readOnly={busy}
                required
                aria-invalid={nameIssue}
                aria-describedby={nameIssue ? id + '-name-error' : undefined}
                onChange={(event) => {
                  setDraftName(event.currentTarget.value.trim());
                  if (nameIssue) setIssue(undefined);
                }}
              />
              {nameIssue ? <FieldError id={id + '-name-error'}>{t[issue]}</FieldError> : null}
            </Field>
          )}
          <Field className="gap-2">
            <FieldLabel htmlFor={id + '-platform'}>{t.platform}</FieldLabel>
            <Select<Platform>
              name="platform"
              value={platform}
              disabled={busy}
              items={options}
              onValueChange={(value) => {
                if (value) setPlatform(value);
              }}
              required
            >
              <SelectTrigger id={id + '-platform'} ref={platformButton} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {options.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field className="gap-2 sm:col-span-2">
            <FieldLabel htmlFor={id + '-uri'}>{t.redirect}</FieldLabel>
            <Input
              ref={uriField}
              id={id + '-uri'}
              name="redirect_uri"
              type="url"
              dir="ltr"
              placeholder="https://example.com/callback"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              readOnly={busy}
              required
              aria-invalid={uriIssue}
              aria-describedby={id + '-hint' + (uriIssue ? ' ' + id + '-uri-error' : '')}
              onChange={(event) => {
                setCallback(redirectUri(event.currentTarget.value.trim()));
                if (uriIssue) setIssue(undefined);
              }}
            />
            <FieldDescription id={id + '-hint'}>{t.redirectHint}</FieldDescription>
            {uriIssue ? <FieldError id={id + '-uri-error'}>{t[issue]}</FieldError> : null}
          </Field>
          <FieldSet className="min-w-0 gap-1 sm:col-span-2" aria-describedby={id + '-claims'}>
            <FieldLegend variant="label" className="mb-1">
              {t.optionalScopes}
            </FieldLegend>
            <FieldDescription id={id + '-claims'}>{t.claimHint}</FieldDescription>
            {developerClaims.map((claim) => (
              <Field key={claim} orientation="horizontal">
                <Checkbox
                  id={id + '-' + claim}
                  name={claim}
                  aria-describedby={claim === 'reading_status' && selected[claim] ? id + '-reading' : undefined}
                  checked={selected[claim] ?? false}
                  onCheckedChange={(checked) => setSelected((current) => ({ ...current, [claim]: checked }))}
                  disabled={busy}
                />
                <FieldLabel htmlFor={id + '-' + claim} className="min-h-11 flex-wrap items-center gap-x-2 gap-y-0">
                  <code dir="ltr">{claim}</code>
                  <span className="font-normal">{t[claim]}</span>
                </FieldLabel>
              </Field>
            ))}
            {selected.reading_status ? (
              <FieldDescription id={id + '-reading'} role="status">
                {t.readingRule} {t.readingChoice}
              </FieldDescription>
            ) : null}
          </FieldSet>
        </FormFields>
        {callback ? (
          <DeveloperTarget
            name={app?.name ?? (draftName || t.newApp)}
            platform={platform}
            publisher={publisher}
            callback={callback}
            appId={app?.app_id}
          />
        ) : null}
        {invalid ? <ErrorAlert>{t.invalid}</ErrorAlert> : null}
        <FormActions>
          <AuthButton type="submit" disabled={busy} aria-busy={busy}>
            {app ? t.register : t.create}
          </AuthButton>
          <AuthButton variant="ghost" disabled={busy} onClick={cancel}>
            {m.auth_inventory_cancel()}
          </AuthButton>
        </FormActions>
      </FormSection>
    </form>
  );
}
