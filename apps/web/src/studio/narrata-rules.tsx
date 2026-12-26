import { Plus, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import {
  choiceLimits,
  choiceMemoryKey,
  readChoice,
  readVariant,
  type ChoiceOption,
  type Condition,
  type Effect,
} from '@rezics/narrata';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { authorCopy } from './narrata-author-copy';
import { OptionPicker, chapterTitle } from './narrata-book-picker';
import { choiceCopy } from './narrata-choice-copy';
import type { ChoiceHost } from './narrata-choice-view';
import type { DraftSource } from './narrata-draft';
import { comparisons, ruleLabel } from './narrata-rule-text';

const conditions = ['visibleIf', 'enabledIf'] as const;
const groups = [...conditions, 'effects'] as const;
type Group = (typeof groups)[number] | 'when';
type Rule = Condition | Effect;

function names(body: DocumentSnapshot) {
  const keys = new Map<string, 'flag' | 'counter'>();
  const add = (rules?: Rule[]) =>
    rules?.forEach(({ key, op, value }) => {
      if (key.startsWith('picked:') || keys.get(key) === 'counter') return;
      keys.set(key, (op === 'set' || op === 'eq') && (value === 0 || value === 1) ? 'flag' : 'counter');
    });
  for (const block of body.doc.content ?? []) {
    for (const option of readChoice(block)?.options ?? []) for (const group of groups) add(option[group]);
    for (const alt of readVariant(block)?.alternatives ?? []) add(alt.when);
  }
  return keys;
}

const Vocabulary = createContext<{
  host: ChoiceHost;
  list: string;
  remembered: Map<string, string>;
} | null>(null);

export function RuleVocabulary({ host, children }: { host: ChoiceHost; children: ReactNode }) {
  const list = useId();
  const [body] = useState(host.body);
  const [suggestions] = useState(() => (body ? [...names(body).keys()] : []));
  const [remembered] = useState(() => {
    const labels = new Map<string, string>();
    if (host.occurrenceId) {
      for (const block of body?.doc.content ?? []) {
        for (const option of readChoice(block)?.options ?? [])
          if (option.remember) labels.set(choiceMemoryKey(host.occurrenceId, option.id), option.label);
      }
    }
    return labels;
  });
  return (
    <Vocabulary.Provider value={{ host, list, remembered }}>
      <datalist id={list}>
        {suggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {children}
    </Vocabulary.Provider>
  );
}

/** Resolve a saved reference only when its row is visible, including after a disclosure opens. */
function LinkedOption({ memory, replace }: { memory: string; replace: () => void }) {
  const { host, remembered } = useContext(Vocabulary)!;
  const words = authorCopy[host.locale];
  const [label, set] = useState(() => remembered.get(memory));
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (label || !ref.current || !host.draft) return;
    const [occurrenceId, optionId] = memory.slice('picked:'.length).split('/');
    if (!occurrenceId || !optionId || occurrenceId === host.occurrenceId) {
      set(words.unavailable);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const source = host.draft();
    async function lookup() {
      try {
        const chapter = await source.chapter(occurrenceId!, null, signal);
        const { body } = await source.read(chapter, signal, true);
        const option = (body.doc.content ?? [])
          .flatMap((block) => readChoice(block)?.options ?? [])
          .find((o) => o.id === optionId);
        if (!option?.remember) throw new Error('Missing choice');
        if (!signal.aborted) {
          const name = chapterTitle(chapter) + ' · ' + option.label;
          remembered.set(memory, name);
          set(name);
        }
      } catch {
        if (!signal.aborted) set(words.unavailable);
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      void lookup();
    });
    observer.observe(ref.current);
    return () => {
      controller.abort();
      observer.disconnect();
    };
  }, [host, label, memory, remembered, words]);
  return (
    <Button
      type="button"
      variant="link"
      ref={ref}
      data-rule-key
      disabled={!host.draft}
      onClick={replace}
      className="ui-control h-auto min-w-0 justify-start px-0 text-start whitespace-normal wrap-anywhere"
    >
      {label ?? words.linked}
    </Button>
  );
}

function RuleFields({
  rule,
  effect,
  change,
  remove,
  replace,
}: {
  rule: Rule;
  effect: boolean;
  change: (rule: Rule) => void;
  remove: () => void;
  replace: () => void;
}) {
  const { host, list } = useContext(Vocabulary)!;
  const copy = choiceCopy[host.locale];
  const words = authorCopy[host.locale];
  const linked = rule.key.startsWith('picked:');
  const [numeric, forceNumeric] = useState(false);
  const flag = !numeric && rule.op === (effect ? 'set' : 'eq') && (rule.value === 0 || rule.value === 1);
  const options = effect ? { set: copy.set, add: copy.add } : comparisons;
  return (
    <div
      data-rule-row
      className={
        flag
          ? 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1'
          : 'grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 sm:grid-cols-[minmax(0,1fr)_auto_auto] [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1'
      }
    >
      {linked ? (
        <LinkedOption key={rule.key} memory={rule.key} replace={replace} />
      ) : (
        <Input
          required
          data-rule-key
          aria-label={flag ? words.name : copy.key}
          list={list}
          placeholder={flag ? words.flagHint : words.counterHint}
          className="w-full min-w-0"
          pattern="(?!picked:).*"
          maxLength={choiceLimits.key}
          value={rule.key}
          onChange={(event) => change({ ...rule, key: event.target.value })}
          onBlur={() => {
            if (rule.key !== rule.key.trim()) change({ ...rule, key: rule.key.trim() });
          }}
        />
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <ChoiceField
          data-rule-value
          aria-label={copy.op}
          className="max-w-36"
          wrap
          value={flag ? String(rule.value) : rule.op}
          items={[
            { value: '1', label: effect ? words.recall : linked ? words.chosen : words.yes },
            { value: '0', label: effect ? words.forget : linked ? words.skipped : words.no },
            ...(!linked || !flag ? Object.entries(options).map(([value, label]) => ({ value, label })) : []),
          ]}
          onValueChange={(op) => {
            const preset = op === '1' || op === '0';
            forceNumeric(!preset);
            change(
              preset
                ? { key: rule.key, op: effect ? 'set' : 'eq', value: Number(op) }
                : { ...rule, op: op as Rule['op'] },
            );
          }}
        />
        {!flag ? (
          <Input
            required
            className="min-w-16 flex-1 sm:w-28 sm:flex-initial"
            aria-label={copy.value}
            type="number"
            step={1}
            min={-choiceLimits.integer}
            max={choiceLimits.integer}
            value={Number.isFinite(rule.value) ? rule.value : ''}
            onChange={(event) => change({ ...rule, value: event.target.valueAsNumber })}
          />
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="ui-touch-target"
        aria-label={copy.removeRule}
        onClick={remove}
      >
        <X aria-hidden />
      </Button>
    </div>
  );
}

export function Rules<R extends Rule>({
  name,
  rules,
  onChange,
}: {
  name: Group;
  rules: R[];
  onChange: (rules: R[]) => void;
}) {
  const { host, remembered } = useContext(Vocabulary)!;
  const { locale } = host;
  const copy = choiceCopy[locale];
  const words = authorCopy[locale];
  const effect = name === 'effects';
  const title = ruleLabel(locale, name);
  const [picker, pick] = useState<{ kind: 'prior' | 'find'; source: DraftSource; index?: number }>();
  const section = useRef<HTMLFieldSetElement>(null);
  const pickerTitle = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!picker) return;
    const frame = requestAnimationFrame(() => pickerTitle.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [picker]);
  const replace = (index: number, rule: Rule) => onChange(rules.map((item, i) => (i === index ? (rule as R) : item)));
  const focusRule = (index: number) =>
    requestAnimationFrame(() => section.current?.querySelectorAll<HTMLElement>('[data-rule-key]').item(index)?.focus());
  const add = (kind: string, key = '') => {
    const op = effect ? (kind === 'flag' ? 'set' : 'add') : kind === 'counter' ? 'ge' : 'eq';
    onChange([...rules, { key, op, value: 1 } as R]);
    focusRule(rules.length);
  };
  const entries: MenuEntry[] = [
    { type: 'item', label: words.flag, onSelect: () => add('flag') },
    { type: 'item', label: copy.key, onSelect: () => add('counter') },
  ];
  const draft = host.draft;
  if (draft) {
    const open = (kind: 'prior' | 'find') => pick({ kind, source: draft() });
    if (!effect) entries.push({ type: 'item', label: words.prior, onSelect: () => open('prior') });
    entries.push({ type: 'item', label: words.find, onSelect: () => open('find') });
  }
  return (
    <fieldset className="grid min-w-0 gap-1.5" ref={section} data-rule-group={name}>
      <legend className={rules.length ? 'mb-1 font-medium' : 'sr-only'}>{title}</legend>
      {rules.map((rule, index) => (
        <RuleFields
          key={index}
          rule={rule}
          effect={effect}
          change={(next) => replace(index, next)}
          replace={() => {
            if (host.draft) pick({ kind: 'prior', source: host.draft(), index });
          }}
          remove={() => {
            pick(undefined);
            onChange(rules.filter((_, i) => i !== index));
          }}
        />
      ))}
      {picker ? (
        <div className="grid min-w-0 gap-1 border-y py-2">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
            <p tabIndex={-1} ref={pickerTitle} className="font-medium">
              {picker.kind === 'prior' ? words.prior : words.find}
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-control-sm shrink-0"
              onClick={() => {
                pick(undefined);
                if (picker.index !== undefined) focusRule(picker.index);
                else
                  requestAnimationFrame(() => section.current?.querySelector<HTMLElement>('[data-add-rule]')?.focus());
              }}
            >
              {m.editor_cancel({}, { locale })}
            </Button>
          </div>
          <OptionPicker
            source={picker.source}
            locale={locale}
            occurrenceId={host.occurrenceId}
            local={host.body}
            names={picker.kind === 'find' ? names : undefined}
            choose={({ key, label, kind }) => {
              if (picker.kind === 'prior') remembered.set(key, label);
              if (picker.index !== undefined) {
                replace(picker.index, { ...rules[picker.index]!, key });
                focusRule(picker.index);
              } else add(kind ?? 'prior', key);
              pick(undefined);
            }}
          />
        </div>
      ) : (
        <Menu
          title={title}
          trigger={
            <Button
              data-add-rule
              type="button"
              variant="outline"
              className="ui-control h-auto w-full whitespace-normal"
              disabled={rules.length >= choiceLimits.rules}
            >
              <Plus aria-hidden />
              {title}
            </Button>
          }
          entries={entries}
        />
      )}
    </fieldset>
  );
}

export function OptionRules({
  option,
  update,
}: {
  option: ChoiceOption;
  update: (patch: Partial<ChoiceOption>) => void;
}) {
  const { host } = useContext(Vocabulary)!;
  const { locale, language } = host;
  const copy = choiceCopy[locale];
  const words = authorCopy[locale];
  const count = groups.reduce((sum, group) => sum + (option[group]?.length ?? 0), Number(!!option.remember));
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
        <div>
          <label className="ui-touch-target flex items-center gap-2">
            <Checkbox checked={!!option.remember} onCheckedChange={(value) => update({ remember: !!value })} />
            {words.remember}
          </label>
          {option.remember ? <p className="text-muted-foreground">{words.scope}</p> : null}
        </div>
        <p className="text-muted-foreground">{copy.rulesHelp}</p>
        {conditions.map((group) => (
          <Rules<Condition>
            key={group}
            name={group}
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
        <Rules<Effect> name="effects" rules={option.effects ?? []} onChange={(effects) => update({ effects })} />
      </div>
    </NativeDisclosure>
  );
}
