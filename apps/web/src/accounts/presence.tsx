import {
  ContentSection,
  ContentSectionHeader,
  ContentSectionTitle,
  ContentSectionBody,
  ContentSectionDescription,
} from '@rezics/ui/content-section';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Switch } from '@rezics/ui/shadcn/switch';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { usePresencePreferences } from '../presence';
import { ResourceIdentifier } from '../resource-identifier';
import { readAccountChoices, type AccountChoice } from './account-choice';
import { AccountChoiceLabel, AccountPicker } from './account-picker';

type Preferences = NonNullable<ReturnType<typeof usePresencePreferences>['value']>;

function Exceptions({
  accountId,
  ids,
  disabled,
  update,
}: {
  accountId: string;
  ids: string[];
  disabled: boolean;
  update: (ids: string[]) => Promise<boolean>;
}) {
  const [choice, setChoice] = useState<AccountChoice | null>(null);
  const [accounts, setAccounts] = useState(new Map<string, AccountChoice>());
  const [revision, setRevision] = useState(0);
  const picker = useRef<HTMLDivElement>(null);
  const heading = useId();
  const key = ids.join(',');
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    void readAccountChoices({ data: { viewer: accountId, ids: key.split(',') }, signal: controller.signal }).then(
      (rows) => {
        if (!controller.signal.aborted) setAccounts(new Map(rows.map((row) => [row.id, row])));
      },
      () => {
        /* Keep the exact identifiers available when public names cannot be read. */
      },
    );
    return () => controller.abort();
  }, [accountId, key]);

  async function add(account: AccountChoice) {
    if (!(await update([...ids, account.id]))) return;
    setAccounts((current) => new Map(current).set(account.id, account));
    setChoice(null);
    setRevision((value) => value + 1);
    requestAnimationFrame(() => picker.current?.querySelector('input')?.focus());
  }

  return (
    <section className="grid gap-3 border-t pt-4" aria-labelledby={heading}>
      <div className="space-y-1">
        <h3 className="font-medium" id={heading}>
          {m.presence_exceptions()}
        </h3>
        <p className="text-sm text-muted-foreground">{m.presence_exceptions_hint()}</p>
      </div>
      {ids.length < 64 ? (
        <div ref={picker} className="space-y-2">
          <AccountPicker
            key={revision}
            viewer={accountId}
            name="presence-exception"
            kind="actor"
            required={false}
            label={m.staff_accounts_query()}
            exclude={[accountId, ...ids]}
            disabled={disabled}
            onChange={setChoice}
          />
          {choice && !ids.includes(choice.id) && (
            <Button type="button" className="ui-control" disabled={disabled} onClick={() => void add(choice)}>
              {m.presence_hide()}
            </Button>
          )}
        </div>
      ) : (
        <p role="status" className="text-sm">
          {m.presence_full()}
        </p>
      )}
      {!!ids.length && (
        <ul className="divide-y">
          {ids.map((id) => {
            const account = accounts.get(id);
            return (
              <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-1.5">
                {account ? (
                  <AccountChoiceLabel account={account} peers={ids} />
                ) : (
                  <ResourceIdentifier value={id} peers={ids} />
                )}
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => void update(ids.filter((other) => other !== id))}
                >
                  {m.presence_restore()}
                  <span className="sr-only">{account?.handle || account?.displayName || id}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function PresenceSettings({ accountId }: { accountId: string }) {
  const { status, value, save, reload } = usePresencePreferences();
  const [saved, setSaved] = useState(false);
  const id = useId();
  const disabled = status !== 'ready';
  const paused = disabled || !!value?.invisible;
  async function update(changes: Partial<Preferences>) {
    if (!value || disabled) return false;
    setSaved(false);
    const success = await save({ ...value, ...changes });
    setSaved(success);
    return success;
  }
  const audience = {
    everyone: m.presence_everyone(),
    mutual: m.presence_mutual(),
    nobody: m.presence_nobody(),
  };
  const switches = [
    ['replying', m.presence_show_replying()],
    ['editing', m.presence_show_editing()],
    ['typing', m.presence_show_typing()],
    ['statistics', m.presence_statistics()],
  ] as const;
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle className="flex flex-wrap items-baseline justify-between gap-2">
          <h2>{m.presence_privacy()}</h2>
          <span role="status" className="text-sm font-normal text-muted-foreground">
            {status === 'saving' ? m.settings_saving() : status === 'ready' && saved ? m.settings_saved() : null}
          </span>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.presence_details()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody className="grid min-w-0 gap-4">
        {status === 'unavailable' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="text-sm">
              {m.presence_error()}
            </p>
            <Button type="button" variant="outline" className="ui-control" onClick={reload}>
              {m.settings_reload()}
            </Button>
          </div>
        ) : !value ? (
          <p role="status" className="text-sm">
            {m.candidate_loading()}
          </p>
        ) : (
          <>
            <div className="flex min-h-11 items-center justify-between gap-4">
              <div className="space-y-1">
                <label htmlFor={id + '-invisible'} className="font-medium">
                  {m.presence_invisible()}
                </label>
                <p className="text-sm text-muted-foreground" id={id + '-hint'}>
                  {m.presence_invisible_hint()}
                </p>
              </div>
              <Switch
                id={id + '-invisible'}
                aria-describedby={id + '-hint'}
                checked={value.invisible}
                disabled={disabled}
                onCheckedChange={(invisible) => void update({ invisible })}
              />
            </div>
            <div className="border-t pt-4">
              <h3 id={id + '-audience'} className="font-medium">
                {m.presence_visibility()}
              </h3>
              <RadioGroup
                aria-labelledby={id + '-audience'}
                value={value.visibility}
                disabled={paused}
                onValueChange={(visibility) => {
                  if (visibility === 'everyone' || visibility === 'mutual' || visibility === 'nobody')
                    void update({ visibility });
                }}
                className="mt-1 flex flex-wrap gap-x-6 gap-y-0 data-disabled:text-muted-foreground"
              >
                {Object.entries(audience).map(([key, label]) => (
                  <label key={key} className="flex min-h-11 items-center gap-2 text-sm" htmlFor={id + '-' + key}>
                    <RadioGroupItem id={id + '-' + key} value={key} />
                    {label}
                  </label>
                ))}
              </RadioGroup>
            </div>
            <div className="grid gap-1">
              {switches.map(([key, label]) => (
                <label
                  key={key}
                  htmlFor={id + '-' + key}
                  className="flex min-h-11 items-center justify-between gap-4 text-sm"
                >
                  {label}
                  <Switch
                    id={id + '-' + key}
                    checked={value[key]}
                    disabled={paused}
                    onCheckedChange={(checked) => void update({ [key]: checked })}
                  />
                </label>
              ))}
            </div>
            <Exceptions
              accountId={accountId}
              ids={value.hiddenAccountIds}
              disabled={disabled}
              update={(hiddenAccountIds) => update({ hiddenAccountIds })}
            />
          </>
        )}
      </ContentSectionBody>
    </ContentSection>
  );
}
