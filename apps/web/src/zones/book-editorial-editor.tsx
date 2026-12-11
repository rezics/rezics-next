import type { Config, CustomField } from '@puckeditor/core';
import {
  BOOK_EDITORIAL_LIMITS,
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

const names: Record<ZoneLanguage, Record<BookEditorialSection, string>> = {
  en: { featured: 'Featured works', daily: 'Daily pick', themed: 'Themed lists', guide: 'Reading guide' },
  'zh-Hant': { featured: '精選作品', daily: '每日一書', themed: '主題書單', guide: '閱讀指南' },
  'zh-Hans': { featured: '精选作品', daily: '每日一书', themed: '主题书单', guide: '阅读指南' },
  ja: { featured: '注目の作品', daily: '今日の一冊', themed: 'テーマ別リスト', guide: '読書ガイド' },
  ko: { featured: '추천 작품', daily: '오늘의 책', themed: '주제별 목록', guide: '독서 안내' },
  de: { featured: 'Empfohlene Werke', daily: 'Buch des Tages', themed: 'Themenlisten', guide: 'Leseführer' },
  fr: { featured: 'Œuvres à la une', daily: 'Livre du jour', themed: 'Listes thématiques', guide: 'Guide de lecture' },
  es: { featured: 'Obras destacadas', daily: 'Libro del día', themed: 'Listas temáticas', guide: 'Guía de lectura' },
};

type EntriesField = CustomField<BookEditorialEntry[]>;

export function BookEditorialEntries({
  section,
  locale,
  value,
  onChange,
  readOnly,
  id,
}: Parameters<EntriesField['render']>[0] & { section: BookEditorialSection; locale: ZoneLanguage }) {
  const options = { locale };
  const languages = new Intl.DisplayNames([locale], { type: 'language' });
  const limit = BOOK_EDITORIAL_LIMITS[section];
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
      {value.map((entry, index) => {
        function replace(next: BookEditorialEntry) {
          onChange(value.map((item) => (item.id === entry.id ? next : item)));
        }
        function target(
          key: 'workId' | 'collectionId' | 'catalogueId' | 'chapterId' | 'day',
          label: string,
          required: boolean,
        ) {
          const fieldId = `${id}-${entry.id}-${key}`;
          const duplicate =
            key === 'day' && !!entry.day && value.some((item) => item.id !== entry.id && item.day === entry.day);
          return (
            <Field data-invalid={duplicate}>
              <FieldLabel htmlFor={fieldId}>
                {label}
                {required && ' *'}
              </FieldLabel>
              <Input
                id={fieldId}
                type={key === 'day' ? 'date' : 'text'}
                value={entry[key] ?? ''}
                aria-required={required}
                aria-invalid={duplicate}
                aria-describedby={duplicate ? `${fieldId}-overlap` : undefined}
                onChange={(event) => {
                  const next = { ...entry };
                  if (event.target.value) next[key] = event.target.value;
                  else delete next[key];
                  replace(next);
                }}
              />
              {duplicate && (
                <FieldError id={`${fieldId}-overlap`}>
                  {m.correction_date({}, options)} (UTC) · {m.library_bangumi_label_outcome_duplicate({}, options)}
                </FieldError>
              )}
            </Field>
          );
        }
        function note(language: string) {
          const fieldId = `${id}-${entry.id}-note-${language}`;
          return (
            <Field key={language}>
              <FieldLabel htmlFor={fieldId}>
                {m.collection_reading_note({}, options)} · {languages.of(language) ?? language}
              </FieldLabel>
              <Textarea
                id={fieldId}
                rows={2}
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
          <fieldset key={entry.id} className="min-w-0 space-y-3 border-t pt-3">
            <legend>
              {names[locale][section]} {index + 1}
            </legend>
            {section === 'daily' && target('day', `${m.correction_date({}, options)} (UTC)`, true)}
            {section !== 'themed' && target('workId', `${m.subject_work({}, options)} ID`, true)}
            {(section === 'featured' || section === 'themed') &&
              target('collectionId', m.library_saved_query_management_collection_id({}, options), section === 'themed')}
            {section === 'guide' && (
              <>
                {target('catalogueId', `${m.studio_book_catalogue({}, options)} ID`, !!entry.chapterId)}
                {target(
                  'chapterId',
                  `${m.book_reader_chapter({}, options)} · ${m.library_diary_occurrence_id({}, options)}`,
                  !!entry.catalogueId,
                )}
              </>
            )}
            {note(locale)}
            <details>
              <NativeDisclosureSummary>{m.zone_name_translations({}, options)}</NativeDisclosureSummary>
              <div className="space-y-3 pt-2">{UI_LOCALES.filter((language) => language !== locale).map(note)}</div>
            </details>
            <div className="flex flex-wrap gap-1">
              <Button type="button" variant="outline" size="sm" disabled={!index} onClick={() => move(index, -1)}>
                {m.library_member_move_up({}, options)}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === value.length - 1}
                onClick={() => move(index, 1)}
              >
                {m.library_member_move_down({}, options)}
              </Button>
              <Button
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
        type="button"
        variant="outline"
        disabled={value.length >= limit}
        onClick={() => onChange([...value, { id: crypto.randomUUID(), note: {} }])}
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
        label: m.candidate_editorial({}, { locale }),
        resolveFields({ props }) {
          const section = props.section as BookEditorialSection;
          const entries: EntriesField = {
            type: 'custom',
            render: (field) => <BookEditorialEntries {...field} locale={locale} section={section} />,
          };
          // Changing a populated section would silently reinterpret its targets.
          return {
            section: {
              type: 'select',
              label: m.changes_adoption({}, { locale }),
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
