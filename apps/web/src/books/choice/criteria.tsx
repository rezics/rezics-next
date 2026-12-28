import type { ReadingPlan } from '@rezics/operations/reading-choice';
import {
  readingMoods,
  readingWarnings,
  readingPaces,
  readingDifficulties,
  readingFocuses,
} from '@rezics/operations/reading-signals';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { signalCopy } from '../../library/reading-signals/copy';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import { choiceCopy } from './copy';

type Props = { plan: ReadingPlan; change: (plan: ReadingPlan) => void };
const languages = ['zh', 'zh-Hans', 'zh-Hant', 'en', 'ja', 'ko', 'de', 'fr', 'es', 'it', 'pt', 'ru', 'ar', 'hi'];
const pair = 'grid min-w-0 gap-x-3 gap-y-2 sm:grid-cols-2';
const labelStyle = 'grid min-w-0 content-start gap-1 text-sm font-medium';

function Multiple<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly T[];
  value: T[];
  onChange: (next: T[]) => void;
}) {
  const names = signalCopy[getLocale()];
  const id = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="grid min-w-0 grid-cols-2 gap-x-2 sm:grid-cols-3">
        {items.map((item) => (
          <label
            key={item}
            htmlFor={id + item}
            className="ui-touch-target flex min-w-0 cursor-pointer items-center gap-2 py-1 leading-snug"
          >
            <Checkbox
              id={id + item}
              checked={value.includes(item)}
              onCheckedChange={(checked) => onChange(checked ? [...value, item] : value.filter((v) => v !== item))}
            />
            <span className="min-w-0 wrap-anywhere">{names[item as keyof typeof names]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function filterSummary(plan: ReadingPlan) {
  const locale = getLocale();
  const labels = signalCopy[locale];
  const copy = choiceCopy[locale];
  const list = (items: string[]) => new Intl.ListFormat(locale, { style: 'short' }).format(items);
  const preference = (level: 'prefer' | 'require') => {
    const selected = [
      ...(plan.purchased === level ? [copy.purchased] : plan.owned === level ? [copy.own] : []),
      ...(plan.unread === level ? [copy.unread] : []),
    ];
    return selected.length ? copy[level] + ' ' + list(selected) : '';
  };
  return [
    plan.language && (languageName(plan.language, locale) ?? plan.language),
    plan.maxCharacters !== null &&
      '≤ ' + m.book_overview_characters({ count: plan.maxCharacters.toLocaleString(locale) }),
    ...plan.moods.map((item) => labels[item]),
    plan.pace && labels[plan.pace],
    plan.difficulty && labels[plan.difficulty],
    ...plan.focus.map((item) => labels[item]),
    plan.avoid.length > 0 && copy.avoid + ' ' + list(plan.avoid.map((item) => labels[item])),
    preference('require'),
    preference('prefer'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Criteria({ plan, change }: Props) {
  const locale = getLocale();
  const copy = choiceCopy[locale];
  const labels = signalCopy[locale];
  const custom = !!plan.language && !languages.includes(plan.language);
  const [other, setOther] = useState(custom);
  const [length, setLength] = useState(plan.maxCharacters?.toString() ?? '');
  const any = { value: '' as const, label: copy.any };
  const preference = (['any', 'prefer', 'require'] as const).map((value) => ({ value, label: copy[value] }));
  const typed = other || custom;
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className={pair}>
        <div className="grid min-w-0 content-start gap-2">
          <ChoiceField
            label={copy.language}
            wrap
            value={typed ? 'other' : (plan.language ?? '')}
            items={[
              any,
              ...languages.map((code) => ({ value: code, label: languageName(code, locale) ?? code })),
              { value: 'other', label: copy.other },
            ]}
            onValueChange={(selected) => {
              setOther(selected === 'other');
              change({ ...plan, language: selected === 'other' ? '' : selected || null });
            }}
          />
          {typed && (
            <Input
              aria-label={copy.other}
              placeholder="nl, pt-BR…"
              maxLength={35}
              autoComplete="off"
              value={plan.language ?? ''}
              onChange={(event) => change({ ...plan, language: event.currentTarget.value.trim() })}
            />
          )}
        </div>
        <label className={labelStyle}>
          {copy.max}
          <Input
            inputMode="numeric"
            placeholder={copy.any}
            value={length}
            maxLength={16}
            autoComplete="off"
            onChange={(event) => {
              const text = event.currentTarget.value;
              setLength(text);
              change({ ...plan, maxCharacters: text === '' ? null : /^\d+$/.test(text) ? Number(text) : 0 });
            }}
          />
        </label>
      </div>
      <Multiple
        label={labels.moods}
        value={plan.moods}
        items={readingMoods}
        onChange={(moods) => change({ ...plan, moods })}
      />
      <div className={pair}>
        <ChoiceField
          label={labels.pace}
          items={[any, ...readingPaces.map((value) => ({ value, label: labels[value] }))]}
          value={plan.pace ?? ''}
          onValueChange={(pace) => change({ ...plan, pace: pace || null })}
        />
        <ChoiceField
          label={labels.difficulty}
          items={[any, ...readingDifficulties.map((value) => ({ value, label: labels[value] }))]}
          value={plan.difficulty ?? ''}
          onValueChange={(difficulty) => change({ ...plan, difficulty: difficulty || null })}
        />
      </div>
      <Multiple
        label={labels.focus}
        value={plan.focus}
        items={readingFocuses}
        onChange={(focus) => change({ ...plan, focus })}
      />
      <Multiple
        label={copy.avoid}
        value={plan.avoid}
        items={readingWarnings}
        onChange={(avoid) => change({ ...plan, avoid })}
      />
      <div className={pair}>
        <ChoiceField
          label={copy.own}
          items={preference}
          value={plan.owned}
          onValueChange={(owned) => change({ ...plan, owned })}
        />
        <ChoiceField
          label={copy.purchased}
          items={preference}
          value={plan.purchased}
          onValueChange={(purchased) => change({ ...plan, purchased })}
        />
        <ChoiceField
          label={copy.unread}
          items={preference}
          value={plan.unread}
          onValueChange={(unread) => change({ ...plan, unread })}
        />
      </div>
    </div>
  );
}

export function Unresolved({ plan, change }: Props) {
  if (!plan.unresolved.length) return null;
  const copy = choiceCopy[getLocale()];
  return (
    <div className="space-y-1 border-s-2 ps-3 text-sm">
      <p className="font-medium">{copy.unsupported}</p>
      {plan.unresolved.map((item) => (
        <div key={item} className="flex items-center gap-2">
          <bdi className="min-w-0 flex-1 wrap-anywhere">{item}</bdi>
          <Button
            size="icon"
            variant="ghost"
            type="button"
            className="ui-touch-target"
            aria-label={copy.remove + ' · ' + item}
            onClick={() => change({ ...plan, unresolved: plan.unresolved.filter((v) => v !== item) })}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
    </div>
  );
}
