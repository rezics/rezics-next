import type { SidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Undo2 } from 'lucide-react';
import { useId, useState, type RefObject } from 'react';
import { BookChoiceTrigger } from '../books/choice/trigger';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { bookDirection, bookSearchChoices } from './book-directions';
import { InterestEditor } from './topic-editor';
import { discoveryLimit, textPlan, type BookPlan, type TextPlan } from './topics';

export function BookDirectionForm({
  input,
  settings,
  pins,
  current,
  apply,
}: {
  input: RefObject<HTMLInputElement | null>;
  settings: SidebarSettings | undefined;
  pins: BookPlan[];
  current: TextPlan[] | undefined;
  apply: (plans: TextPlan[]) => void;
}) {
  const locale = getLocale();
  const id = useId();
  const [edit, setEdit] = useState<{ source: TextPlan[] | undefined; text: string; error?: string }>();
  const original = current?.map((plan) => plan.query).join(', ') ?? '';
  const draft = edit?.source === current ? (edit?.text ?? original) : original;
  const error = edit?.source === current ? edit?.error : undefined;
  const editing = draft !== original || !!error;
  const { saved, home } = settings ? bookSearchChoices(settings) : { saved: [], home: [] };
  const pinned = (plan: TextPlan) => pins.some((pin) => pin.key === plan.key);
  const options = saved.filter(({ plan }) => !pinned(plan));
  const fromHome = home
    .map((q) => textPlan(q, locale))
    .filter((plan) => !pinned(plan))
    .slice(0, Math.min(2, discoveryLimit - pins.length));
  function tryBooks(plans: TextPlan[] | undefined) {
    if (!plans || plans.filter((plan) => !pinned(plan)).length + pins.length > discoveryLimit) {
      setEdit({ source: current, text: draft, error: plans ? m.books_discovery_space() : m.books_discovery_hint() });
      return;
    }
    setEdit(undefined);
    apply(plans);
  }
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1">
          <label htmlFor={id} className="text-sm font-medium">
            {m.books_discovery_ask()}
          </label>
          {editing && (
            <Button
              type="reset"
              form={id + '-form'}
              size="sm"
              variant="ghost"
              className="ui-touch-target h-auto max-w-full whitespace-normal px-1.5 py-1.5 text-start"
              onClick={() => input.current?.focus()}
            >
              <Undo2 aria-hidden />
              <bdi className="min-w-0 wrap-anywhere">
                {original ? m.books_discovery_revert({ phrases: original }) : m.books_discovery_clear_input()}
              </bdi>
            </Button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <BookChoiceTrigger draft={draft} />
          {settings && <InterestEditor compact />}
        </div>
      </div>
      <form
        id={id + '-form'}
        className="min-w-0 space-y-2"
        onReset={(event) => {
          event.preventDefault();
          setEdit(undefined);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          // Reapplying a saved query must preserve punctuation and the saved display language.
          tryBooks(current?.length && draft === original ? current : bookDirection(draft, locale));
        }}
      >
        <div className="flex min-w-0 flex-wrap gap-2">
          <Input
            ref={input}
            id={id}
            value={draft}
            maxLength={240}
            autoComplete="off"
            placeholder={m.books_discovery_example()}
            className="min-w-32 flex-1"
            aria-invalid={!!error}
            aria-describedby={error ? id + '-error' : undefined}
            onChange={(event) => setEdit({ source: current, text: event.target.value })}
            onKeyDown={(event) => {
              if (editing && event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                setEdit(undefined);
              }
            }}
          />
          <Button className="ui-control" type="submit">
            {m.books_discovery_apply()}
          </Button>
          {!!options.length && (
            <Select
              value={null}
              onValueChange={(value: string | null) => {
                const choice = options.find(({ plan }) => plan.key === value);
                if (choice) tryBooks([choice.plan]);
              }}
            >
              <SelectTrigger aria-label={m.books_discovery_saved()} className="ui-touch-target">
                <SelectValue placeholder={m.books_discovery_saved()} />
              </SelectTrigger>
              <SelectContent className="max-w-[min(22rem,90vw)]">
                {options.map(({ title, plan }) => (
                  <SelectItem key={plan.key} value={plan.key}>
                    <span className="min-w-0 whitespace-normal wrap-anywhere">
                      <bdi>{title}</bdi>
                      <span className="block text-xs text-muted-foreground">
                        <bdi>{plan.query}</bdi> · {plan.language}
                      </span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {!!fromHome.length && (
            <Button
              variant="outline"
              type="button"
              size="sm"
              className="ui-touch-target h-auto max-w-full whitespace-normal py-1.5 text-start"
              onClick={() => tryBooks(fromHome)}
            >
              <bdi className="wrap-anywhere">
                {m.books_discovery_for_you({
                  phrases: new Intl.ListFormat(locale, { style: 'short' }).format(fromHome.map(({ query }) => query)),
                })}
              </bdi>
            </Button>
          )}
        </div>
        {error && (
          <p className="text-sm" role="alert" id={id + '-error'}>
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
