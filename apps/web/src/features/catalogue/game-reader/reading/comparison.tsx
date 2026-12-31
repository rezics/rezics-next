import { Fragment, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { spoilerLevel } from '../../../pages/shared';
import { SpoilerBlur } from '../../../pages/values';
import type { SubjectRead, WorkReleaseCardField } from '@rezics/client';
import type { ReleaseCardFields } from '../../work-release-cards';
import { m } from '../../../../paraglide/messages.js';
import type { WorkReadingLink } from '../../work-reading-port';
import type { GameReaderReady } from '../model';
import { GameFact, GameFactValue } from './evidence';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { GameFactRow } from './presentation';
import { FactRows } from '../../../pages/fact-rows';

type WorkReleaseCardView = Extract<
  NonNullable<GameReaderReady['workReleaseCards']>,
  { state: 'available' }
>['cards'][number];
type WorkReleaseCardProperty = keyof ReleaseCardFields;

/** Comparison cards keep the native inverse-link order of the current bounded release page. */
export function releaseComparison({
  card,
  page,
  locale,
  link,
  current,
  compact = true,
  spoiler = 0,
  detail,
}: {
  card: WorkReleaseCardView;
  page: GameReaderReady;
  locale: string;
  link: WorkReadingLink;
  current?: () => boolean;
  compact?: boolean;
  spoiler?: number;
  detail?: ReactNode;
}) {
  const o = { locale: locale as never };
  const related: SubjectRead['related'] = Object.fromEntries(
    Object.entries(card.related).map(([id, item]) => [
      id,
      { type: item.type, labels: item.label ? { [item.label.language]: item.label.value } : {} },
    ]),
  );
  const attributes: Record<string, WorkReleaseCardField> = card.fields;
  const groups: { id: string; label: string; properties: WorkReleaseCardProperty[] }[] = [
    { id: 'platform', label: m.game_reader_compare_platform_label({}, o), properties: ['schema:gamePlatform'] },
    { id: 'language', label: m.game_reader_compare_language_label({}, o), properties: ['schema:inLanguage'] },
    { id: 'date', label: m.game_reader_compare_date_label({}, o), properties: ['schema:datePublished'] },
    { id: 'format', label: m.literary_edition_compare_format({}, o), properties: ['wdt:P437'] },
    {
      id: 'status',
      label: m.game_reader_compare_status_label({}, o),
      properties: ['schema:creativeWorkStatus', 'wdt:P5804', 'rezics:releaseStatus'],
    },
    { id: 'age', label: m.game_reader_compare_age_label({}, o), properties: ['wdt:P2899', 'schema:contentRating'] },
    { id: 'publisher', label: m.game_reader_compare_publisher_label({}, o), properties: ['schema:publisher'] },
    { id: 'producer', label: m.game_reader_compare_producer_label({}, o), properties: ['schema:producer', 'wdt:P162'] },
    { id: 'developer', label: m.game_reader_compare_developer_label({}, o), properties: ['wdt:P178'] },
  ];
  const preview = groups.slice(0, 3).flatMap(({ id, label, properties }) => {
    const field = attributes[properties[0]!]!;
    if (field.state !== 'available') return [];
    const statements = field.statements.filter((statement) => spoilerLevel(statement) <= spoiler);
    return statements.length ? [{ id, label, statements }] : [];
  });
  return {
    preview: !!preview.length && (
      <dl
        data-slot="game-release-attributes"
        className="min-w-0 text-[13px] leading-snug text-muted-foreground sm:text-sm"
      >
        {preview.map(({ id, label, statements }, index) => (
          <div key={id} className="inline min-w-0 wrap-anywhere">
            <dt className="sr-only">{label}</dt>
            <dd className="inline min-w-0 [&_a]:min-h-6 [&_a]:px-0 [&_p]:inline">
              {statements.map((statement, offset) => (
                <Fragment key={statement.id}>
                  {(index > 0 || offset > 0) && <span aria-hidden>{' ·\u00a0'}</span>}
                  <GameFactValue
                    statement={statement}
                    page={page}
                    related={related}
                    locale={locale}
                    date={id === 'date'}
                    link={link}
                  />
                </Fragment>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    ),
    details: (
      <details className="group/comparison min-w-0 open:w-full" data-slot="work-release-comparison">
        <NativeDisclosureSummary className="ui-touch-target flex min-h-8 items-center justify-between gap-1 rounded-md px-1.5 py-1 text-[13px] font-medium text-foreground wrap-anywhere hover:bg-muted sm:text-sm">
          {m.game_reader_compare_title({}, o)}
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/comparison:rotate-180" />
        </NativeDisclosureSummary>
        <FactRows className="border-y border-border [&_a]:px-0">
          {groups.map((group) => {
            const fields = group.properties.map((property) => attributes[property]!);
            const available = fields.filter((field) => field.state === 'available');
            const states = [
              ...new Set(
                fields
                  .filter(
                    (field) =>
                      field.state !== 'available' &&
                      (!compact || !available.length || field.state === 'unavailable' || field.state === 'withheld'),
                  )
                  .map((field) => field.state),
              ),
            ];
            return (
              <GameFactRow key={group.id} label={group.label}>
                {available.flatMap((field) =>
                  field.statements.map((statement) => {
                    const fact = (
                      <GameFact
                        key={statement.id}
                        statement={statement}
                        page={page}
                        related={related}
                        locale={locale}
                        date={statement.property.id === 'schema:datePublished'}
                        link={link}
                        compact={compact}
                        evidenceFor={group.label}
                      />
                    );
                    return spoilerLevel(statement) > spoiler ? (
                      <SpoilerBlur
                        key={statement.id}
                        resetKey={spoiler}
                        defer
                        {...(current && { canReveal: current })}
                        label={m.thread_reveal_spoiler({}, o)}
                        hideLabel={m.subject_spoiler_hide({}, o)}
                      >
                        {fact}
                      </SpoilerBlur>
                    ) : (
                      fact
                    );
                  }),
                )}
                {states.map((state) => (
                  <p key={state} className={available.length ? 'text-sm text-muted-foreground' : undefined}>
                    {state === 'unavailable'
                      ? m.game_reader_compare_field_unavailable({}, o)
                      : state === 'withheld'
                        ? m.game_reader_compare_withheld({}, o)
                        : state === 'missing'
                          ? m.game_reader_compare_missing({}, o)
                          : m.game_reader_compare_unsupported({}, o)}
                  </p>
                ))}
              </GameFactRow>
            );
          })}
        </FactRows>
        {detail}
      </details>
    ),
  };
}
