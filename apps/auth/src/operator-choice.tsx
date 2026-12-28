import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useRef } from 'react';
import { m } from './paraglide/messages.js';
import type { OperatorIdentity } from './automated-account-create';

export function OperatorName({ operator, personal }: { operator: OperatorIdentity | null; personal: boolean }) {
  const name = operator?.displayName?.trim();
  const handle = operator?.handle;
  return (
    <span className="grid min-w-0 gap-1 wrap-anywhere">
      {personal && <span>{m.auth_admin_self()}</span>}
      {operator?.kind === 'organization' && (
        <span className="text-xs text-muted-foreground">{m.auth_opening_operator_organization()}</span>
      )}
      {name && <bdi className="block max-h-24 overflow-auto">{name}</bdi>}
      {handle && <bdi className="text-muted-foreground">@{handle}</bdi>}
      {!personal && operator && !handle && !name && <span>{m.auth_automated_operator_unlabelled()}</span>}
    </span>
  );
}

/** A fragment can propose a selector. Only matching page advice can supply a name. */
export function OperatorChoice({
  accountId,
  linked,
  operator,
  selected,
  manual,
  busy,
  invalid,
  choose,
}: {
  accountId: string;
  linked: string | null;
  operator: OperatorIdentity | null;
  selected: string;
  manual: boolean;
  busy: boolean;
  invalid: boolean;
  choose: (value: string, manual: boolean) => void;
}) {
  const other = linked && linked !== accountId ? linked : null;
  const choices = other ? [other, accountId] : [accountId];
  const details = useRef<HTMLDetailsElement>(null);
  const fields = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    // Only a return from review mounts with an existing selection.
    if (!selected) return;
    if (manual && details.current) {
      details.current.open = true;
      details.current.querySelector('input')?.focus();
    } else {
      fields.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    }
  }, []);
  return (
    <fieldset ref={fields} className="grid min-w-0 gap-2" disabled={busy}>
      <legend className="mb-2 text-sm font-semibold">{m.auth_automated_operator()}</legend>
      <RadioGroup
        aria-label={m.auth_automated_operator()}
        aria-invalid={invalid}
        aria-describedby={invalid ? 'automated-operator-error' : undefined}
        disabled={busy}
        value={manual ? '' : selected}
        onValueChange={(value) => {
          if (typeof value !== 'string' || !choices.includes(value)) return;
          if (details.current) details.current.open = false;
          choose(value, false);
        }}
      >
        {choices.map((id, index) => {
          const personal = id === accountId;
          const observed = operator?.id === id ? operator : null;
          return (
            <label
              key={id}
              className="flex min-w-0 min-h-11 items-center gap-3 rounded-lg border p-3 hover:bg-muted has-[[aria-checked=true]]:border-primary"
            >
              <RadioGroupItem id={index === 0 ? 'automated-first-operator' : undefined} value={id} />
              <OperatorName operator={observed} personal={personal} />
              {!personal && !observed && <span>{m.auth_opening_responsible()}</span>}
              {!observed?.handle && (
                <bdi dir="ltr" className="ms-auto text-xs font-mono text-muted-foreground">
                  {shortenIdentifier(id, choices)}
                </bdi>
              )}
            </label>
          );
        })}
      </RadioGroup>
      <details ref={details}>
        <NativeDisclosureSummary className="auth-disclosure">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2">
            <span>{m.auth_automated_other()}</span>
            {manual && selected.trim() && (
              <bdi className="font-mono text-xs wrap-anywhere" dir="ltr">
                {shortenIdentifier(selected.trim(), choices)}
              </bdi>
            )}
          </span>
        </NativeDisclosureSummary>
        <Field data-invalid={invalid || undefined}>
          <FieldLabel htmlFor="automated-operator">{m.auth_opening_account_id()}</FieldLabel>
          <Input
            id="automated-operator"
            dir="ltr"
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="off"
            value={manual ? selected : ''}
            disabled={busy}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'automated-operator-error' : undefined}
            onChange={(event) => choose(event.target.value, true)}
          />
        </Field>
      </details>
      {invalid && (
        <p id="automated-operator-error" role="alert" className="text-sm">
          {m.auth_automated_operator_invalid()}
        </p>
      )}
    </fieldset>
  );
}
