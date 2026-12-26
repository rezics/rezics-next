import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { terms, type Candidate, type Match } from './tuning';

export type Feedback = 'more' | 'less' | 'today' | 'exclude';

export function ItemFeedback({
  selected,
  match,
  onChoose,
  model,
}: {
  selected: Candidate;
  match: Match | undefined;
  onChoose: (key: Feedback, word: string) => void;
  model: boolean;
}) {
  const [term, setTerm] = useState(() =>
    Array.from(terms(selected.topic || selected.title)[0] ?? '')
      .slice(0, 48)
      .join(''),
  );
  const [choice, setChoice] = useState<Feedback>();
  const labels = {
    more: m.feeds_tune_more(),
    less: m.feeds_tune_less(),
    today: m.feeds_tune_today(),
    exclude: m.feeds_tune_exclude(),
  };
  const reasons = [selected.reason ?? selected.label];
  if (model) reasons.push(m.feeds_tune_order());
  else if (match) {
    if (match.more.length) reasons.push(m.feeds_tune_more() + ' · ' + match.more.join(', '));
    if (match.less.length)
      reasons.push(
        match.keep.length
          ? m.feeds_tune_keep() + ' · ' + match.keep.join(', ')
          : m.feeds_tune_less() + ' · ' + match.less.join(', '),
      );
    if (match.affinity) reasons.push(m.feeds_tune_affinity());
    if (match.repeat) reasons.push(m.feeds_tune_variety());
  }
  return (
    <section className="grid min-w-0 gap-2 border-b pb-4">
      <h3 className="font-medium wrap-anywhere">
        {m.feeds_tune_why()} · <bdi>{selected.title}</bdi>
      </h3>
      <p className="wrap-anywhere text-muted-foreground">{reasons.join(' · ')}</p>
      <label className="grid min-w-0 gap-1">
        {m.feeds_tune_word()}
        <Input
          value={term}
          maxLength={96}
          onChange={(event) => {
            setTerm(event.target.value);
            setChoice(undefined);
          }}
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        {(['more', 'less', 'today', 'exclude'] as const).map((key) => (
          <Button
            key={key}
            size="sm"
            type="button"
            variant={choice === key ? 'secondary' : 'outline'}
            disabled={!term.trim() || terms(term).length !== 1 || Array.from(term.trim()).length > 48}
            onClick={() => {
              onChoose(key, term.trim());
              setChoice(key);
            }}
          >
            {labels[key]}
          </Button>
        ))}
      </div>
    </section>
  );
}
