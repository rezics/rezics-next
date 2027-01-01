import { decimalParts, parseDecimalAmount } from '@rezics/money';
import type { OpeningCommand, OpeningQuery, OpeningPublicActivity, StandingPreferences } from '@rezics/openings';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';

export type Address = Omit<OpeningQuery, 'cursor'> & { edit?: 'create' | 'revise' | 'request' | 'standing' | 'studio' };
export type Actions = {
  send: (command: OpeningCommand, saved?: () => void, duplicate?: (id: string) => void) => void;
  locked: boolean;
};
export const line = 'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2';
export const grid = 'grid min-w-0 gap-4 @xl:grid-cols-2';
export const section = 'grid min-w-0 content-start gap-3 border-t py-5';
export const help = 'text-sm leading-relaxed text-muted-foreground';
export const heading = 'text-lg font-semibold tracking-tight';
export const link =
  'ui-touch-target inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline';
export const action = 'ui-control h-auto max-w-full whitespace-normal py-2 text-center leading-snug';

export function href(search: Address = {}) {
  const params = new URLSearchParams(search).toString();
  return '/' + getLocale() + '/openings' + (params ? '?' + params : '');
}

export function OpeningLink({
  search,
  ...props
}: Omit<ComponentProps<typeof ShellPathLink>, 'path' | 'href' | 'search'> & { search: Address }) {
  return <ShellPathLink {...props} href={href(search)} path="/openings" search={search} />;
}

export function Text({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input required id={id} {...props} />
    </Field>
  );
}

export function Check({ children, ...props }: ComponentProps<typeof Checkbox> & { children: ReactNode }) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="min-w-0 gap-2">
      <Checkbox id={id} {...props} />
      <FieldLabel className="min-h-9 min-w-0 grow cursor-pointer leading-snug" htmlFor={id}>
        {children}
      </FieldLabel>
    </Field>
  );
}

export type Unit = { currency: string; exponent: number };
export function money(unit: Unit, amount: number) {
  return new Intl.NumberFormat(getLocale(), {
    style: 'currency',
    currency: unit.currency,
    minimumFractionDigits: unit.exponent,
    maximumFractionDigits: unit.exponent,
  }).format(amount === 0 ? 0 : amount / 10 ** unit.exponent);
}

export function minor(data: FormData, name: string, exponent: number) {
  const parsed = parseDecimalAmount(data.get(name), exponent);
  return parsed.ok ? parsed.value : NaN;
}

export function Amount({
  label,
  name,
  unit,
  initial,
  required = true,
}: {
  label: string;
  name: string;
  unit: Unit;
  initial?: number | undefined;
  required?: boolean;
}) {
  const parts = decimalParts(initial, unit.exponent);
  const digits = unit.exponent;
  const value = parts.ok
    ? String(parts.value.whole) + (digits ? '.' + String(parts.value.fraction).padStart(digits, '0') : '')
    : '';
  return (
    <Text
      label={label + ' · ' + unit.currency}
      required={required}
      name={name}
      type="number"
      inputMode="decimal"
      min={0}
      max={1e9 / 10 ** digits}
      step={10 ** -digits}
      defaultValue={value}
    />
  );
}

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function when(ms: number, timeZone: string) {
  return new Date(ms).toLocaleString(getLocale(), { timeZone, dateStyle: 'medium', timeStyle: 'short' });
}

export function span({ start, end }: { start: number; end: number }, timeZone: string) {
  return new Intl.DateTimeFormat(getLocale(), { timeZone, dateStyle: 'medium', timeStyle: 'short' }).formatRange(
    start,
    end,
  );
}

export function localInput(ms: number | undefined, timeZone: string) {
  if (ms === undefined) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms);
  const field = (name: string) => parts.find((part) => part.type === name)?.value;
  return field('year') + '-' + field('month') + '-' + field('day') + 'T' + field('hour') + ':' + field('minute');
}

export function value(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim();
}

// A venue clock can skip or repeat a minute. Accept only a unique instant.
export function instant(data: FormData, name: string, zone: string) {
  const input = value(data, name);
  const stamp = Date.parse(input + 'Z');
  if (!Number.isFinite(stamp)) return NaN;
  const offsets = new Set(
    [stamp - 86400000, stamp, stamp + 86400000].map((point) => Date.parse(localInput(point, zone) + 'Z') - point),
  );
  const matches = [...offsets].map((offset) => stamp - offset).filter((point) => localInput(point, zone) === input);
  return matches.length === 1 ? matches[0]! : NaN;
}

export function activityName(activity: { title: string; version: string; room: string }) {
  return [activity.title, activity.version, activity.room].join(' · ');
}

export function activityLabel(activities: OpeningPublicActivity[], activity: OpeningPublicActivity) {
  const peers = identityPeers(
    activities,
    (a) => a.id,
    (a) => [a.title, a.version, a.room],
  ).get(activity.id);
  return activityName(activity) + (peers ? ' · ' + shortenIdentifier(activity.id, peers) : '');
}

type RequestTerms = Omit<StandingPreferences, 'experienceVersion' | 'region' | 'subjectId'>;
export function availability({ from, until, timezone }: RequestTerms) {
  if (from === undefined && until === undefined) return m.access_no_time_limit();
  const dates =
    from === undefined
      ? m.access_no_start({ end: when(until!, timezone) })
      : until === undefined
        ? m.access_no_end({ start: when(from, timezone) })
        : span({ start: from, end: until }, timezone);
  return dates + ' · ' + timezone;
}

export function constraints(p: RequestTerms) {
  return [
    m.library_team_seats() + ' · ' + p.seats,
    m.opening_ceiling() + ' · ' + money(p, p.ceiling) + ' ' + p.currency,
    ...(p.bid !== undefined ? [m.opening_bid() + ' · ' + money(p, p.bid)] : []),
    m.opening_notice() + ' · ' + p.noticeHours,
    availability(p),
  ];
}
