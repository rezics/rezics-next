import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { formula, readFormula, terms, type Signals } from './tuning';

export const ruleFields = (rule: Signals) => ({
  allOf: rule.allOf?.join(', ') ?? '',
  anyOf: rule.anyOf?.join(', ') ?? '',
  exclude: rule.exclude?.join(', ') ?? '',
  caps: rule.caps ?? [],
  score: formula(rule.weights),
});
type Fields = ReturnType<typeof ruleFields>;
export function readFields({ allOf, anyOf, exclude, caps, score }: Fields) {
  const weights = readFormula(score);
  return {
    ...(terms(allOf).length ? { allOf: terms(allOf) } : {}),
    ...(terms(anyOf).length ? { anyOf: terms(anyOf) } : {}),
    ...(terms(exclude).length ? { exclude: terms(exclude) } : {}),
    ...(caps.length ? { caps: caps.map(({ phrase, percent }) => ({ phrase: phrase.trim(), percent })) } : {}),
    ...(weights && formula(weights) !== formula() ? { weights } : {}),
  };
}

export function AdvancedRules({ edit, change }: { edit: Fields; change: (patch: Partial<Fields>) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const focused = useRef<HTMLInputElement>(null);
  const adding = useRef(false);
  const { caps, score } = edit;
  const constrained = !!(edit.allOf || edit.anyOf || caps.length || score !== formula());
  useEffect(() => {
    if (ref.current && constrained) ref.current.open = true;
  }, [constrained]);
  useEffect(() => {
    if (adding.current) focused.current?.focus();
    adding.current = false;
  }, [caps.length]);
  const invalid = !readFormula(score);
  return (
    <NativeDisclosure ref={ref} label={m.feeds_tune_advanced()}>
      <div className="grid min-w-0 gap-3">
        {(['allOf', 'anyOf'] as const).map((key) => (
          <label className="grid min-w-0 gap-1" key={key}>
            {key === 'allOf' ? m.feeds_tune_all() : m.feeds_tune_any()}
            <Input value={edit[key]} maxLength={800} onChange={(event) => change({ [key]: event.target.value })} />
          </label>
        ))}
        <fieldset className="grid min-w-0 gap-2">
          <legend className="pb-1 font-medium">{m.feeds_tune_caps()}</legend>
          {caps.map((cap, index) => {
            function patch(values: Partial<typeof cap>) {
              change({ caps: caps.map((row, i) => (i === index ? { ...row, ...values } : row)) });
            }
            return (
              <div key={index} className="flex min-w-0 items-center gap-2">
                <Input
                  ref={index === caps.length - 1 ? focused : undefined}
                  className="min-w-0 flex-1"
                  maxLength={96}
                  aria-label={m.feeds_tune_cap_term()}
                  placeholder={m.feeds_tune_cap_term()}
                  value={cap.phrase}
                  onChange={(event) => patch({ phrase: event.target.value })}
                />
                <NativeSelect
                  aria-label={m.feeds_tune_caps()}
                  value={cap.percent}
                  onChange={(event) => patch({ percent: Number(event.target.value) })}
                >
                  {Array.from({ length: 19 }, (_, i) => (i + 1) * 5).map((percent) => (
                    <NativeSelectOption value={percent} key={percent}>
                      {percent}%
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={m.condition_remove()}
                  onClick={() => change({ caps: caps.filter((_, i) => index !== i) })}
                >
                  <X aria-hidden />
                </Button>
              </div>
            );
          })}
          {caps.length < 4 && (
            <Button
              className="justify-self-start"
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                adding.current = true;
                change({ caps: [...caps, { phrase: '', percent: 20 }] });
              }}
            >
              <Plus aria-hidden />
              {m.feeds_tune_cap_add()}
            </Button>
          )}
          <p className="text-xs text-muted-foreground">{m.feeds_tune_cap_help()}</p>
        </fieldset>
        <label className="grid min-w-0 gap-1">
          {m.feeds_tune_formula()}
          <Textarea
            dir="ltr"
            className="min-h-14 font-mono text-xs"
            spellCheck={false}
            rows={2}
            maxLength={256}
            value={score}
            aria-invalid={invalid}
            onChange={(event) => change({ score: event.target.value })}
          />
        </label>
        <p className={invalid ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
          {m.feeds_tune_formula_help()}
        </p>
        {score !== formula() && (
          <Button
            type="button"
            className="justify-self-start"
            variant="outline"
            size="sm"
            onClick={() => change({ score: formula() })}
          >
            {m.feeds_tune_reset_formula()}
          </Button>
        )}
      </div>
    </NativeDisclosure>
  );
}
