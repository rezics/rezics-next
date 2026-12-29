import { useRef, useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../../paraglide/messages.js';
import { fieldLabel } from '../../pages/reading-values';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { ProfileFact } from '../person-reader/profile-fact';
import type { ProfileReading } from '../person-reader/contract';
import type { PersonField } from '../person-reader/model';
import { factFieldAnchor, factVisitBounds } from './model';
import { factControl, useFactVisit } from './visit';

const factButton = 'ui-control';

/** Read only visible assertion text: closed evidence and unrevealed spoilers never enter a filter. */
function displayedText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  if (!(node instanceof Element) || node.matches('[hidden], [inert], [aria-hidden="true"]')) return '';
  if (node.tagName === 'DETAILS' && !node.hasAttribute('open')) {
    const summary = node.querySelector('summary');
    return summary ? displayedText(summary) : '';
  }
  return Array.from(node.childNodes, displayedText).join(' ');
}

export function PeopleFactField({
  field,
  reading,
  singleLabel = false,
}: {
  field: PersonField;
  reading: ProfileReading;
  singleLabel?: boolean;
}) {
  const visit = useFactVisit();
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState('');
  const [matches, setMatches] = useState<ReadonlySet<string>>();
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const o = { locale: reading.locale as never };
  const compact = visit?.sources === false;
  const expanded = visit?.expanded.has(field.id) ?? false;
  const headingId = factFieldAnchor(field.id);
  const admitted = visit?.projection?.fields[field.id];
  const facts = expanded && admitted ? admitted.slice(offset, offset + factVisitBounds.rows) : field.facts;
  function reset() {
    setFilter('');
    setMatches(undefined);
  }
  function move(next: number) {
    reset();
    setOffset(next);
    heading.current?.focus();
  }
  const absence = reading.public.subject.resolution[field.id];
  return (
    <section className="min-w-0 space-y-1" data-slot="people-fact-field">
      <h4
        ref={heading}
        id={headingId}
        tabIndex={-1}
        lang={field.label.lang ?? undefined}
        className={cn(
          'scroll-mt-24 text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring',
          singleLabel && 'sr-only focus:not-sr-only',
        )}
      >
        {fieldLabel({ text: field.label.text, lang: field.label.lang ?? undefined }, reading.locale).text ||
          m.subject_value_unlabelled({}, o)}
      </h4>
      {!field.admitted ? (
        <p role="status">{m.people_biography_unsupported({}, o)}</p>
      ) : !field.presentable ? (
        <p role="status">{m.people_facts_unsupported({}, o)}</p>
      ) : (
        <>
          {!facts.length && (
            <p role="status">
              {absence === 'suppressed'
                ? m.people_facts_suppressed({}, o)
                : absence === 'unresolved'
                  ? m.people_facts_unresolved({}, o)
                  : reading.release.properties[field.id]?.datatype === 'document'
                    ? m.people_biography_absent({}, o)
                    : m.facts_no_value({}, o)}
            </p>
          )}
          {!compact && admitted && admitted.length > 1 && (
            <Button
              type="button"
              variant="link"
              className={factControl}
              aria-expanded={expanded}
              aria-describedby={headingId}
              disabled={visit?.inspecting}
              onClick={() => {
                reset();
                setOffset(0);
                visit?.toggle(field.id);
              }}
            >
              {expanded ? m.people_facts_collapse({}, o) : m.people_facts_browse({}, o)}
            </Button>
          )}
          {expanded && admitted && (
            <div className="grid min-w-0 items-end gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <p className="text-sm text-muted-foreground sm:col-span-full">{m.people_facts_scope({}, o)}</p>
              <label className="block min-w-0 space-y-1 text-sm font-medium">
                <span>{m.people_facts_filter({}, o)}</span>
                <Input
                  aria-describedby={headingId}
                  disabled={visit?.inspecting}
                  type="search"
                  maxLength={factVisitBounds.filter}
                  value={filter}
                  className="w-full"
                  onChange={(event) => {
                    const query = event.currentTarget.value.slice(0, factVisitBounds.filter);
                    setFilter(query);
                    const text = query.trim().toLocaleLowerCase(reading.locale);
                    setMatches(
                      text
                        ? new Set(
                            facts
                              .filter((fact) => {
                                const row = Array.from(list.current?.children ?? []).find(
                                  (row) => row.getAttribute('data-statement') === fact.id,
                                );
                                const content = row?.querySelector('[data-fact-text]');
                                return (
                                  content && displayedText(content).toLocaleLowerCase(reading.locale).includes(text)
                                );
                              })
                              .map((fact) => fact.id),
                          )
                        : undefined,
                    );
                  }}
                />
              </label>
              <Button
                variant="outline"
                type="button"
                className={factButton}
                disabled={visit?.inspecting}
                onClick={reset}
              >
                {m.people_facts_reset({}, o)}
              </Button>
              {matches?.size === 0 && <p role="status">{m.people_facts_empty({}, o)}</p>}
            </div>
          )}
          <SubjectListPreview
            locale={reading.locale}
            label={field.label.text}
            count={facts.length}
            limit={compact ? 3 : facts.length}
            fullHref={undefined}
          >
            {(visible) => (
              <ul
                ref={list}
                className={compact ? 'space-y-1' : 'divide-y divide-border/70'}
                data-slot="people-fact-window"
                data-window-active={expanded ? 'true' : undefined}
              >
                {facts.slice(0, visible).map((statement) => (
                  <li
                    key={statement.id}
                    data-statement={statement.id}
                    hidden={expanded && !!matches && !matches.has(statement.id)}
                    className={cn('min-w-0', !compact && 'py-3 first:pt-0 last:pb-0')}
                  >
                    <ProfileFact statement={statement} reading={reading} />
                  </li>
                ))}
              </ul>
            )}
          </SubjectListPreview>
          {expanded && admitted && admitted.length > factVisitBounds.rows && (
            <nav
              aria-label={m.people_facts_window({}, o)}
              aria-describedby={headingId}
              className="flex flex-wrap gap-3"
            >
              <Button
                variant="outline"
                type="button"
                className={factButton}
                disabled={visit?.inspecting || offset === 0}
                onClick={() => move(Math.max(0, offset - factVisitBounds.rows))}
              >
                {m.people_facts_previous({}, o)}
              </Button>
              <Button
                variant="outline"
                type="button"
                className={factButton}
                disabled={visit?.inspecting || offset + factVisitBounds.rows >= admitted.length}
                onClick={() => move(offset + factVisitBounds.rows)}
              >
                {m.people_facts_next({}, o)}
              </Button>
            </nav>
          )}
          {!compact && !visit?.projection && <p role="status">{m.people_facts_unavailable({}, o)}</p>}
          {!compact && (!expanded || !admitted) && field.more && (
            <p className="text-sm text-muted-foreground">{m.people_facts_overflow({}, o)}</p>
          )}
        </>
      )}
    </section>
  );
}
