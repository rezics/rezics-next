import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { cn } from '@rezics/ui/utils';
import { useEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { SourceField } from './subject-sources';

export function focusEvidence(target: HTMLElement) {
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start' });
}

/** A late reading must leave deliberate focus and the existing keyboard retry alone. */
export function useEvidenceFocus(id: string | undefined) {
  useEffect(() => {
    if (!id || document.activeElement !== document.body) return;
    const target = document.getElementById(id);
    if (target) focusEvidence(target);
  }, [id]);
}

type Coverage = 'every' | 'partial' | 'none';

function coverageOf(field: SourceField): Coverage {
  let cited = 0;
  for (const fact of field.facts) if (fact.citations.length) cited++;
  if (!cited) return 'none';
  return cited === field.facts.length ? 'every' : 'partial';
}

export function returnToFieldIndex(document: Document, prefix: string, index: number) {
  const finder = document.getElementById(`${prefix}-finder`);
  if (!finder) return;
  finder.setAttribute('open', '');
  const choice = document.getElementById(`${prefix}-source-field-${index}-choice`);
  const target = choice ?? finder.querySelector('input');
  if (target) focusEvidence(target);
}

/** Filter the index alone. Evidence arrivals and provider returns still target the full reading. */
export function SourceFieldIndex({
  fields,
  prefix,
  locale,
  unlabelled,
  onChoose,
}: {
  fields: SourceField[];
  prefix: string;
  locale: Locale;
  unlabelled: string;
  onChoose: (index: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Coverage | 'all'>('all');
  const search = useRef<HTMLInputElement>(null);
  const entries = useMemo(
    () =>
      fields.map((field, index) => ({
        field,
        index,
        id: `${prefix}-source-field-${index}`,
        name: field.label.text || unlabelled,
        coverage: coverageOf(field),
      })),
    [fields, prefix, unlabelled],
  );
  if (fields.length < 3) return null;
  const o = { locale };
  const label = m.candidate_choose_field({}, o);
  const normalize = (text: string) => text.normalize('NFKC').toLocaleLowerCase(locale);
  const term = normalize(query.trim());
  const named = term ? entries.filter(({ name }) => normalize(name).includes(term)) : entries;
  const counts = { all: named.length, every: 0, partial: 0, none: 0 };
  for (const entry of named) counts[entry.coverage]++;
  const matches = filter === 'all' ? named : named.filter((entry) => entry.coverage === filter);
  const choices = [
    ['all', m.rwsourcepick_all({}, o)],
    ['every', m.rwsourcepick_every({}, o)],
    ['partial', m.rwsourcepick_partial({}, o)],
    ['none', m.wikievidence_none({}, o)],
  ] as const;
  const coverageLabels = {
    every: m.wikievidence_cited({}, o),
    partial: m.wikievidence_partial({}, o),
    none: m.wikievidence_none({}, o),
  };
  const number = new Intl.NumberFormat(locale).format;
  return (
    <details id={`${prefix}-finder`} className="min-w-0 text-sm open:w-full">
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring">
        {label}
      </NativeDisclosureSummary>
      <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3">
        <div className="min-w-0 grow space-y-1">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 md:pointer-fine:min-h-8">
            <p id={`${prefix}-coverage-label`}>{m.rwsourcepick_scope({}, o)}</p>
            {(filter !== 'all' || query) && (
              <Button
                type="button"
                variant="link"
                className="h-auto min-h-11 max-w-full px-0 text-start whitespace-normal wrap-anywhere md:pointer-fine:min-h-8"
                onClick={() => {
                  setFilter('all');
                  setQuery('');
                  search.current?.focus();
                }}
              >
                {m.refinement_clear({}, o)}
              </Button>
            )}
          </div>
          <ToggleGroup
            aria-labelledby={`${prefix}-coverage-label`}
            value={[filter]}
            onValueChange={([next]) => {
              if (next === 'all' || next === 'every' || next === 'partial' || next === 'none') setFilter(next);
            }}
            variant="outline"
            spacing={0}
            className={`${choiceGroupClass} max-sm:grid max-sm:w-full max-sm:grid-cols-2`}
          >
            {choices.map(([value, text]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                aria-label={text}
                aria-describedby={`${prefix}-count-${value}`}
                className={cn(
                  choiceItemClass,
                  'flex-wrap gap-x-2 text-start',
                  // On phones the four choices share a two-by-two outline.
                  'max-sm:odd:border-l! max-sm:nth-[n+3]:border-t-0 max-sm:rounded-none!',
                  'max-sm:first:rounded-tl-2xl! max-sm:nth-2:rounded-tr-2xl!',
                  'max-sm:nth-3:rounded-bl-2xl! max-sm:last:rounded-br-2xl!',
                )}
              >
                {text}
                <span id={`${prefix}-count-${value}`} className="tabular-nums">
                  {number(counts[value])}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <label className="grid min-w-0 grow basis-56 gap-1">
          {m.wikievidence_find({}, o)}
          <Input
            ref={search}
            type="search"
            dir="auto"
            className="min-h-11 scroll-mt-32 md:pointer-fine:min-h-9"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
      </div>
      <nav aria-label={label} className="min-w-0 py-2">
        <p role="status" className="py-1 text-muted-foreground">
          {matches.length ? m.rwsourcepick_matches({ count: number(matches.length) }, o) : m.search_no_results({}, o)}
        </p>
        <div className="grid min-w-0 gap-x-5 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(({ field, index, name, id, coverage }) => (
            <a
              id={`${id}-choice`}
              key={field.property}
              href={`#${id}`}
              aria-labelledby={`${id}-name`}
              aria-describedby={`${id}-coverage`}
              className="grid min-h-11 min-w-0 scroll-mt-32 content-center border-t border-border py-2 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                const heading = event.currentTarget.ownerDocument.getElementById(id);
                if (!heading) return;
                event.preventDefault();
                onChoose(index);
                focusEvidence(heading);
              }}
            >
              <bdi
                id={`${id}-name`}
                lang={field.label.lang}
                className="font-medium text-primary underline underline-offset-4"
              >
                {name}
              </bdi>
              <span id={`${id}-coverage`} className="text-muted-foreground">
                {coverageLabels[coverage]}
              </span>
            </a>
          ))}
        </div>
      </nav>
    </details>
  );
}
