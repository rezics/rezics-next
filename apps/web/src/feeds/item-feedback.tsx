import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { normalize, terms, type Candidate, type Match } from './tuning';

export type Feedback = 'more' | 'less' | 'today' | 'exclude' | 'homeOnly';
const short = (text: string) =>
  Array.from(terms(text)[0] ?? '')
    .slice(0, 48)
    .join('');

export function ItemFeedback({
  selected,
  match,
  onChoose,
  model,
  manual,
  home,
  edit,
}: {
  selected: Candidate;
  match: Match | undefined;
  onChoose: (key: Feedback, word: string) => void;
  model: boolean;
  manual: boolean;
  home: boolean;
  edit: Record<Feedback, string>;
}) {
  const [term, setTerm] = useState(() => short(selected.topic || selected.title));
  const suggested = [
    ...new Set(
      [selected.topic, ...(selected.bylines ?? []).slice(0, 3), selected.title, selected.label]
        .map((text) => short(text ?? ''))
        .filter(Boolean),
    ),
  ];
  const choices: Feedback[] = ['more', 'less', 'today', 'exclude'];
  if (home) choices.push('homeOnly');
  const labels = {
    more: m.feeds_tune_more(),
    less: m.feeds_tune_less(),
    today: m.feeds_tune_today(),
    exclude: m.feeds_tune_exclude(),
    homeOnly: m.feeds_tune_only(),
  };
  const reasons = [selected.reason ?? selected.label];
  if (manual) reasons.push(m.feeds_tune_manual());
  else if (model) reasons.push(m.feeds_tune_order());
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
        <Input value={term} maxLength={96} onChange={(event) => setTerm(event.target.value)} />
      </label>
      {suggested.length > 1 && (
        <div className="flex min-w-0 flex-wrap gap-1">
          {suggested.map((word) => (
            <Button
              key={word}
              type="button"
              size="sm"
              variant={term === word ? 'secondary' : 'ghost'}
              className="max-w-full rounded-full"
              aria-pressed={term === word}
              onClick={() => setTerm(word)}
            >
              <bdi className="truncate">{word}</bdi>
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {choices.map((key) => (
          <Button
            key={key}
            size="sm"
            type="button"
            variant={terms(edit[key]).some((word) => normalize(word) === normalize(term)) ? 'secondary' : 'outline'}
            disabled={!term.trim() || terms(term).length !== 1 || Array.from(term.trim()).length > 48}
            onClick={() => onChoose(key, term.trim())}
          >
            {labels[key]}
          </Button>
        ))}
      </div>
    </section>
  );
}
