import { ChevronDown } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { pickText } from '@rezics/composition';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref, subjectUrlForView } from '../../../../subject/load-subject';
import { FactRows } from '../../../pages/fact-rows';
import { spoilerLevel } from '../../../pages/shared';
import { SpoilerBlur } from '../../../pages/values';
import { profileSourceRecords } from '../../music-reader';
import { SourceRecordList } from '../../source-record-list';
import type { WorkReadingLink } from '../../work-reading-port';
import type { GameReaderField, GameReaderReady } from '../model';
import { linkClass } from './controls';
import { GameFact } from './evidence';
import { GameFactRow } from './presentation';

/** Opening evidence never fetches related subjects. A return opens only the group carrying the exact statement. */
export function GameWorkFacts({
  page,
  locale,
  spoiler,
  current,
  link: Link,
  selection,
  embedded,
}: {
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  current: () => boolean;
  link: WorkReadingLink;
  selection: string | undefined;
  embedded: boolean;
}) {
  const o = { locale: locale as never };
  const sources = profileSourceRecords(page.public.subject);
  const label = pickText(page.public.subject.labels, locale);
  const base = subjectHref({ id: page.public.subject.id, label: label.text }, locale);
  const groups = {
    facts: m.game_profile_facts({}, o),
    classification: m.game_profile_classification({}, o),
    credits: m.game_profile_credits({}, o),
    relations: m.game_profile_relations({}, o),
  };
  const unsupported = {
    platform: m.game_reader_platform({}, o),
    engine: m.game_reader_engine({}, o),
    language: m.game_reader_language({}, o),
    status: m.game_reader_status({}, o),
  };
  const renderField = (field: GameReaderField) => (
    <GameFactRow
      key={field.property}
      property={field.property}
      label={field.label.text || m.subject_value_unlabelled({}, o)}
      labelLang={field.label.lang ?? undefined}
    >
      {!field.statements.length ? <p>{m.release_fidelity_date_absent({}, o)}</p> : null}
      {field.statements.map((statement) => {
        const value = (
          <div
            key={statement.id}
            tabIndex={-1}
            data-game-current-assertion={statement.id}
            data-current-return-selection={selection === statement.id ? '' : undefined}
            className="min-w-0 rounded-sm data-[current-return-selection]:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <GameFact
              statement={statement}
              page={page}
              related={page.public.related}
              locale={locale}
              date={field.date}
              link={Link}
            />
          </div>
        );
        return spoilerLevel(statement) > spoiler ? (
          <SpoilerBlur
            key={statement.id}
            resetKey={spoiler}
            defer
            label={m.thread_reveal_spoiler({}, o)}
            hideLabel={m.subject_spoiler_hide({}, o)}
            canReveal={current}
          >
            {value}
          </SpoilerBlur>
        ) : (
          value
        );
      })}
    </GameFactRow>
  );
  const content = (
    <div className="min-w-0 space-y-4">
      {page.admitted && (
        <section aria-label={m.game_profile_facts({}, o)} data-slot="game-work-facts" className="min-w-0 space-y-4">
          {page.unsupported.length ? (
            <p role="status">
              {m.game_reader_missing({ fields: page.unsupported.map((kind) => unsupported[kind]).join(', ') }, o)}
            </p>
          ) : null}
          {!page.groups.length ? <p>{m.game_reader_empty({}, o)}</p> : null}
          {page.groups.map((group) => {
            const content = <FactRows>{group.fields.map(renderField)}</FactRows>;
            if (group.id === 'credits' || group.id === 'relations') {
              return (
                <details
                  key={group.id}
                  data-game-extra-group={group.id}
                  open={
                    group.fields.some((field) => field.statements.some((statement) => statement.id === selection)) ||
                    undefined
                  }
                  className="min-w-0"
                >
                  <NativeDisclosureSummary className="py-2 text-sm font-medium text-primary">
                    {groups[group.id]}
                  </NativeDisclosureSummary>
                  <section data-game-fact-group={group.id} className="pt-2">
                    {content}
                  </section>
                </details>
              );
            }
            return (
              <section key={group.id} data-game-fact-group={group.id} className="min-w-0 space-y-2">
                {(!embedded || group.id !== 'facts') && <h3 className="font-semibold">{groups[group.id]}</h3>}
                {content}
              </section>
            );
          })}
        </section>
      )}
      <nav className="flex flex-wrap gap-x-4" aria-label={m.game_reader_fallback({}, o)}>
        <Link className={linkClass} href={subjectUrlForView(base, 'details')}>
          {m.game_reader_fallback({}, o)}
        </Link>
        <Link className={linkClass} href={subjectUrlForView(base, 'edit')}>
          {m.facts_title({}, o)}
        </Link>
        {page.admitted ? (
          <Link className={linkClass} href={subjectUrlForView(base, 'game')}>
            {m.game_reader_correct({}, o)}
          </Link>
        ) : null}
        <Link className={linkClass} href={subjectUrlForView(base, 'relations')}>
          {m.subject_relations({}, o)}
        </Link>
      </nav>
      {sources.length > 0 && (
        <details className="min-w-0 space-y-2 border-t border-border pt-3 text-sm">
          <NativeDisclosureSummary className="py-2 font-medium text-primary">
            {m.subject_sources({}, o)}
          </NativeDisclosureSummary>
          <SourceRecordList sources={sources} empty={m.music_reader_source_unavailable({}, o)} />
        </details>
      )}
    </div>
  );
  if (!embedded || !page.admitted) return content;
  return (
    <details
      data-slot="game-all-facts"
      className="group/facts min-w-0 border-y border-border"
      open={!!selection || undefined}
    >
      <NativeDisclosureSummary className="flex min-h-11 items-center justify-between gap-3 py-3 font-medium">
        {groups.facts}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/facts:rotate-180" />
      </NativeDisclosureSummary>
      {content}
    </details>
  );
}
