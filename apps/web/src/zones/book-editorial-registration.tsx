import type { Config, CustomField } from '@puckeditor/core';
import { BookEditorialEntries } from './book-editorial-editor';
import { UI_LOCALES, type BookEditorialEntry, type BookEditorialSection, type ZoneLanguage } from '@rezics/composition';
import { m } from '../paraglide/messages.js';
import { bookEditorialNames as names } from './book-editorial-names';
import { BookEditorialPlan, otherEditorialDays } from './book-editorial-plan';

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
