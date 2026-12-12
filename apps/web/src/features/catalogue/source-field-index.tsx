import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useState } from 'react';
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

/** Search only the field labels already visible in this reading. Keep every value in the full list. */
export function SourceFieldIndex({
  fields,
  prefix,
  locale,
  unlabelled,
}: {
  fields: SourceField[];
  prefix: string;
  locale: Locale;
  unlabelled: string;
}) {
  const [query, setQuery] = useState('');
  if (fields.length < 3) return null;
  const o = { locale };
  const label = m.candidate_choose_field({}, o);
  const normalize = (text: string) => text.normalize('NFKC').toLocaleLowerCase(locale);
  const term = normalize(query.trim());
  const matches = fields
    .map((field, index) => ({ field, id: `${prefix}-source-field-${index}`, name: field.label.text || unlabelled }))
    .filter(({ name }) => normalize(name).includes(term));
  return (
    <details className="min-w-0 text-sm open:w-full">
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring">
        {label}
      </NativeDisclosureSummary>
      <label className="grid min-w-0 max-w-md gap-1">
        {m.wikievidence_find({}, o)}
        <Input
          type="search"
          dir="auto"
          className="min-h-11"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      <nav aria-label={label} className="grid min-w-0 gap-x-5 py-2 sm:grid-cols-2 lg:grid-cols-3">
        {!matches.length && <p role="status">{m.search_no_results({}, o)}</p>}
        {matches.map(({ field, name, id }) => {
          const cited = field.facts.filter((fact) => fact.citations.length > 0).length;
          return (
            <a
              key={field.property}
              href={`#${id}`}
              aria-labelledby={`${id}-name`}
              aria-describedby={`${id}-coverage`}
              className="grid min-h-11 min-w-0 content-center py-2 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                const heading = event.currentTarget.ownerDocument.getElementById(id);
                if (!heading) return;
                event.preventDefault();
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
                {!cited
                  ? m.wikievidence_none({}, o)
                  : cited === field.facts.length
                    ? m.wikievidence_cited({}, o)
                    : m.wikievidence_partial({}, o)}
              </span>
            </a>
          );
        })}
      </nav>
    </details>
  );
}
