import { useId } from 'react';
import { blogThemePresets, isBlogThemeLabel, type BlogThemeSettings } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { CurrentValues, type ComparedValue } from '../admin/current-values';
import type { ThemeControls } from './composition';

function styleOptions() {
  return {
    surface: {
      label: m.blog_appearance_background(),
      values: {
        paper: m.book_reader_display_warm(),
        white: m.blog_appearance_white(),
        ink: m.blog_appearance_ink(),
        auto: m.shell_theme_system(),
      },
    },
    font: {
      label: m.book_reader_display_face(),
      values: {
        serif: m.editor_preferences_serif(),
        sans: m.editor_preferences_sans(),
        mono: m.editor_preferences_mono(),
      },
    },
    measure: {
      label: m.book_reader_display_width(),
      values: {
        narrow: m.book_reader_display_narrow(),
        regular: m.book_reader_display_standard(),
        wide: m.book_reader_display_wide(),
      },
    },
    header: {
      label: m.blog_appearance_header(),
      values: {
        masthead: m.blog_appearance_masthead(),
        sidebar: m.blog_appearance_sidebar(),
      },
    },
    listing: {
      label: m.blog_appearance_posts(),
      values: {
        stream: m.blog_appearance_stream(),
        grid: m.library_layout_grid(),
        index: m.blog_appearance_index(),
      },
    },
    cover: {
      label: m.blog_appearance_cover(),
      values: {
        wide: m.book_reader_display_wide(),
        inline: m.blog_appearance_inline(),
        hidden: m.editor_preferences_hidden(),
      },
    },
  };
}

export function ThemeChanges({ current, draft }: { current: BlogThemeSettings; draft: BlogThemeSettings }) {
  const options = styleOptions();
  const home = (settings: BlogThemeSettings) =>
    settings.home
      .map(
        (section) =>
          ({
            intro: m.blog_appearance_intro(),
            posts: m.blog_appearance_posts(),
            links: m.settings_profile_links(),
          })[section],
      )
      .join(' · ');
  const links = (settings: BlogThemeSettings) =>
    settings.links.map(({ label, href }) => label + ' · ' + href).join('\n');
  const styles = (Object.keys(options) as (keyof typeof options)[]).map((key): ComparedValue => {
    const { label, values } = options[key];
    const names: Record<string, string> = values;
    return [label, names[current[key]]!, names[draft[key]]!];
  });
  return (
    <CurrentValues
      rows={[
        [m.blog_appearance_name(), current.name ?? '', draft.name ?? ''],
        [
          m.book_reader_display_theme(),
          current.theme === 'journal' ? 'Journal' : 'Folio',
          draft.theme === 'journal' ? 'Journal' : 'Folio',
        ],
        [m.blog_appearance_accent(), current.accent, draft.accent],
        ...styles,
        [m.blog_appearance_sections(), home(current), home(draft)],
        [m.settings_profile_links(), links(current), links(draft)],
      ]}
    />
  );
}

export function StyleFields({ theme, change }: ThemeControls) {
  const id = useId();
  const options = styleOptions();
  const validAccent = /^#[0-9a-f]{6}$/i.test(theme.accent);
  function option<K extends 'font' | 'measure' | 'header' | 'listing' | 'cover' | 'surface'>(
    key: K,
    label: string,
    values: Record<BlogThemeSettings[K], string>,
  ) {
    return (
      <ChoiceField
        label={label}
        value={theme[key]}
        wrap
        onValueChange={(value) => change({ ...theme, [key]: value })}
        items={Object.entries(values).map(([value, text]) => ({ value, label: String(text) }))}
      />
    );
  }
  return (
    <>
      <div role="group" aria-label={m.book_reader_display_theme()} className="grid grid-cols-2 gap-2">
        {(['journal', 'folio'] as const).map((key) => {
          const preset = blogThemePresets[key];
          return (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="h-12 rounded-lg aria-pressed:border-primary aria-pressed:bg-primary/5"
              aria-pressed={theme.theme === key}
              onClick={() => change({ ...theme, ...preset, home: theme.home, links: theme.links }, true)}
            >
              <span aria-hidden className="size-3 rounded-full" style={{ background: preset.accent }} />
              <span className={key === 'journal' ? 'font-serif text-lg' : 'text-base font-semibold'}>
                {key === 'journal' ? 'Journal' : 'Folio'}
              </span>
            </Button>
          );
        })}
        <p className="col-span-full text-xs text-muted-foreground">{m.blog_appearance_preset()}</p>
      </div>
      <Field className="gap-1.5">
        <FieldLabel htmlFor={id}>{m.blog_appearance_name()}</FieldLabel>
        <Input
          id={id}
          aria-invalid={!!theme.name?.trim() && !isBlogThemeLabel(theme.name.trim())}
          value={theme.name ?? ''}
          placeholder={theme.theme === 'journal' ? 'Journal' : 'Folio'}
          maxLength={64}
          onChange={(event) => change({ ...theme, name: event.target.value })}
        />
      </Field>
      <div className="grid min-w-0 grid-cols-2 items-start gap-3">
        <Field className="min-w-0 gap-1.5">
          <FieldLabel htmlFor={id + '-hex'}>{m.blog_appearance_accent()}</FieldLabel>
          <div className="flex gap-1.5">
            <Input
              type="color"
              className="size-9 shrink-0 cursor-pointer rounded-md p-0.5"
              aria-label={m.blog_appearance_accent()}
              value={validAccent ? theme.accent : blogThemePresets[theme.theme].accent}
              onChange={(event) => change({ ...theme, accent: event.target.value })}
            />
            <Input
              id={id + '-hex'}
              dir="ltr"
              className="px-2 font-mono text-sm"
              aria-invalid={!validAccent}
              maxLength={7}
              value={theme.accent}
              onChange={(event) => change({ ...theme, accent: event.target.value })}
            />
          </div>
          {!validAccent && <span className="text-sm text-destructive">#RRGGBB</span>}
        </Field>
        {option('surface', options.surface.label, options.surface.values)}
        {option('font', options.font.label, options.font.values)}
        {option('measure', options.measure.label, options.measure.values)}
        {option('header', options.header.label, options.header.values)}
        {option('listing', options.listing.label, options.listing.values)}
        {option('cover', options.cover.label, options.cover.values)}
      </div>
    </>
  );
}
