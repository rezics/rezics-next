import type { BookGiveaway, BookGiveawayCommand } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { EconomyFacts, economyTimeText } from '../frame';

type Publication = Extract<BookGiveawayCommand, { kind: 'publish' }>;

export function Schedule({
  value,
  locale,
}: {
  value: Pick<Publication, 'startsAt' | 'endsAt' | 'copies' | 'terms'>;
  locale: string;
}) {
  return (
    <div className="space-y-3">
      <EconomyFacts
        entries={[
          [m.giveaway_starts(), economyTimeText(value.startsAt, locale)],
          [m.giveaway_ends(), economyTimeText(value.endsAt, locale)],
          [m.giveaway_copies(), value.copies.toLocaleString(locale)],
        ]}
      />
      <p className="whitespace-pre-wrap text-sm">{value.terms}</p>
    </div>
  );
}

export function HostForm({
  item,
  locale,
  disabled,
  send,
}: {
  item: BookGiveaway;
  locale: string;
  disabled: boolean;
  send: (command: Publication) => void;
}) {
  const group = useId();
  const allocation = item.allocation!;
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [count, setCount] = useState('1');
  const [terms, setTerms] = useState(allocation.terms[0]!);
  const [review, setReview] = useState<Publication>();
  const [invalid, setInvalid] = useState(false);
  const starts = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
    else starts.current?.focus();
  }, [review]);
  if (review)
    return (
      <section className="space-y-3">
        <h4 className="scroll-mt-24 font-semibold" ref={heading} tabIndex={-1}>
          {m.giveaway_review()}
        </h4>
        <Schedule value={review} locale={locale} />
        <div className="flex flex-wrap gap-2">
          <Button className="ui-control" disabled={disabled} onClick={() => send(review)}>
            {m.giveaway_publish()}
          </Button>
          <Button className="ui-control" variant="ghost" disabled={disabled} onClick={() => setReview(undefined)}>
            {m.access_review_edit()}
          </Button>
        </div>
      </section>
    );
  return (
    <form
      className="space-y-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        const a = Date.parse(start),
          b = Date.parse(end);
        if (!(a > Date.now() && b > a)) {
          setInvalid(true);
          starts.current?.focus();
          return;
        }
        setInvalid(false);
        setReview({
          kind: 'publish',
          id: item.id,
          review: item.review,
          key: crypto.randomUUID(),
          confirm: true,
          terms,
          copies: Number(count),
          startsAt: new Date(a).toISOString(),
          endsAt: new Date(b).toISOString(),
        });
      }}
    >
      <div className="grid min-w-0 gap-3 @3xl:grid-cols-2">
        <label className="grid min-w-0 gap-1">
          {m.giveaway_starts()}
          <Input
            ref={starts}
            type="datetime-local"
            value={start}
            required
            onChange={(event) => setStart(event.currentTarget.value)}
          />
        </label>
        <label className="grid min-w-0 gap-1">
          {m.giveaway_ends()}
          <Input type="datetime-local" value={end} required onChange={(event) => setEnd(event.currentTarget.value)} />
        </label>
      </div>
      <p className={invalid ? 'text-destructive' : 'text-muted-foreground'} role={invalid ? 'alert' : undefined}>
        {m.giveaway_dates()}
      </p>
      <label className="flex flex-wrap items-center gap-3">
        {m.giveaway_copies()}
        <Input
          className="w-24"
          type="number"
          min={1}
          max={allocation.limit}
          step={1}
          required
          value={count}
          onChange={(event) => setCount(event.currentTarget.value)}
        />
      </label>
      <fieldset className="space-y-1">
        <legend id={group} className="font-medium">
          {m.giveaway_terms()}
        </legend>
        <RadioGroup
          aria-labelledby={group}
          value={terms}
          className="gap-0"
          onValueChange={(value) => {
            if (typeof value === 'string') setTerms(value);
          }}
        >
          {allocation.terms.map((value) => (
            <label key={value} className="flex cursor-pointer items-start gap-2 py-2">
              <RadioGroupItem value={value} className="mt-0.5" />
              <span className="whitespace-pre-wrap">{value}</span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <Button className="ui-control" type="submit" disabled={disabled}>
        {m.giveaway_review()}
      </Button>
    </form>
  );
}
