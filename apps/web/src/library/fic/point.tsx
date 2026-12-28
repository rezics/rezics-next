import type { FicPoint } from '@rezics/operations/fic';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCallback, useEffect, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { comparisonHref } from '../../features/catalogue/subject-comparison/address';
import { subjectHref } from '../../subject/subject-href';
import { ResourceIdentifier } from '../../resource-identifier';
import { editCopy } from './edit-copy';
import { type Locale, getLocale } from '../../paraglide/runtime.js';
import { lookupSubjectPreviews } from '../../subject/preview-lookup';
import { searchSubjectChoices, type SubjectChoice } from '../../subject/choice-search';
import { ficCopy } from './copy';
import { useFic } from './visit';

function ordinal(at: number, kind: FicPoint['unit'], locale: Locale) {
  const number = at.toLocaleString(locale);
  const unit = ficCopy[locale][kind];
  if (kind === 'route') return unit + ' ' + number;
  return /^zh|^ja/.test(locale) ? '第' + number + unit : locale === 'ko' ? number + unit : unit + ' ' + number;
}

export function formatChapter(at: number, locale: Locale, total?: number) {
  return ordinal(at, 'chapter', locale) + (total ? ' / ' + total.toLocaleString(locale) : '');
}

export function formatFicPoint(point: FicPoint, locale: Locale) {
  return point.version + ' · ' + ordinal(point.chapter, point.unit, locale);
}

export function FicOriginalLinks({ waiting, canon }: { waiting: FicPoint; canon?: FicPoint | undefined }) {
  const id = waiting.subjectId;
  if (!id) return null;
  const locale = getLocale();
  const text = ficCopy[locale];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      <a
        className="ui-control inline-flex items-center text-destination underline"
        target="_blank"
        rel="noreferrer"
        href={subjectHref({ id, label: '' }, locale).href}
      >
        {text.edition}
      </a>
      <ResourceIdentifier value={id} label={text.edition} />
      {canon?.subjectId && canon.subjectId !== id && (
        <a
          className="ui-control inline-flex items-center text-destination underline"
          target="_blank"
          rel="noreferrer"
          href={comparisonHref(locale, { left: id, right: canon.subjectId })}
        >
          {editCopy[locale].compare}
        </a>
      )}
    </div>
  );
}

export function FicChoice<Value extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean | undefined;
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-sm font-medium">{label}</span>
      <Select<string, false>
        value={value}
        disabled={!!disabled}
        onValueChange={(next) => {
          const option = options.find((item) => item.value === next);
          if (option) onChange(option.value);
        }}
      >
        <SelectTrigger className="ui-control w-full min-w-0" aria-label={label}>
          <SelectValue>{options.find((item) => item.value === value)?.label}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Saved identities never change when previews redirect or disappear. Only a reader changes a pointer. */
export function FicSubjects({
  label,
  ids,
  characters,
  onChange,
  disabled,
}: {
  label: string;
  ids: readonly string[];
  characters?: boolean;
  onChange: (ids: string[]) => void;
  disabled?: boolean | undefined;
}) {
  const { shelf } = useFic();
  const [known, setKnown] = useState<SubjectChoice[]>([]);
  const search = useCallback(
    (text: string, signal: AbortSignal) =>
      searchSubjectChoices(text, signal, characters ? 'wd:Q95074' : undefined, shelf.isCurrent),
    [shelf, characters],
  );
  const selection = ids.join(',');
  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    const keys = selection.split(',');
    void lookupSubjectPreviews(keys, controller.signal)
      .then((previews) => {
        if (controller.signal.aborted || !shelf.isCurrent()) return;
        setKnown((before) =>
          keys.flatMap((id) => {
            const item = previews.get(id);
            if (!item) return before.filter((choice) => choice.id === id);
            return [{ id, title: item.title, types: item.types, typeLabel: item.typeLabel ?? '', cover: item.cover }];
          }),
        );
      })
      .catch(() => {
        /* The user can still unlink or replace an unavailable choice. */
      });
    return () => controller.abort();
  }, [selection, shelf]);
  return (
    <div className="grid min-w-0 gap-1">
      <span className="font-medium">{label}</span>
      <EntityPicker
        search={search}
        src={coverSrc}
        label={label}
        value={ids.map(
          (id) =>
            known.find((x) => x.id === id) ?? {
              id,
              title: shortenIdentifier(id, ids),
              typeLabel: '',
              types: [],
              cover: null,
            },
        )}
        onValueChange={(next) => {
          if (!shelf.isCurrent()) return;
          const selected = characters ? next.slice(0, 16) : next.slice(-1);
          setKnown(selected);
          onChange(selected.map((item) => item.id));
        }}
        disabled={!!disabled}
      />
    </div>
  );
}

export function FicPointFields({
  label,
  value,
  onChange,
  disabled,
  initial,
}: {
  label: string;
  value: FicPoint | undefined;
  onChange: (point: FicPoint | undefined) => void;
  disabled?: boolean | undefined;
  initial?: FicPoint | undefined;
}) {
  const text = ficCopy[getLocale()];
  return (
    <fieldset className="min-w-0 space-y-2 text-sm" disabled={disabled}>
      <label className="ui-control inline-flex cursor-pointer items-center gap-2 font-medium">
        <NativeCheckbox
          checked={!!value}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? initial
                  ? { ...initial, chapter: 0 }
                  : { version: '', unit: 'chapter', chapter: 0 }
                : undefined,
            )
          }
        />
        {label}
      </label>
      {value && (
        <div className="space-y-3 border-s-2 ps-4">
          <label className="grid gap-1 font-medium">
            {text.version}
            <Input
              required
              autoComplete="off"
              maxLength={160}
              value={value.version}
              onChange={(event) => onChange({ ...value, version: event.target.value })}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <FicChoice
              label={text.unit}
              disabled={disabled}
              value={value.unit}
              options={(['chapter', 'episode', 'volume', 'route'] as const).map((unit) => ({
                value: unit,
                label: text[unit],
              }))}
              onChange={(unit) => onChange({ ...value, unit })}
            />
            <label className="grid gap-1 font-medium">
              {text.point}
              <Input
                type="number"
                inputMode="numeric"
                required
                min={0}
                max={1000000}
                value={Number.isFinite(value.chapter) ? value.chapter : ''}
                onChange={(event) => onChange({ ...value, chapter: event.target.valueAsNumber })}
              />
            </label>
          </div>
          <FicSubjects
            label={text.edition}
            disabled={disabled}
            ids={value.subjectId ? [value.subjectId] : []}
            onChange={([subjectId]) => {
              const { subjectId: _old, ...point } = value;
              onChange(subjectId ? { ...point, subjectId } : point);
            }}
          />
        </div>
      )}
    </fieldset>
  );
}
