import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Labels } from '../subject/public-labels';
import type { BenchmarkCommand } from '@rezics/document/benchmarks';
import type { BenchmarkDetail, BenchmarkTaskPage, BenchmarkTarget } from '@rezics/document/benchmark-tasks';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField, type ChoiceFieldProps } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { createContext, useId, type ComponentProps } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export const BenchmarkVisit = createContext<{ id: string; headers?: Record<string, string> }>({ id: '' });
export type Send = (command: BenchmarkCommand, confirmed?: () => void, labels?: Labels) => void;
export type Providers = BenchmarkTaskPage['providers'];
export const row = 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2';
export const columns = 'grid min-w-0 gap-4 sm:grid-cols-2';
export const help = 'text-sm leading-relaxed text-muted-foreground';
export const heading = 'text-xl font-semibold tracking-tight';
export const link =
  'ui-touch-target inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline';
export const prose = 'whitespace-pre-wrap text-sm leading-relaxed wrap-anywhere';

export function href(
  query: {
    subjectId?: string;
    releaseId?: string;
    id?: string;
    publish?: string;
    compare?: string;
    view?: 'reports';
    mine?: '1';
    against?: string;
    scoreFor?: string;
    releaseA?: string;
    releaseB?: string;
    sheet?: '1';
    baseline?: string;
  } = {},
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

export const taskName = (index: number) => m.benchmark_task({ n: String(index + 1) });

export const targetKey = ({ releaseId, provider }: BenchmarkTarget) => JSON.stringify([releaseId, provider]);

export function modelOptions(models: readonly BenchmarkTarget[], labels: Labels) {
  const peers = identityPeers(
    models,
    (model) => model.releaseId,
    (model) => [labels.get(model.releaseId) ?? '', model.provider],
  );
  return Object.fromEntries(
    models.map((model) => {
      const name = labels.get(model.releaseId);
      const tie = peers.get(model.releaseId);
      const code = !name || tie ? shortenIdentifier(model.releaseId, tie) : '';
      return [targetKey(model), [name, model.provider, code].filter(Boolean).join(' · ')];
    }),
  );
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
  options,
  ...props
}: Omit<ChoiceFieldProps, 'items'> & { label: string; options: Record<string, string> }) {
  return <ChoiceField {...props} items={Object.entries(options).map(([value, label]) => ({ value, label }))} />;
}

export { SubjectField } from '../subject/choice-field';

export function value(form: FormData, field: string) {
  return String(form.get(field) ?? '');
}
