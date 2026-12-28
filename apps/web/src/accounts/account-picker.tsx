import { AccountAvatar } from '@rezics/ui/account-avatar';
import { initials } from '@rezics/ui/avatar-initials';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { findAccountChoice, type AccountChoice } from './account-choice';
import { accountSelector } from './identity-lookup';
import { readWithin } from './management/read-deadline';

export type { AccountChoice };

export function AccountChoiceLabel({ account, peers = [] }: { account: AccountChoice; peers?: readonly string[] }) {
  const name = account.displayName?.trim();
  const handle = account.handle && '@' + account.handle;
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm wrap-anywhere">
      <AccountAvatar accountId={account.id} organization={account.kind === 'organization'}>
        {initials(name || handle || m.access_account())}
      </AccountAvatar>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
        <bdi className="font-semibold">{name || handle || m.lifecycle_unnamed_account()}</bdi>
        {name && handle && (
          <bdi dir="ltr" className="text-muted-foreground">
            {handle}
          </bdi>
        )}
        {account.kind === 'organization' && (
          <span className="text-muted-foreground">{m.settings_verification_organization()}</span>
        )}
        {!handle && <ResourceIdentifier value={account.id} peers={peers} />}
      </span>
    </span>
  );
}

type Props = {
  viewer: string | null;
  name: string;
  label: string;
  required?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  kind?: AccountChoice['kind'];
  exclude?: readonly string[];
  onChange?: (account: AccountChoice | null) => void;
  /** A private resource can require a narrower lookup bound to its reviewed version. */
  lookup?: (input: string, signal: AbortSignal) => Promise<AccountChoice | null>;
  missing?: string;
};

/** Bound a picker or audit lookup to the caller. A resource may supply its own narrower reader. */
export function lookupAccountChoice(
  viewer: string | null,
  input: string,
  caller: AbortSignal,
  lookup?: Props['lookup'],
) {
  return readWithin(
    (signal) => (lookup ? lookup(input, signal) : findAccountChoice({ data: { viewer, input }, signal })),
    caller,
  );
}

export function AccountPicker(props: Props) {
  return <ExactAccountField key={JSON.stringify([props.viewer, props.name, props.kind])} {...props} />;
}

function ExactAccountField({
  viewer,
  name,
  label,
  kind,
  autoFocus,
  required = true,
  disabled,
  exclude = [],
  onChange,
  lookup,
  missing,
}: Props) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const pending = useRef<AbortController | null>(null);
  const current = useRef({ exclude, onChange });
  const [input, setInput] = useState('');
  const [finding, setFinding] = useState(false);
  const [choice, setChoice] = useState<AccountChoice | null>(null);
  const [error, setError] = useState('');
  const excluded = choice && exclude.includes(choice.id);
  const selected = excluded ? null : choice;
  const problem = excluded ? m.messaging_start_already_selected() : error;

  useLayoutEffect(() => {
    current.current = { exclude, onChange };
  });
  useLayoutEffect(() => {
    if (disabled) setFinding(false);
    return () => pending.current?.abort();
  }, [disabled]);
  useLayoutEffect(() => {
    field.current?.setCustomValidity(problem || (input ? m.access_confirm_identity() : ''));
    const group = field.current?.closest('[role=group]');
    if (problem && group?.contains(document.activeElement)) group.scrollIntoView({ block: 'nearest' });
  }, [input, problem, selected]);
  useLayoutEffect(() => {
    const form = field.current?.form ?? change.current?.form;
    if (!form) return;
    function reset() {
      pending.current?.abort();
      setInput('');
      setFinding(false);
      setError('');
      setChoice(null);
      onChange?.(null);
    }
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [onChange]);

  async function find() {
    if (disabled || finding) return;
    if (!accountSelector(input)) {
      setError(m.staff_accounts_invalid());
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setFinding(true);
    setError('');
    const group = field.current?.closest('[role=group]');
    try {
      const account = await lookupAccountChoice(viewer, input.trim(), request.signal, lookup);
      if (request.signal.aborted) return;
      if (!account || (kind && kind !== account.kind)) return setError(missing ?? m.access_lookup_failed());
      if (current.current.exclude.includes(account.id)) return setError(m.messaging_start_already_selected());
      setChoice(account);
      current.current.onChange?.(account);
      if (group?.contains(document.activeElement)) requestAnimationFrame(() => change.current?.focus());
    } catch {
      if (!request.signal.aborted) setError(m.messaging_start_lookup_failed());
    } finally {
      if (!request.signal.aborted) setFinding(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-1 text-sm" role="group" aria-labelledby={id}>
      <span id={id} className="font-medium">
        {label}
      </span>
      {selected ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <input type="hidden" name={name} value={selected.id} disabled={disabled} />
          <span role="status">
            <AccountChoiceLabel account={selected} />
          </span>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            ref={change}
            disabled={disabled}
            onClick={() => {
              setChoice(null);
              setInput('');
              onChange?.(null);
              requestAnimationFrame(() => field.current?.focus());
            }}
          >
            {m.messaging_start_change_recipient()}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            ref={field}
            autoFocus={autoFocus}
            aria-labelledby={id}
            className="ui-control min-w-0 flex-1 basis-48"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            required={required}
            disabled={disabled}
            value={input}
            maxLength={65}
            placeholder={label === m.staff_accounts_query() ? undefined : m.staff_accounts_query()}
            aria-invalid={!!problem}
            aria-describedby={problem ? id + '-error' : undefined}
            onChange={(event) => {
              pending.current?.abort();
              setFinding(false);
              setChoice(null);
              setError('');
              setInput(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void find();
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            aria-busy={finding}
            disabled={disabled || finding || !input.trim()}
            onClick={() => void find()}
          >
            {m.access_find_account()}
          </Button>
        </div>
      )}
      {problem && (
        <p id={id + '-error'} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
