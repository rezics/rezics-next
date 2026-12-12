import { useId, useState } from 'react';
import type { AtlasDefinition, AtlasSheet, AtlasWindow } from '@rezics/document/atlas';
import { FormFields } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { branchTaken, dateInRange, maxDate, renameBranch, usedBranches } from './studio-model';

export const actionSize = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11';
export const fieldStyle = 'grid min-w-0 gap-1 text-sm';

export type DefinitionFields = { definition: AtlasDefinition; update: (next: AtlasDefinition) => void };
export type Option = { value: string; label: string };

export function sheetOptions(sheets: AtlasSheet[]): Option[] {
  return sheets.map(({ key, title, floor }, index) => ({
    value: key,
    label: [String(index + 1) + '. ' + (title.trim() || m.atlas_studio_sheet()), floor?.trim()]
      .filter(Boolean)
      .join(' · '),
  }));
}

export function ChoiceField({
  label,
  options,
  value,
  empty,
  change,
}: {
  label: string;
  options: Option[];
  value: string | undefined;
  empty?: string;
  change: (value: string | undefined) => void;
}) {
  const id = useId();
  const items = empty ? [{ value: null, label: empty }, ...options] : options;
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={value ?? null}
        onValueChange={(next) => {
          if (next !== null || empty) change(next ?? undefined);
        }}
      >
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue className="truncate" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value ?? ''} value={item.value}>
                <span className="whitespace-normal wrap-anywhere" dir="auto">
                  {item.label}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function NumberField({
  label,
  value,
  placeholder,
  min = -maxDate,
  max = maxDate,
  optional,
  change,
}: {
  label: string;
  value: number | undefined;
  placeholder?: string;
  min?: number;
  max?: number;
  optional?: boolean;
  change: (next: number | undefined) => void;
}) {
  return (
    <label className={fieldStyle}>
      {label}
      {optional ? '' : ' *'}
      <Input
        type="number"
        placeholder={placeholder}
        step={1}
        min={Number.isFinite(min) ? min : -maxDate}
        max={Number.isFinite(max) ? max : maxDate}
        value={Number.isFinite(value) ? value : ''}
        aria-required={!optional}
        aria-invalid={value !== undefined && !dateInRange(value, min, max)}
        onChange={({ currentTarget: field }) => {
          // Distinguish an optional blank, a partial number and zero.
          change(optional && !field.value && !field.validity.badInput ? undefined : field.valueAsNumber);
        }}
      />
    </label>
  );
}

function Branches({ definition, update }: DefinitionFields) {
  const [editing, edit] = useState<string | null>(null);
  const [input, type] = useState('');
  const { branches } = definition;
  const used = usedBranches(definition);
  const name = input.trim();
  const duplicate = branchTaken(branches, editing, name);
  function open(branch = '') {
    edit(branch);
    type(branch);
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="me-auto font-medium">
          {m.atlas_studio_branches()} · {branches.length}/12
        </h3>
        <Button
          type="button"
          size="sm"
          className={actionSize}
          variant="outline"
          disabled={branches.length >= 12}
          onClick={() => open()}
        >
          <Plus aria-hidden />
          {m.atlas_studio_add_branch()}
        </Button>
      </div>
      {branches.map((branch) => (
        <div key={branch} className="flex flex-wrap items-center gap-2">
          <span dir="auto" className="min-w-0 flex-1 wrap-anywhere">
            {branch}
          </span>
          <Button
            type="button"
            size="icon-sm"
            className="pointer-coarse:size-11"
            variant="ghost"
            aria-label={m.studio_book_rename() + ' ' + branch}
            onClick={() => open(branch)}
          >
            <Pencil aria-hidden />
          </Button>
          {used.has(branch) ? (
            <small className="text-muted-foreground">{m.atlas_studio_used()}</small>
          ) : (
            <Button
              type="button"
              size="icon-sm"
              className="pointer-coarse:size-11"
              variant="ghost"
              aria-label={m.library_remove() + ' ' + branch}
              onClick={() => update({ ...definition, branches: branches.filter((value) => value !== branch) })}
            >
              <Trash2 aria-hidden />
            </Button>
          )}
        </div>
      ))}
      {editing !== null ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) edit(null);
          }}
        >
          <DialogContent>
            <DialogTitle>{editing ? m.studio_book_rename() : m.atlas_studio_add_branch()}</DialogTitle>
            <form
              className="grid min-w-0 gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name || duplicate) return;
                update(
                  editing ? renameBranch(definition, editing, name) : { ...definition, branches: [...branches, name] },
                );
                edit(null);
              }}
            >
              <label className={fieldStyle}>
                {m.atlas_studio_branch()}
                <Input
                  dir="auto"
                  maxLength={100}
                  required
                  aria-invalid={duplicate}
                  value={input}
                  onChange={(e) => type(e.currentTarget.value)}
                />
              </label>
              {duplicate ? <p role="alert">{m.atlas_studio_duplicate()}</p> : null}
              <Button className={actionSize} type="submit" disabled={!name || duplicate}>
                {m.editor_apply()}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

export function CalendarFields({ definition, update }: DefinitionFields) {
  const { start, initial, end, calendar } = definition;
  return (
    <NativeDisclosure
      data-studio="calendar"
      label={
        m.atlas_studio_timeline() +
        ' · ' +
        calendar +
        ' ' +
        (Number.isFinite(start) ? start : '…') +
        ' – ' +
        (Number.isFinite(end) ? end : '…')
      }
    >
      <div className="grid min-w-0 gap-4">
        <label className={fieldStyle}>
          {m.atlas_studio_calendar()} *
          <Input
            dir="auto"
            maxLength={100}
            value={calendar}
            aria-required
            aria-invalid={!calendar.trim()}
            onChange={(e) => update({ ...definition, calendar: e.currentTarget.value })}
          />
        </label>
        <div className="grid min-w-0 gap-3 sm:grid-cols-3">
          <NumberField
            label={m.atlas_studio_start()}
            value={start}
            change={(value) => update({ ...definition, start: value ?? NaN })}
          />
          <NumberField
            label={m.atlas_studio_end()}
            min={start}
            value={end}
            change={(value) => update({ ...definition, end: value ?? NaN })}
          />
          <NumberField
            label={m.atlas_studio_initial()}
            min={start}
            max={end}
            value={initial}
            change={(value) => update({ ...definition, initial: value ?? NaN })}
          />
        </div>
        <Branches definition={definition} update={update} />
      </div>
    </NativeDisclosure>
  );
}

export function WindowFields<T extends AtlasWindow>({
  definition,
  item,
  change,
}: {
  definition: AtlasDefinition;
  item: T;
  change: (item: T) => void;
}) {
  const { start, end, branches } = definition;
  function set<K extends keyof AtlasWindow>(key: K, value: AtlasWindow[K]) {
    const next = { ...item };
    const fields: AtlasWindow = next;
    if (value === undefined || value === '') delete fields[key];
    else fields[key] = value;
    change(next);
  }
  const summary = [
    item.branch,
    item.from !== undefined || item.until !== undefined
      ? [item.from ?? start, item.until ?? end].map((date) => (Number.isFinite(date) ? date : '…')).join(' – ')
      : '',
    item.spoiler || item.chapter !== undefined || item.choice ? m.editor_behavior_spoiler() : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <NativeDisclosure data-window="" label={[m.atlas_studio_visibility(), summary].filter(Boolean).join(' · ')}>
      <div className="grid min-w-0 gap-3">
        {branches.length ? (
          <ChoiceField
            label={m.atlas_studio_branch()}
            value={item.branch}
            empty={m.atlas_studio_all()}
            options={branches.map((name) => ({ value: name, label: name }))}
            change={(value) => set('branch', value)}
          />
        ) : null}
        <FormFields>
          <NumberField
            optional
            label={m.atlas_studio_from()}
            min={start}
            max={item.until ?? end}
            value={item.from}
            change={(value) => set('from', value)}
          />
          <NumberField
            optional
            label={m.atlas_studio_until()}
            min={item.from ?? start}
            max={end}
            value={item.until}
            change={(value) => set('until', value)}
          />
        </FormFields>
        <label className="flex min-h-10 items-center gap-3">
          <Checkbox checked={item.spoiler ?? false} onCheckedChange={(value) => set('spoiler', value || undefined)} />
          {m.atlas_studio_spoiler()}
        </label>
        <FormFields>
          <NumberField
            optional
            label={m.atlas_studio_chapter()}
            min={1}
            max={1_000_000}
            value={item.chapter}
            change={(value) => set('chapter', value)}
          />
          <label className={fieldStyle}>
            {m.atlas_studio_choice()}
            <Input
              dir="auto"
              maxLength={128}
              value={item.choice ?? ''}
              onChange={(e) => set('choice', e.currentTarget.value)}
            />
          </label>
        </FormFields>
        <p className="text-muted-foreground">{m.atlas_studio_disclosure()}</p>
      </div>
    </NativeDisclosure>
  );
}

export function RemoveItem({ label, detail, remove }: { label: string; detail: string; remove: () => void }) {
  const [open, show] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={show}>
      <AlertDialogTrigger
        render={<Button type="button" size="sm" className={actionSize + ' text-destructive'} variant="ghost" />}
      >
        <Trash2 aria-hidden />
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}</AlertDialogTitle>
          <AlertDialogDescription>{detail}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className={actionSize}
            onClick={() => {
              show(false);
              remove();
            }}
          >
            {m.library_remove()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
