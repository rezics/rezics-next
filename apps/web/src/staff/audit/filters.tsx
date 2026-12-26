import type { StaffAuditQuery } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { AccountChoiceLabel, type AccountChoice } from '../../accounts/account-picker';
import { findAccountChoice } from '../../accounts/account-choice';
import { accountSelector, routedId } from '../../accounts/identity-lookup';
import { reviewWithin } from '../../accounts/resource-access/request';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { parseAuditQuery } from './data';
import { actions } from './labels';

const blank = { action: 'all', actorId: '', targetId: '', from: '', until: '' };

function midnight(date: string, next = false) {
  const time = new Date(`${date}T00:00:00`);
  if (next) time.setDate(time.getDate() + 1);
  return time.toISOString();
}

export function AuditFilters({
  viewer,
  current,
  targetId,
  onApply,
}: {
  viewer: string;
  current: () => boolean;
  targetId: string;
  onApply: (query: StaffAuditQuery) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState({ ...blank, targetId });
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  const [selected, select] = useState<{ actorId?: AccountChoice | null; targetId?: AccountChoice | null }>(
    routedId(targetId) || /^sha256:/.test(targetId) ? { targetId: null } : {},
  );
  useLayoutEffect(() => () => active.current?.abort(), []);
  function edit(next: typeof blank) {
    active.current?.abort();
    setPending(false);
    setInvalid(false);
    setDraft(next);
  }

  async function apply() {
    if (pending || !current()) return;
    const controller = new AbortController();
    active.current = controller;
    const signal = controller.signal;
    const owns = () => current() && !signal.aborted;
    setPending(true);
    setInvalid(false);
    try {
      const resolve = async (name: 'actorId' | 'targetId') => {
        const value = draft[name].trim().toLowerCase();
        if (!value || routedId(value) || (name === 'targetId' && !/^@/.test(value))) return value;
        if (!accountSelector(value)) throw new Error('Invalid handle');
        const account = await reviewWithin(
          (signal) => findAccountChoice({ data: { viewer, input: value }, signal }),
          signal,
        );
        if (!account || !routedId(account.id)) throw new Error('Unknown account');
        return account;
      };
      const [actor, target] = await Promise.all([resolve('actorId'), resolve('targetId')]);
      if (!owns()) return;
      const actorId = typeof actor === 'string' ? actor : actor.id;
      const targetId = typeof target === 'string' ? target : target.id;
      const query = parseAuditQuery({
        limit: 20,
        ...(actorId && { actorId }),
        ...(targetId && { targetId }),
        ...(draft.action !== 'all' && { action: draft.action }),
        ...(draft.from && { from: midnight(draft.from) }),
        ...(draft.until && { until: midnight(draft.until, true) }),
      });
      select({
        ...(actorId && { actorId: typeof actor === 'string' ? (selected.actorId ?? null) : actor }),
        ...((/^sha256:/.test(targetId) || routedId(targetId)) && {
          targetId: typeof target === 'string' ? (selected.targetId ?? null) : target,
        }),
      });
      setDraft({ ...draft, actorId, targetId });
      onApply(query);
    } catch {
      if (owns()) setInvalid(true);
    } finally {
      if (owns()) setPending(false);
    }
  }
  const choices = [
    { value: 'all', label: m.staff_audit_all() },
    ...Object.entries(actions).map(([value, [, label]]) => ({ value, label: label() })),
  ];
  return (
    <form
      className="grid min-w-0 gap-3 @md:grid-cols-2 @3xl:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        void apply();
      }}
    >
      <Field className="min-w-0 gap-1">
        <FieldLabel htmlFor={id}>{m.lifecycle_action()}</FieldLabel>
        <Select
          items={choices}
          name="action"
          value={draft.action}
          onValueChange={(value) => edit({ ...draft, action: value ?? 'all' })}
        >
          <SelectTrigger id={id} className="w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {choices.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {(['actorId', 'targetId', 'from', 'until'] as const).map((name) => {
        const date = name === 'from' || name === 'until';
        const label = {
          actorId: m.staff_audit_actor_filter,
          targetId: m.staff_audit_target_filter,
          from: m.staff_audit_from,
          until: m.staff_audit_until,
        }[name];
        if (!date && name in selected) {
          const account = selected[name];
          return (
            <div key={name} className="min-w-0 space-y-1" role="group" aria-labelledby={id + name}>
              <span id={id + name} className="text-sm font-medium">
                {label()}
              </span>
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {account ? (
                  <AccountChoiceLabel account={account} />
                ) : (
                  <ResourceIdentifier value={draft[name]} label={label()} />
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  onClick={() => {
                    const next = { ...selected };
                    delete next[name];
                    select(next);
                    edit({ ...draft, [name]: '' });
                    requestAnimationFrame(() => document.getElementById(id + name)?.focus());
                  }}
                >
                  {m.staff_audit_change_filter()}
                </Button>
              </div>
            </div>
          );
        }
        return (
          <Field key={name} className="min-w-0 gap-1">
            <FieldLabel htmlFor={id + name}>{label()}</FieldLabel>
            <Input
              id={id + name}
              name={name}
              type={date ? 'date' : 'text'}
              autoComplete="off"
              placeholder={name === 'actorId' ? m.staff_accounts_query() : undefined}
              maxLength={name === 'actorId' ? 65 : 71}
              value={draft[name]}
              onChange={(event) => edit({ ...draft, [name]: event.currentTarget.value })}
            />
          </Field>
        );
      })}
      <div className="flex flex-wrap items-end gap-2">
        <Button className="ui-control" type="submit" disabled={pending}>
          {m.collection_filter_apply()}
        </Button>
        <Button
          className="ui-control"
          variant="ghost"
          type="button"
          onClick={() => {
            edit(blank);
            select({});
            onApply({ limit: 20 });
          }}
        >
          {m.collection_filter_clear()}
        </Button>
      </div>
      {invalid && (
        <p className="col-span-full text-sm text-destructive" role="alert">
          {m.staff_audit_invalid()}
        </p>
      )}
    </form>
  );
}
