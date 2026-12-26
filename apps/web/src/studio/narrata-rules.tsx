import { Plus, X } from 'lucide-react';
import { useRef } from 'react';
import { choiceLimits, type ChoiceOption, type Condition, type Effect } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime';
import type { ChoiceCopy } from './narrata-choice-copy';

const comparisons = { eq: '=', ne: '≠', lt: '<', le: '≤', gt: '>', ge: '≥' };
const conditions = ['visibleIf', 'enabledIf'] as const;
const groups = [...conditions, 'effects'] as const;
type Group = (typeof groups)[number];

function Rules<R extends Condition | Effect>({
  name,
  rules,
  operations,
  copy,
  initial,
  onChange,
}: {
  name: Group;
  rules: R[];
  operations: Record<R['op'], string>;
  copy: ChoiceCopy;
  initial: R;
  onChange: (rules: R[]) => void;
}) {
  const lastCounter = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="min-w-0 space-y-1.5">
      <legend className={rules.length ? 'mb-1 font-medium' : 'sr-only'}>{copy[name]}</legend>
      {rules.map((rule, index) => {
        const change = (next: R) => onChange(rules.map((item, i) => (i === index ? next : item)));
        return (
          <div
            key={index}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(4rem,6rem)_auto] items-center gap-1"
          >
            <Input
              required
              ref={index === rules.length - 1 ? lastCounter : null}
              aria-label={copy.key}
              placeholder={copy.key}
              maxLength={choiceLimits.key}
              value={rule.key}
              onChange={(event) => change({ ...rule, key: event.target.value })}
              onBlur={() => {
                if (rule.key !== rule.key.trim()) change({ ...rule, key: rule.key.trim() });
              }}
            />
            <NativeSelect
              aria-label={copy.op}
              value={rule.op}
              onChange={(event) => change({ ...rule, op: event.target.value })}
            >
              {Object.entries(operations).map(([op, label]) => (
                <NativeSelectOption key={op} value={op}>
                  {String(label)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Input
              required
              aria-label={copy.value}
              type="number"
              step={1}
              min={-choiceLimits.integer}
              max={choiceLimits.integer}
              value={Number.isFinite(rule.value) ? rule.value : ''}
              onChange={(event) => change({ ...rule, value: event.target.valueAsNumber })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              aria-label={copy.removeRule}
              onClick={() => onChange(rules.filter((_, i) => i !== index))}
            >
              <X aria-hidden />
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        disabled={rules.length >= choiceLimits.rules}
        onClick={() => {
          onChange([...rules, initial]);
          requestAnimationFrame(() => lastCounter.current?.focus());
        }}
      >
        <Plus aria-hidden />
        {copy[name]}
      </Button>
    </fieldset>
  );
}

export function OptionRules({
  option,
  copy,
  locale,
  language,
  update,
}: {
  option: ChoiceOption;
  copy: ChoiceCopy;
  locale: Locale;
  language: string;
  update: (patch: Partial<ChoiceOption>) => void;
}) {
  const count = groups.reduce((sum, group) => sum + (option[group]?.length ?? 0), 0);
  return (
    <NativeDisclosure label={copy.advanced + (count ? ' · ' + count : '')}>
      <div className="grid min-w-0 gap-3">
        <label className="grid gap-1">
          {copy.reply}
          <Textarea
            lang={language}
            maxLength={choiceLimits.reply}
            value={option.reply ?? ''}
            onChange={(event) => update({ reply: event.target.value })}
          />
        </label>
        <p className="text-muted-foreground">{copy.rulesHelp}</p>
        {conditions.map((group) => (
          <Rules<Condition>
            key={group}
            name={group}
            copy={copy}
            operations={comparisons}
            initial={{ key: '', op: 'ge', value: 1 }}
            rules={option[group] ?? []}
            onChange={(rules) => update({ [group]: rules })}
          />
        ))}
        {option.enabledIf?.length || option.disabledReason ? (
          <label className="grid gap-1">
            {copy.disabledReason}
            <Input
              lang={language}
              value={option.disabledReason ?? ''}
              maxLength={choiceLimits.label}
              onChange={(event) => update({ disabledReason: event.target.value })}
            />
          </label>
        ) : null}
        <Rules<Effect>
          name="effects"
          copy={copy}
          operations={{ set: copy.set, add: copy.add }}
          initial={{ key: '', op: 'add', value: 1 }}
          rules={option.effects ?? []}
          onChange={(effects) => update({ effects })}
        />
        <label className="grid min-w-0 gap-1 text-muted-foreground">
          {m.atlas_embed_title({}, { locale })} · {m.atlas_studio_choice({}, { locale })}
          <Input
            className="font-mono text-xs"
            dir="ltr"
            readOnly
            value={option.id}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
          />
        </label>
      </div>
    </NativeDisclosure>
  );
}
