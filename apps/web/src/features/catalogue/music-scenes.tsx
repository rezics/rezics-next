import { useId, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import type { WorkConnectionsProps } from '../pages/semantic-render-port';
import { spoilerLevel } from '../pages/shared';
import { SubjectListPreview } from '../pages/subject-list-preview';
import type { ConnectionPageState, createConnectionWindow } from '../pages/subject-connections-window';
import { connectionReturnWindow, subjectVisitReturn } from '../pages/subject-visit-navigation';
import { candidateContext } from './candidate-context';
import type { WorkOccurrence } from './work-connection-model';

export const sceneUses = 'in:rezics:usesMusic';
export const musicUsed = 'out:rezics:usesMusic';
export const sceneFragment = '#work-parts?' + new URLSearchParams({ stream: musicUsed });

// A links cursor belongs to the recording. Only the holder and assertion can identify its forward placement.
function requestedCue(profile: WorkConnectionsProps) {
  const address = profile.currentHref ?? (typeof window === 'undefined' ? undefined : window.location.href);
  if (!address) return;
  const current = new URL(address, 'https://rezics.invalid');
  if (
    current.hash !== sceneFragment ||
    !current.pathname.startsWith('/' + profile.locale + '/subjects/' + profile.id + '/')
  )
    return;
  const via = subjectVisitReturn(current.searchParams.get('via'), profile.locale);
  if (!via) return;
  const source = new URL(via, current);
  if (
    !source.hash.startsWith('#work-parts?') ||
    source.searchParams.get('realm') !== current.searchParams.get('realm') ||
    (source.searchParams.get('context') ?? candidateContext) !==
      (current.searchParams.get('context') ?? candidateContext)
  )
    return;
  const point = connectionReturnWindow(source.hash.replace('#work-parts?', '#connections?'));
  if (point?.stream !== sceneUses || point.holder !== profile.id || !point.focus) return;
  return { recording: source.pathname.split('/')[3], statement: point.focus };
}

export function MusicCueList({
  profile,
  rows,
  page,
  next,
  visit,
  label,
  inbound,
  returning,
  onMove,
  render,
}: {
  profile: WorkConnectionsProps;
  rows: WorkOccurrence[];
  page: ConnectionPageState | undefined;
  next: string | undefined;
  visit: ReturnType<typeof createConnectionWindow>;
  label: string;
  inbound: boolean;
  returning: boolean;
  onMove: () => void;
  render: (row: WorkOccurrence, selected: boolean) => ReactNode;
}) {
  const { locale } = profile;
  const o = { locale: locale as never };
  const list = useRef<HTMLDivElement>(null);
  const controls = useId();
  const wanted = inbound ? undefined : requestedCue(profile);
  const selected =
    wanted &&
    rows.find(
      (row) =>
        row.id === wanted.recording &&
        row.holder === profile.id &&
        row.statement.id === wanted.statement &&
        spoilerLevel(row.statement) <= (profile.spoiler ?? 0),
    );
  const current = page?.history[page.index]?.cursor;
  const navigation = page && (
    <VisitedPageNavigation
      section={label}
      current={current}
      offered={next}
      locale={locale}
      trail={{ page: page.page ?? null, prior: page.history.slice(0, page.index).map((entry) => entry.cursor) }}
      onSelect={(cursor, move) => {
        onMove();
        if (move === 'next') return void visit.next('relations');
        const prior = page.history.slice(0, page.index).find((entry) => entry.cursor === cursor);
        if (!prior) return void visit.restartGroup('relations');
        void visit.load('relations', { stream: page.stream, reading: prior.reading, ...(cursor ? { cursor } : {}) });
      }}
    />
  );
  const missing = wanted && !selected;
  return (
    <div ref={list} className="min-w-0 space-y-2">
      {missing && (
        <p role="status" tabIndex={-1} data-slot="missing-cue" className="text-sm">
          {m.music_cue_missing({}, o)}
        </p>
      )}
      {missing && navigation}
      <SubjectListPreview
        locale={locale}
        label={label}
        count={rows.length}
        limit={inbound ? 3 : rows.length}
        fullHref={undefined}
        initiallyExpanded={returning}
        disclosure={{
          controls,
          moreLabel: m.music_cue_expand({ count: rows.length }, o),
          lessLabel: m.disclosure_show_less({}, o),
          onKeyboardExpand: () =>
            list.current?.querySelector<HTMLElement>('li:nth-child(4) :is(a,button,summary)')?.focus(),
        }}
      >
        {(visible) => (
          <>
            {rows.length ? (
              <ol className="divide-y divide-border" id={controls} aria-label={label}>
                {rows.slice(0, visible).map((row) => render(row, row === selected))}
              </ol>
            ) : (
              !missing && (
                <p role="status" className="text-sm text-muted-foreground">
                  {inbound && !current && !next ? m.music_cue_empty({}, o) : m.subject_relation_empty_page({}, o)}
                </p>
              )
            )}
            {!missing && visible >= rows.length && navigation}
          </>
        )}
      </SubjectListPreview>
    </div>
  );
}
