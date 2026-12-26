import type { BenchmarkCommand, BenchmarkDetail, BenchmarkPage } from '@rezics/document/benchmarks';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState, type ComponentProps } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { contentSubjectPreset, searchContentSubjects } from '../threads/content-subject-search';

export type Send = (command: BenchmarkCommand, confirmed?: () => void) => void;
export type Providers = BenchmarkPage['providers'];
export const row = 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2';
export const columns = 'grid min-w-0 gap-4 sm:grid-cols-2';
export const help = 'text-sm leading-relaxed text-muted-foreground';
export const heading = 'text-xl font-semibold tracking-tight';
export const link =
  'ui-touch-target inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline';
export const prose = 'whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere';

export function href(
  query: { subjectId?: string; releaseId?: string; id?: string; publish?: string; compare?: string; view?: 'reports'; against?: string; baseline?: string } = {},
) {
  const search = new URLSearchParams(query).toString();
  return '/' + getLocale() + '/benchmarks' + (search ? '?' + search : '');
}

export function number(value: number | null | undefined, digits = 3) {
  return value == null ? '—' : value.toLocaleString(getLocale(), { maximumFractionDigits: digits });
}

export function date(value: string) {
  return new Date(value).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

export function modes() {
  return {
    judgment: m.benchmark_judgment(),
    exact: m.benchmark_exact(),
    rubric: m.benchmark_judge(),
    arena: m.benchmark_arena(),
    reported: m.benchmark_reported(),
  } satisfies Record<BenchmarkDetail['mode'], string>;
}

export function outputTypes() {
  return {
    text: m.benchmark_text(),
    code: m.benchmark_code(),
    image: m.benchmark_image(),
    video: m.benchmark_video(),
  } satisfies Record<BenchmarkDetail['outputType'], string>;
}

export function Text({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} {...props} />
    </Field>
  );
}

export function Multiline({ label, ...props }: ComponentProps<typeof Textarea> & { label: string }) {
  const id = useId();
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea id={id} {...props} />
    </Field>
  );
}

export function Select({
  label,
  options,
  ...props
}: ComponentProps<typeof NativeSelect> & {
  label: string;
  options: Record<string, string>;
}) {
  const id = useId();
  return (
    <Field className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect id={id} className="w-full min-w-0" {...props}>
        {Object.entries(options).map(([value, text]) => (
          <NativeSelectOption key={value} value={value}>
            {text}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

export function SubjectField({
  label,
  type,
  name,
  initial,
  onSelect,
  disabled,
}: {
  label: string;
  type?: string;
  name?: string;
  initial?: { id: string; label: string };
  onSelect?: (id: string) => void;
  disabled?: boolean;
}) {
  const [selection, setSelection] = useState<EntityPickerSubject[]>();
  const [manual, setManual] = useState(false);
  const [direct, setDirect] = useState(initial?.id ?? '');
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(direct);
  const value = selection ?? (initial ? [contentSubjectPreset(initial.id, initial.label)] : []);
  return (
    <div className="grid min-w-0 gap-1.5 text-sm font-medium">
      <div className={row + ' justify-between'}>
        <span>{label}</span>
        <Button type="button" size="sm" variant="ghost" disabled={!!disabled} onClick={() => setManual(!manual)}>
          {manual ? m.nav_search() : m.bd_collection_use()}
        </Button>
      </div>
      {manual ? (
        <div className="grid gap-2">
          <Text
            label={m.draft_preview_subject_id()}
            value={direct}
            required
            disabled={!!disabled}
            pattern="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
            onChange={(e) => setDirect(e.currentTarget.value.trim().toLowerCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && onSelect && valid) {
                e.preventDefault();
                onSelect(direct);
              }
            }}
          />
          {onSelect && (
            <Button
              type="button"
              className="justify-self-start"
              disabled={disabled || !valid}
              onClick={() => onSelect(direct)}
            >
              {m.exposure_open()}
            </Button>
          )}
        </div>
      ) : (
        <EntityPicker
          label={label}
          disabled={!!disabled}
          multiple={false}
          value={value}
          src={coverSrc}
          search={(text, signal) => searchContentSubjects(text, signal, type)}
          onValueChange={(next) => {
            setSelection(next);
            if (next[0]) onSelect?.(next[0].id);
          }}
        />
      )}
      {name && <input type="hidden" name={name} value={manual ? direct : (value[0]?.id ?? '')} />}
    </div>
  );
}

export function value(form: FormData, field: string) {
  return String(form.get(field) ?? '');
}
