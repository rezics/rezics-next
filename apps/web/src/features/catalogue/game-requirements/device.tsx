import { pickText } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useId, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { calendarDay, useCalendarDay } from '../game-reader/calendar';
import { gameSources } from '../game-reader/external';
import type { GameStatement } from '../game-reader/model';
import type { RequirementDefinitions, RequirementSubject } from './read';

const fields = [
  'rezics:gameDeviceName',
  'schema:softwareVersion',
  'rezics:gameRequirementOperatingSystem',
  'rezics:gameRequirementGraphics',
  'rezics:gameController',
] as const;
type Field = (typeof fields)[number];
type Selection = Partial<Record<Field, string>>;
const property = 'rezics:gameDeviceTest';
const reports = ['publisher', 'player', 'platform'] as const;

function observation(
  statement: GameStatement,
  definitions: RequirementDefinitions,
  read: RequirementSubject,
  locale: string,
) {
  const accepted = definitions.properties[property]?.qualifiers ?? [];
  const parts = new Map<string, GameStatement['qualifiers'][number]>();
  const sources = gameSources(statement);
  if (!sources.length) return;
  for (const part of statement.qualifiers) {
    const id = part.property.id;
    if (!accepted.includes(id) || parts.has(id) || definitions.properties[id]?.datatype !== part.property.data_type)
      return;
    parts.set(id, part);
  }
  function scalar(id: string) {
    const part = parts.get(id);
    return part?.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content.trim() : '';
  }
  function day(id: string) {
    const part = parts.get(id);
    if (part?.value.type !== 'value') return;
    return calendarDay(part.value.content, locale);
  }
  const from = day('schema:datePublished');
  const through = day('schema:endDate');
  const source = reports.find((role) => scalar('rezics:gameTestSource') === role);
  const result = scalar('rezics:gameTestResult');
  if (!from || !through || through < from || !source || !['works', 'limited', 'fails'].includes(result)) return;
  const values = new Map<Field, { value: string; label: string }>();
  for (const field of fields) {
    const value = scalar(field);
    if (!value) return;
    const label =
      parts.get(field)?.property.data_type === 'wikibase-item'
        ? pickText(read.related[value]?.labels ?? {}, locale).text
        : value;
    if (!label) return;
    values.set(field, { value, label });
  }
  return {
    id: statement.id,
    values,
    source,
    from,
    through,
    result,
    sources,
    readability: scalar('rezics:gameTextReadability'),
    accessibility: scalar('rezics:gameAccessibility'),
  };
}

/** A test remains one observation. Never splice a controller or GPU from a different build into it. */
export function DeviceComparison({
  statements,
  definitions,
  read,
  locale,
  digest,
}: {
  statements: GameStatement[];
  definitions: RequirementDefinitions;
  read: RequirementSubject;
  locale: string;
  digest: string;
}) {
  const id = useId();
  const today = useCalendarDay();
  const o = { locale: locale as never };
  const name = (field: string) => pickText(definitions.properties[field]?.labels ?? {}, locale).text;
  const [selected, choose] = useState<Selection>({});
  const evidence = statements.flatMap((statement) => {
    if (statement.rezics.release !== digest) return [];
    const report = observation(statement, definitions, read, locale);
    return report ? [report] : [];
  });
  if (!evidence.length) return <p className="text-sm text-muted-foreground">{m.game_device_unknown({}, o)}</p>;

  const options = fields.map((field) => ({
    field,
    choices: [
      ...new Map(
        evidence.map(({ values }) => {
          const choice = values.get(field)!;
          return [choice.value, choice];
        }),
      ).values(),
    ],
  }));
  const title = {
    publisher: m.game_device_author({}, o),
    player: m.game_device_player({}, o),
    platform: m.game_device_platform({}, o),
  };
  const mismatch = (report: (typeof evidence)[number]) =>
    fields.filter((key) => report.values.get(key)?.value !== selected[key]);
  const matches = evidence.filter((report) => !mismatch(report).length);
  const closest = evidence.map(mismatch).sort((a, b) => a.length - b.length)[0]!;
  const unknown = m.game_device_unknown({}, o);
  return (
    <NativeDisclosure label={m.game_device_compare({}, o)}>
      <div className="grid min-w-0 gap-3 py-3 sm:grid-cols-2">
        {options.map(({ field, choices }) => (
          <div key={field} className="min-w-0 space-y-1">
            <label htmlFor={id + field} className="block text-sm font-medium first-letter:uppercase">
              {name(field)}
            </label>
            <ChoiceField
              id={id + field}
              value={selected[field] ?? ''}
              items={[{ value: '', label: m.game_device_other({}, o) }, ...choices]}
              onValueChange={(value) => {
                if (field === fields[0]) {
                  const report = evidence.find((row) => row.values.get(field)?.value === value);
                  choose(report ? Object.fromEntries(fields.map((key) => [key, report.values.get(key)!.value])) : {});
                } else choose({ ...selected, [field]: value });
              }}
            />
          </div>
        ))}
      </div>
      {!matches.length ? (
        <p role="status" className="text-sm">
          {selected[fields[0]] ? m.game_device_mismatch({ field: closest.map(name).join(' · ') }, o) : unknown}
        </p>
      ) : (
        <dl aria-live="polite" className="divide-y text-sm">
          {reports.map((role) => {
            const group = matches.filter(({ source }) => source === role);
            return (
              <div key={role} className="min-w-0 space-y-2 py-3 wrap-anywhere">
                <dt className="font-medium">{title[role]}</dt>
                {!group.length && <dd className="text-muted-foreground">{unknown}</dd>}
                {group.map(({ id, from, through, result, accessibility, readability, sources }) => (
                  <dd key={id} className="space-y-1">
                    <p>
                      {today < from || today > through
                        ? m.game_device_expired({}, o)
                        : result === 'works'
                          ? m.game_device_pass({}, o)
                          : result === 'limited'
                            ? m.game_device_partial({}, o)
                            : m.game_device_fail({}, o)}
                      {' · '}
                      <time dateTime={from}>{from}</time> – <time dateTime={through}>{through}</time>
                    </p>
                    {readability && (
                      <p>
                        {name('rezics:gameTextReadability')} · {readability}
                      </p>
                    )}
                    {accessibility && (
                      <p>
                        {name('rezics:gameAccessibility')} · {accessibility}
                      </p>
                    )}
                    {sources.map((source) => (
                      <a
                        className="ui-touch-target me-4 inline-flex items-center text-destination hover:underline"
                        key={source.href}
                        target="_blank"
                        rel="noreferrer noopener nofollow"
                        href={source.href}
                      >
                        {m.subject_source({}, o)} · {source.host}
                      </a>
                    ))}
                  </dd>
                ))}
              </div>
            );
          })}
        </dl>
      )}
    </NativeDisclosure>
  );
}
