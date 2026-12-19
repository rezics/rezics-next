import type { StaffAuditQuery } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { parseAuditQuery } from './data';
import { actions } from './labels';

const blank = { action: 'all', actorId: '', targetId: '', from: '', until: '' };

function midnight(date: string, next = false) {
  const time = new Date(`${date}T00:00:00`);
  if (next) time.setDate(time.getDate() + 1);
  return time.toISOString();
}

export function AuditFilters({ targetId, onApply }: { targetId: string; onApply: (query: StaffAuditQuery) => void }) {
  const id = useId();
  const [draft, setDraft] = useState({ ...blank, targetId });
  const [invalid, setInvalid] = useState(false);
  const choices = [
    { value: 'all', label: m.staff_audit_all() },
    ...Object.entries(actions).map(([value, [, label]]) => ({ value, label: label() })),
  ];
  return (
    <form
      className="grid min-w-0 gap-3 @md:grid-cols-2 @3xl:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        const actorId = draft.actorId.trim().toLowerCase();
        const targetId = draft.targetId.trim().toLowerCase();
        try {
          const query = parseAuditQuery({
            limit: 20,
            ...(actorId && { actorId }),
            ...(targetId && { targetId }),
            ...(draft.action !== 'all' && { action: draft.action }),
            ...(draft.from && { from: midnight(draft.from) }),
            ...(draft.until && { until: midnight(draft.until, true) }),
          });
          setInvalid(false);
          onApply(query);
        } catch {
          setInvalid(true);
        }
      }}
    >
      <Field className="min-w-0 gap-1">
        <FieldLabel htmlFor={id}>{m.lifecycle_action()}</FieldLabel>
        <Select
          items={choices}
          name="action"
          value={draft.action}
          onValueChange={(value) => setDraft({ ...draft, action: value ?? 'all' })}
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
          actorId: m.staff_audit_actor_id,
          targetId: m.staff_audit_target_id,
          from: m.staff_audit_from,
          until: m.staff_audit_until,
        }[name];
        return (
          <Field key={name} className="min-w-0 gap-1">
            <FieldLabel htmlFor={id + name}>{label()}</FieldLabel>
            <Input
              id={id + name}
              name={name}
              type={date ? 'date' : 'text'}
              autoComplete="off"
              maxLength={name === 'actorId' ? 36 : 71}
              value={draft[name]}
              onChange={(event) => setDraft({ ...draft, [name]: event.currentTarget.value })}
            />
          </Field>
        );
      })}
      <div className="flex flex-wrap items-end gap-2">
        <Button className="ui-control" type="submit">
          {m.collection_filter_apply()}
        </Button>
        <Button
          className="ui-control"
          variant="ghost"
          type="button"
          onClick={() => {
            setDraft(blank);
            setInvalid(false);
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
