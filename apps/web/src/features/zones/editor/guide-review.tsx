import type { ZonePage } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { m } from '../../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../../search/catalogue-page-navigation';
import type { Repair } from './guide-destination';
import type { EditorState, ZoneConfigurationResponse } from './model';
import { reviewGuide, type GuideLink, type GuideReview } from './guide-links';
import { GuideFilters } from './guide-filters';
import { GuideRow } from './guide-row';
import { guestKind, indexLinks, initial, savedLabels, selectLinks, type Filters } from './guide-triage';

const windowSize = 8;

export function GuideReferences({
  review,
  ref,
  selected,
  draft,
  checks,
  guideChecks,
  saved,
  locale,
  onCheck,
  disabled,
  editable,
  onRepair,
  onPreview,
}: {
  review: GuideReview;
  ref: Ref<(scope: 'fix' | 'guest') => void>;
  selected: ZonePage;
  draft: boolean;
  checks: EditorState['guestChecks'] | undefined;
  guideChecks: EditorState['guideChecks'];
  saved: ZoneConfigurationResponse;
  locale: string;
  onCheck: (() => void) | undefined;
  disabled: boolean;
  editable: boolean;
  onRepair: Repair;
  onPreview: (target: ZonePage) => void;
}) {
  const [filters, setFilters] = useState<Filters>(initial);
  const [position, setPosition] = useState(1);
  const [expanded, setExpanded] = useState<ReadonlySet<GuideLink>>();
  const [editing, setEditing] = useState<GuideLink>();
  const [focusIndex, setFocusIndex] = useState<number>();
  const [last, setLast] = useState<string>();
  const region = useRef<HTMLDetailsElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const original = useMemo(
    () => (draft ? savedLabels(reviewGuide(saved, saved.configuration.pages, locale)) : undefined),
    [draft, saved, locale],
  );
  const entries = useMemo(
    () => indexLinks(review, original, guideChecks, locale),
    [review, original, guideChecks, locale],
  );
  const results = useMemo(() => selectLinks(entries, filters, locale), [entries, filters, locale]);
  const incoming = review.links.filter((link) => link.target === selected && link.source !== selected);
  const { matches } = results;
  const count = Math.ceil(matches.length / windowSize);
  const current = Math.max(1, Math.min(count, position));
  const offset = (current - 1) * windowSize;
  const filtered = !!(filters.query || filters.from || filters.to || filters.kind !== 'all');
  const repaired = draft && last ? entries.find((entry) => entry.id === last)?.link : undefined;
  // A new draft can reuse a grid slot for another link. Keep details within this review window.
  useLayoutEffect(() => {
    setExpanded(undefined);
    setEditing(undefined);
  }, [review, filters, current]);

  function toggle(link: GuideLink) {
    const next = new Set(expanded);
    if (next.has(link)) {
      next.delete(link);
      if (editing === link) setEditing(undefined);
    } else next.add(link);
    setExpanded(next);
  }
  function change(next: Filters) {
    setFilters(next);
    setLast(undefined);
    setPosition(1);
  }
  function move(index: number) {
    setPosition(Math.floor(index / windowSize) + 1);
    setFocusIndex(index);
  }
  useLayoutEffect(() => {
    if (focusIndex === undefined) return;
    const row =
      region.current?.querySelectorAll<HTMLButtonElement>('[data-guide-row]')[
        Math.min(focusIndex, matches.length - 1) - offset
      ];
    const el = row ?? status.current;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'center' });
    setFocusIndex(undefined);
  }, [focusIndex, matches, offset]);
  // Once a write, edit or separate preview retires a pass, no guest filter may look cleared.
  useLayoutEffect(() => {
    if (!draft) setLast(undefined);
    if (!guideChecks && guestKind(filters.kind)) change({ ...filters, kind: 'all' });
  }, [draft, guideChecks, filters]);
  useImperativeHandle(ref, () => (scope) => {
    if (region.current) region.current.open = true;
    change({
      ...initial,
      kind:
        scope === 'fix' ? 'fix' : guideChecks && entries.some((item) => item.tags.includes('guest')) ? 'guest' : 'all',
    });
    requestAnimationFrame(() => {
      region.current?.querySelector('summary')?.focus();
      region.current?.scrollIntoView({ block: 'start' });
    });
  });
  return (
    <NativeDisclosure
      id="zone-references"
      ref={region}
      className="scroll-mt-24 border-b [&>div]:space-y-2"
      label={
        <>
          {m.zone_links_title({ count: incoming.length })}
          {review.issues.length > 0 && (
            <span className="ms-2 text-destructive">{m.zone_links_issues({ count: review.issues.length })}</span>
          )}
        </>
      }
    >
      <GuideFilters
        pages={review.pages}
        selected={selected}
        guests={!!guideChecks}
        filters={filters}
        disabled={disabled}
        onChange={change}
        results={results}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p role="status" ref={status} tabIndex={-1} className="font-medium tabular-nums">
          {m.zone_triage_matches({ count: matches.length, total: entries.length })}
        </p>
        {filtered && (
          <Button
            variant="link"
            className="ui-control px-0"
            disabled={disabled}
            onClick={() => {
              change(initial);
              move(0);
            }}
          >
            {m.zone_triage_clear()}
          </Button>
        )}
        {onCheck && (
          <Button variant="outline" disabled={disabled} className="ui-control ms-auto" onClick={onCheck}>
            {m.zone_guide_check()}
          </Button>
        )}
      </div>
      {draft && <p className="text-muted-foreground">{m.zone_triage_draft()}</p>}
      {saved.zone.visibility === 'private' && (
        <p className="text-muted-foreground">{m.zone_editor_visibility_private()}</p>
      )}
      {repaired && (
        <p role="status" className="wrap-anywhere">
          {m.zone_words_draft()} · <bdi>/{repaired.source.route}</bdi> ·{' '}
          <bdi>
            {repaired.block}
            {repaired.index >= 0 && ' · ' + (repaired.index + 1)}
          </bdi>{' '}
          · <strong>{repaired.label.text}</strong> →{' '}
          <bdi dir="ltr">
            /{repaired.path}
            {repaired.suffix}
          </bdi>
        </p>
      )}
      {!matches.length && <p>{m.zone_triage_none()}</p>}
      <ol className="divide-y">
        {matches.slice(offset, offset + windowSize).map((entry, index) => {
          const at = offset + index;
          return (
            <GuideRow
              key={entry.id}
              entry={entry}
              review={review}
              checks={checks}
              hasPass={!!guideChecks}
              zoneId={saved.zone.id}
              locale={locale}
              disabled={disabled}
              editable={editable}
              open={expanded?.has(entry.link) ?? false}
              editing={editing === entry.link}
              onPreview={onPreview}
              onToggle={() => toggle(entry.link)}
              onEdit={(edit) => setEditing(edit ? entry.link : undefined)}
              onNavigate={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                const target =
                  event.key === 'ArrowDown'
                    ? at + 1
                    : event.key === 'ArrowUp'
                      ? at - 1
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? matches.length - 1
                          : undefined;
                if (target === undefined) return;
                event.preventDefault();
                if (target >= 0 && target < matches.length) move(target);
              }}
              onRepair={(...args) => {
                onRepair(...args);
                setLast(entry.id);
                if (!guestKind(filters.kind)) return move(at);
                // Editing retires the guest pass. Keep the same occurrence in the wider list.
                const next = { ...filters, kind: 'all' } as const;
                setFilters(next);
                move(selectLinks(entries, next, locale).matches.indexOf(entry));
              }}
            />
          );
        })}
      </ol>
      {count > 1 && (
        <CataloguePageNavigation
          page={current}
          pages={count}
          onPageChange={(page) => move((page - 1) * windowSize)}
          disabled={disabled}
          labels={{
            navigation: m.zone_anchors_review(),
            previous: m.search_window_previous(),
            next: m.search_window_next(),
            page: (page) => m.library_window_number({ page }),
          }}
        />
      )}
      <p className="text-muted-foreground">{m.zone_links_scope()}</p>
    </NativeDisclosure>
  );
}
