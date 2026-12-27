import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { EntityPicker, entityPickerDistinction, entityPickerPeers } from '@rezics/ui/entity-picker';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { m } from '../../../paraglide/messages.js';
import { searchContentSubjects } from '../../../threads/content-subject-search';
import type { CommunityVisitApplication } from '../../contract/visit';
import {
  nameForSave,
  optionIssue,
  parentOptions,
  parents,
  unavailable,
  type Field,
  type Option,
  type Subject,
} from './policy';

export function optionNames(subjects: Subject[]) {
  const peers = entityPickerPeers(subjects);
  return (option: Option) => {
    if (option.label !== undefined) return option.label;
    const subject = subjects.find((item) => item.id === option.subjectId);
    if (!subject) return m.rfm_hidden();
    const alike = peers.get(subject.id);
    const distinction = alike ? shortenIdentifier(subject.id, alike) : entityPickerDistinction(subject)?.preview?.text;
    return [subject.title, subject.typeLabel, subject.year, distinction].filter(Boolean).join(' · ');
  };
}

type Names = ReturnType<typeof optionNames>;

export function optionProblem(issue: ReturnType<typeof optionIssue>, names: Names) {
  if (!issue) return null;
  if (issue === 'dependency') return m.rfm_dependency();
  return m.rfm_rule_limit({
    name: names(issue.option) || m.rfm_combination(),
    field: issue.field.name,
    required: issue.required,
    maximum: issue.field.maximum,
  });
}

type Reference = { id: string; name: string };

export function ruleOptions(field: Field, fields: Field[], names: Names) {
  return fields
    .filter((other) => other.id !== field.id)
    .flatMap((other) => other.options.map((value) => ({ id: value.id, name: other.name + ' · ' + names(value) })));
}

function Combination({ option, other }: { option: Option; other: Reference[] }) {
  if (!option.restrictedWith) return null;
  return (
    <p>
      {m.rfm_combination()} ·{' '}
      {option.restrictedWith.map((id) => other.find((item) => item.id === id)?.name ?? m.rfm_removed()).join(' + ')}
    </p>
  );
}

export function OptionSummary({
  field,
  value,
  names,
  other,
}: {
  field: Field;
  value: Option;
  names: Names;
  other: Reference[];
}) {
  const parent = field.options.find((option) => option.id === value.parentId);
  const path = parents(field, value);
  const inherited = path?.find((ancestor) => ancestor.managerOnly);
  return (
    <div className="min-w-0 flex-1 basis-40">
      <bdi className="font-medium">{names(value)}</bdi>
      <div className="text-sm text-muted-foreground">
        {value.parentId && (
          <p>
            {m.rfm_parent()} · <bdi>{parent ? names(parent) : m.rfm_removed()}</bdi>
          </p>
        )}
        {field.source === 'assignment' && (value.managerOnly || inherited) && (
          <p>{value.managerOnly ? m.rfm_managers() : m.rfm_inherited({ name: names(inherited!) })}</p>
        )}
        <Combination option={value} other={other} />
        {!value.restrictedWith && path?.some((item) => item.restrictedWith) && (
          <p>
            {m.rfm_combination()} · {m.rfm_parent()}
          </p>
        )}
      </div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Label className="min-h-10 cursor-pointer gap-3">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      {children}
    </Label>
  );
}

function FindOption({
  label,
  choices,
  onSelect,
}: {
  label: string;
  choices: Reference[];
  onSelect: (id: string) => void;
}) {
  const input = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={input}>{label}</Label>
      <Combobox
        items={choices}
        value={null}
        itemToStringLabel={(choice: Reference) => choice.name}
        onValueChange={(choice: Reference | null) => {
          if (choice) onSelect(choice.id);
        }}
      >
        <ComboboxInput id={input} className="w-full" />
        <ComboboxContent>
          <ComboboxEmpty>{m.search_no_results()}</ComboboxEmpty>
          <ComboboxList aria-label={label}>
            {(choice: Reference) => (
              <ComboboxItem key={choice.id} value={choice}>
                <bdi className="min-w-0 wrap-anywhere">{choice.name}</bdi>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

function OptionLinks({
  label,
  selected,
  available,
  limit,
  change,
}: {
  label: string;
  selected: Reference[];
  available: Reference[];
  limit: number;
  change: (ids: string[]) => void;
}) {
  const region = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  const ids = selected.map((item) => item.id);
  function update(next: string[]) {
    restore.current = true;
    change(next);
  }
  useLayoutEffect(() => {
    if (!restore.current) return;
    restore.current = false;
    const owner = region.current;
    (owner?.querySelector('input') ?? owner?.querySelector('button') ?? owner)?.focus();
  });
  const canAdd = ids.length < limit && available.length > 0;
  return (
    <div ref={region} tabIndex={-1} className="min-w-0 space-y-2">
      {limit === 1 && !canAdd && <p className="text-sm font-medium">{label}</p>}
      {selected.map(({ id, name }) => (
        <div key={id} className="flex flex-wrap items-center gap-2">
          <bdi className="min-w-0 flex-1 basis-36 text-sm">{name}</bdi>
          <Button
            variant="ghost"
            type="button"
            className="ui-control-sm"
            aria-label={m.rfm_remove_named({ name })}
            onClick={() => update(ids.filter((other) => other !== id))}
          >
            {m.rfm_remove()}
          </Button>
        </div>
      ))}
      {canAdd && (
        <FindOption key={ids.length} label={label} choices={available} onSelect={(id) => update([...ids, id])} />
      )}
    </div>
  );
}

type OptionProps = {
  active: boolean;
  field: Field;
  fields: Field[];
  value: Option;
  subjects: Subject[];
  coverSrc: CommunityVisitApplication['coverSrc'];
  onChange: (value: Option, subject?: Subject) => void;
  cancel: () => void;
  apply: (value: Option) => void;
};

export function OptionEditor({
  active,
  field,
  fields,
  value,
  subjects,
  coverSrc,
  onChange,
  cancel,
  apply,
}: OptionProps) {
  const labelId = useId();
  const subjectId = useId();
  const names = optionNames(subjects);
  const approval = field.source === 'approval';
  const existing = field.options.some((item) => item.id === value.id);
  const selected = subjects.filter((subject) => subject.id === value.subjectId);
  const { label, subjectId: target, parentId, restrictedWith } = value;
  const local = label !== undefined;
  const choice = local ? nameForSave(label) : target;
  const duplicate =
    !!choice && field.options.some((item) => item.id !== value.id && choice === (local ? item.label : item.subjectId));
  const ancestors = parents(field, value);
  const inherited = ancestors?.find((item) => item.managerOnly);
  const eligible = parentOptions(field, value).filter((item) => !unavailable(item));
  const others = ruleOptions(field, fields, names);
  const conditions = restrictedWith ?? [];
  const [expanded, setExpanded] = useState(conditions.length > 0);
  const available = others.filter(
    (item) =>
      !conditions.includes(item.id) &&
      fields.some((owner) => owner.options.some((option) => option.id === item.id && !unavailable(option))),
  );
  const issue = optionProblem(optionIssue(field, value, fields), names);

  function restrict(ids: string[]) {
    const next = { ...value };
    if (ids.length) next.restrictedWith = ids;
    else delete next.restrictedWith;
    onChange(next);
  }
  return (
    <form
      className="grid min-w-0 max-w-xl gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice && !duplicate && !issue) apply(local ? { ...value, label: choice } : value);
      }}
    >
      {!existing && !approval && (
        <ChoiceField
          label={m.rfm_kind()}
          value={local ? 'local' : 'subject'}
          items={[
            { value: 'local', label: m.rfm_local() },
            { value: 'subject', label: m.rfm_target() },
          ]}
          onValueChange={(kind) => {
            const next = { ...value };
            delete next.subjectId;
            if (kind === 'local') next.label = '';
            else delete next.label;
            onChange(next);
          }}
        />
      )}
      {local ? (
        <div className="grid gap-1.5">
          <Label htmlFor={labelId}>{m.rfm_local()}</Label>
          <Input
            id={labelId}
            maxLength={80}
            required
            value={label}
            onChange={(event) => onChange({ ...value, label: event.target.value })}
          />
        </div>
      ) : existing ? (
        <p className="font-medium">
          <bdi>{names(value)}</bdi>
        </p>
      ) : (
        active && (
          <div className="grid gap-1.5">
            <Label htmlFor={subjectId}>{m.rfm_target()}</Label>
            <EntityPicker
              label={m.rfm_target()}
              inputId={subjectId}
              src={coverSrc}
              value={selected}
              search={searchContentSubjects}
              onValueChange={(items) => {
                const next = { ...value };
                if (items[0]) next.subjectId = items[0].id;
                else delete next.subjectId;
                onChange(next, items[0]);
              }}
            />
          </div>
        )
      )}
      {duplicate && (
        <p role="alert" className="text-sm text-destructive">
          {m.rfm_duplicate()}
        </p>
      )}
      {(parentId || eligible.length > 0) && (
        <OptionLinks
          label={m.rfm_parent()}
          limit={1}
          selected={parentId ? [{ id: parentId, name: ancestors?.[0] ? names(ancestors[0]) : m.rfm_removed() }] : []}
          available={eligible.map((item) => ({ id: item.id, name: names(item) }))}
          change={([id]) => {
            const next = { ...value };
            if (id) next.parentId = id;
            else delete next.parentId;
            onChange(next);
          }}
        />
      )}
      {!approval && (
        <div>
          <Toggle checked={value.managerOnly} onChange={(managerOnly) => onChange({ ...value, managerOnly })}>
            {m.rfm_managers()}
          </Toggle>
          {inherited && <p className="text-sm text-muted-foreground">{m.rfm_inherited({ name: names(inherited) })}</p>}
        </div>
      )}
      {ancestors
        ?.filter((item) => item.restrictedWith)
        .map((item) => (
          <div key={item.id} className="text-sm text-muted-foreground">
            <p>
              {m.rfm_parent()} · <bdi>{names(item)}</bdi>
            </p>
            <Combination option={item} other={others} />
          </div>
        ))}
      {issue && (
        <p role="alert" className="text-sm text-destructive wrap-anywhere">
          {issue}
        </p>
      )}
      {(conditions.length > 0 || available.length > 0) && (
        <NativeDisclosure
          label={m.rfm_combination()}
          open={expanded}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <div className="min-w-0 space-y-2">
            <p className="text-sm text-muted-foreground">{m.rfm_rule_help()}</p>
            <OptionLinks
              label={m.rfm_other()}
              limit={4}
              available={available}
              selected={conditions.map((id) => others.find((item) => item.id === id) ?? { id, name: m.rfm_removed() })}
              change={restrict}
            />
          </div>
        </NativeDisclosure>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="ui-control" disabled={!choice || duplicate || !!issue}>
          {m.rfm_done()}
        </Button>
        <Button type="button" variant="outline" className="ui-control" onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
    </form>
  );
}
