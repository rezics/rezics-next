import type { Config, CustomField } from '@puckeditor/core';
import { useId, useRef } from 'react';
import {
  BOOK_EDITORIAL_LIMITS,
  BOOK_GUIDE_LIMITS,
  UI_LOCALES,
  type BookEditorialEntry,
  type BookEditorialSection,
  type ZoneLanguage,
} from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldError, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { BookEditorialChapter } from './book-editorial-chapter';
import { BookEditorialCollection } from './book-editorial-collection';
import { bookEditorialNames as names } from './book-editorial-names';
import { BookEditorialPlan, BookScheduleDay, otherEditorialDays } from './book-editorial-plan';
import { BookEditorialWork } from './book-editorial-work';
import { isZoneSubjectId } from './destinations';

function GuideCounts({ entries, locale }: { entries: BookEditorialEntry[]; locale: ZoneLanguage }) {
  const options = { locale };
  // Composition counts even an incomplete reference by the presence of the chapter ID.
  const chapters = entries.filter((entry) => entry.chapterId !== undefined).length;
  const classics = entries.length - chapters;
  const canAdd = entries.length < BOOK_EDITORIAL_LIMITS.guide;
  return (
    <div role="status" className="space-y-1 text-sm">
      <p>
        {m.bd_guidelimit_chapters({}, options)} ({chapters}/{BOOK_GUIDE_LIMITS.chapters}) ·{' '}
        {m.bd_guidelimit_classics({}, options)} ({classics}/{BOOK_GUIDE_LIMITS.classics})
      </p>
      {entries.length === BOOK_EDITORIAL_LIMITS.guide && (
        <p>{m.bd_desk_full({ limit: BOOK_EDITORIAL_LIMITS.guide }, options)}</p>
      )}
      {chapters > BOOK_GUIDE_LIMITS.chapters ? (
        <FieldError>{m.bd_guidelimit_chapters_over({}, options)}</FieldError>
      ) : canAdd && chapters === BOOK_GUIDE_LIMITS.chapters ? (
        <p>{m.bd_guidelimit_chapters_full({}, options)}</p>
      ) : null}
      {classics > BOOK_GUIDE_LIMITS.classics ? (
        <FieldError>{m.bd_guidelimit_classics_over({}, options)}</FieldError>
      ) : canAdd && classics === BOOK_GUIDE_LIMITS.classics ? (
        <p>{m.bd_guidelimit_classics_full({}, options)}</p>
      ) : null}
    </div>
  );
}

type EntriesField = CustomField<BookEditorialEntry[]>;
type EditorialField = EntriesField & {
  target: string;
  section: BookEditorialSection;
  locale: ZoneLanguage;
  otherDays: string[];
};

// Puck retains the custom renderer when a selection changes. Read the current draft from the resolved field.
const renderEntries: EntriesField['render'] = (field) => {
  const { target, section, locale, otherDays } = field.field as EditorialField;
  return (
    <BookEditorialEntries key={target} {...field} section={section} locale={locale} occupied={new Set(otherDays)} />
  );
};

export function BookEditorialEntries({
  section,
  locale,
  value,
  onChange,
  readOnly,
  id,
  occupied,
}: Parameters<EntriesField['render']>[0] & {
  section: BookEditorialSection;
  locale: ZoneLanguage;
  occupied?: ReadonlySet<string> | undefined;
}) {
  const options = { locale };
  const panel = useId();
  const rows = useRef(new Map<string, HTMLFieldSetElement>());
  const inserted = useRef<{ id: string; from: Element | null } | null>(null);
  const languages = new Intl.DisplayNames([locale], { type: 'language' });
  const limit = BOOK_EDITORIAL_LIMITS[section];
  function add(day?: string) {
    if (readOnly || value.length >= limit) return;
    if (day && (occupied?.has(day) || value.some((entry) => entry.day === day))) return;
    const id = crypto.randomUUID();
    inserted.current = { id, from: document.activeElement };
    onChange([...value, { id, note: {}, ...(day ? { day } : {}) }]);
  }
  function move(index: number, offset: number) {
    const next = [...value];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    onChange(next);
  }

  return (
    <fieldset className="min-w-0 space-y-4" disabled={readOnly}>
      <legend>
        {names[locale][section]} ({value.length}/{limit})
      </legend>
      {section === 'guide' && <GuideCounts entries={value} locale={locale} />}
      {section === 'daily' && !readOnly && (
        <BookScheduleDay
          locale={locale}
          entries={value}
          occupied={occupied}
          onAdd={add}
          onEdit={(entryId) => rows.current.get(entryId)?.focus()}
        />
      )}
      {value.map((entry, index) => {
        const pairedWork = !!(
          section === 'guide' &&
          entry.workId &&
          isZoneSubjectId(entry.workId) &&
          (entry.catalogueId || entry.chapterId)
        );
        const entryNeedsAttention =
          (section === 'featured' &&
            !!entry.workId &&
            value.some((item) => item.id !== entry.id && item.workId === entry.workId)) ||
          (section === 'guide' &&
            (entry.catalogueId !== undefined || entry.chapterId !== undefined) &&
            (!isZoneSubjectId(entry.catalogueId ?? '') || !isZoneSubjectId(entry.chapterId ?? '')));
        function replace(next: BookEditorialEntry) {
          if (readOnly) return;
          onChange(value.map((item) => (item.id === entry.id ? next : item)));
        }
        function target(
          key: 'workId' | 'collectionId' | 'catalogueId' | 'chapterId' | 'day',
          label: string,
          required: boolean,
        ) {
          const fieldId = `${panel}-${id}-${entry.id}-${key}`;
          const otherDay = key === 'day' && !!entry.day && !!occupied?.has(entry.day);
          const duplicate =
            (key === 'day' || (key === 'workId' && section === 'featured')) &&
            !!entry[key] &&
            (otherDay || value.some((item) => item.id !== entry.id && item[key] === entry[key]));
          const invalidPair =
            (key === 'catalogueId' || key === 'chapterId') &&
            (required || entry[key] !== undefined) &&
            !isZoneSubjectId(entry[key] ?? '');
          const locked = key === 'workId' && pairedWork;
          const description = invalidPair ? 'pair' : duplicate ? 'overlap' : locked ? 'locked' : undefined;
          return (
            <Field data-invalid={duplicate || invalidPair}>
              <FieldLabel htmlFor={fieldId}>
                {label}
                {required && ' *'}
              </FieldLabel>
              <Input
                id={fieldId}
                type={key === 'day' ? 'date' : 'text'}
                value={entry[key] ?? ''}
                readOnly={locked}
                aria-required={required}
                aria-invalid={duplicate || invalidPair}
                aria-describedby={description ? `${fieldId}-${description}` : undefined}
                onChange={(event) => {
                  if (locked) return;
                  const next = { ...entry };
                  if (event.target.value) next[key] = event.target.value;
                  else delete next[key];
                  replace(next);
                }}
              />
              {invalidPair && <FieldError id={`${fieldId}-pair`}>{m.bd_guidelimit_pair({}, options)}</FieldError>}
              {locked && (
                <p id={`${fieldId}-locked`} className="text-sm text-muted-foreground">
                  {m.book_curate_locked({}, options)}
                </p>
              )}
              {duplicate && (
                <FieldError id={`${fieldId}-overlap`}>
                  {otherDay
                    ? m.bd_desk_other({}, options)
                    : key === 'day'
                      ? m.book_curate_duplicate_day({}, options)
                      : m.book_curate_duplicate_work({}, options)}
                </FieldError>
              )}
            </Field>
          );
        }
        function note(language: string) {
          const fieldId = `${panel}-${id}-${entry.id}-note-${language}`;
          return (
            <Field key={language}>
              <FieldLabel htmlFor={fieldId}>
                {m.collection_reading_note({}, options)} · {languages.of(language) ?? language}
              </FieldLabel>
              <Textarea
                id={fieldId}
                rows={2}
                maxLength={280}
                dir="auto"
                lang={language}
                value={entry.note[language] ?? ''}
                onChange={(event) => {
                  const note = { ...entry.note };
                  if (event.target.value) note[language] = event.target.value;
                  else delete note[language];
                  replace({ ...entry, note });
                }}
              />
            </Field>
          );
        }
        return (
          <fieldset
            key={entry.id}
            tabIndex={-1}
            className="min-w-0 scroll-mt-4 space-y-3 border-t pt-3 focus-visible:outline-2 focus-visible:outline-ring"
            ref={(row) => {
              if (!row) {
                rows.current.delete(entry.id);
                return;
              }
              rows.current.set(entry.id, row);
              const pending = inserted.current;
              if (pending?.id !== entry.id) return;
              inserted.current = null;
              const doc = row.ownerDocument;
              if (doc.activeElement === pending.from || doc.activeElement === doc.body) row.focus();
            }}
          >
            <legend>
              {names[locale][section]} {index + 1}
              {section === 'guide' && (
                <>
                  {' · '}
                  {entry.chapterId !== undefined
                    ? m.book_reader_chapter({}, options)
                    : m.bd_guidelimit_classic({}, options)}
                </>
              )}
            </legend>
            {section === 'daily' && target('day', `${m.correction_date({}, options)} (UTC)`, true)}
            {section !== 'themed' && (
              <BookEditorialWork
                locale={locale}
                workId={entry.workId}
                locked={pairedWork}
                disabled={readOnly}
                onSelect={(workId) => {
                  if (!pairedWork) replace({ ...entry, workId });
                }}
              />
            )}
            {(section === 'featured' || section === 'themed') && (
              <>
                <BookEditorialCollection
                  locale={locale}
                  workId={section === 'featured' ? entry.workId : undefined}
                  collectionId={entry.collectionId}
                  disabled={!!readOnly}
                  onSelect={(collectionId) => {
                    const next = { ...entry };
                    if (collectionId) next.collectionId = collectionId;
                    else delete next.collectionId;
                    replace(next);
                  }}
                />
              </>
            )}
            {section === 'guide' && (
              <>
                <BookEditorialChapter
                  key={JSON.stringify([locale, entry.workId])}
                  locale={locale}
                  workId={entry.workId}
                  catalogueId={entry.catalogueId}
                  chapterId={entry.chapterId}
                  disabled={!!readOnly}
                  onSelect={(chapter) => {
                    const next = { ...entry };
                    if (chapter) Object.assign(next, chapter);
                    else {
                      delete next.catalogueId;
                      delete next.chapterId;
                    }
                    replace(next);
                  }}
                />
              </>
            )}
            <details open={entryNeedsAttention || undefined}>
              <NativeDisclosureSummary>{m.bd_names_ids({}, options)}</NativeDisclosureSummary>
              <div className="space-y-3 pt-2">
                {section !== 'themed' && target('workId', m.subject_work({}, options), true)}
                {(section === 'featured' || section === 'themed') &&
                  target('collectionId', m.bulk_operation_collection({}, options), section === 'themed')}
                {section === 'guide' && (
                  <>
                    {target('catalogueId', m.studio_book_catalogue({}, options), entry.chapterId !== undefined)}
                    {target('chapterId', m.library_diary_occurrence_id({}, options), entry.catalogueId !== undefined)}
                  </>
                )}
              </div>
            </details>
            {note(locale)}
            <details>
              <NativeDisclosureSummary>{m.zone_name_translations({}, options)}</NativeDisclosureSummary>
              <div className="space-y-3 pt-2">{UI_LOCALES.filter((language) => language !== locale).map(note)}</div>
            </details>
            <div className="flex flex-wrap gap-1">
              <Button
                className="ui-control-sm"
                type="button"
                variant="outline"
                size="sm"
                disabled={!index}
                onClick={() => move(index, -1)}
              >
                {m.library_member_move_up({}, options)}
              </Button>
              <Button
                className="ui-control-sm"
                type="button"
                variant="outline"
                size="sm"
                disabled={index === value.length - 1}
                onClick={() => move(index, 1)}
              >
                {m.library_member_move_down({}, options)}
              </Button>
              <Button
                className="ui-control-sm"
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onChange(value.filter((item) => item.id !== entry.id))}
              >
                {m.library_remove({}, options)}
              </Button>
            </div>
          </fieldset>
        );
      })}
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        disabled={value.length >= limit}
        onClick={() => add()}
      >
        {m.correction_add({}, options)}
      </Button>
    </fieldset>
  );
}

export function withBookEditorialEditor(config: Config, language: string): Config {
  const locale = UI_LOCALES.find((item) => item === language) ?? 'en';
  const component = config.components.BookEditorial!;
  return {
    ...config,
    components: {
      ...config.components,
      BookEditorial: {
        ...component,
        label: m.bd_desk_block({}, { locale }),
        render: ({ section, entries }) => (
          <BookEditorialPlan
            section={section}
            title={names[locale][section as BookEditorialSection]}
            locale={locale}
            entries={entries}
          />
        ),
        resolveFields({ props }, { appState }) {
          const section = props.section as BookEditorialSection;
          const entries: EditorialField = {
            type: 'custom',
            target: props.id,
            section,
            locale,
            otherDays: section === 'daily' ? [...otherEditorialDays(appState.data.content, props.id)] : [],
            render: renderEntries,
          };
          // Changing a populated section would silently reinterpret its targets.
          return {
            section: {
              type: 'select',
              label: m.bd_desk_section({}, { locale }),
              options: Object.entries(names[locale])
                .filter(([key]) => !props.entries.length || key === section)
                .map(([value, label]) => ({ label, value })),
            },
            entries,
          };
        },
      },
    },
  };
}
