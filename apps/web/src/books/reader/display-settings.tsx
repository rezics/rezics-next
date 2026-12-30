import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Switch } from '@rezics/ui/shadcn/switch';
import { BookOpen, CaseSensitive, ChevronDown, Minus, Plus, ScrollText, Type } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { defaultReadingLayout, useBrowserLayout, type useReadingLayout } from './reading-layout';
import './display-settings.css';
import './reader-appearance.css';

import {
  bookDisplayStorageKey,
  bookDisplayTabKey,
  bookTextSizes,
  defaultBookDisplay,
  parseBookDisplay,
  secondBookDisplayKey,
  type BookDisplay,
} from './display-values';
export {
  bookDisplayStorageKey,
  bookTextSizes,
  defaultBookDisplay,
  parseBookDisplay,
  type BookDisplay,
} from './display-values';

export type DisplayLayout = {
  display: BookDisplay;
  change: (patch: Partial<BookDisplay>) => void;
  storageAvailable: boolean;
};

// Only a live online chapter can provide an account layout. The offline reader keeps the same local controls.
export const ReaderDisplayContext = createContext<{
  layout: (Omit<DisplayLayout, 'display'> & { display: Partial<BookDisplay> }) | null;
  controls: (device: DisplayLayout) => ReactNode;
} | null>(null);

export function useBookDisplay() {
  const device = useBrowserLayout(bookDisplayStorageKey, defaultBookDisplay, parseBookDisplay);
  const alternate = useBrowserLayout(secondBookDisplayKey, defaultBookDisplay, parseBookDisplay);
  const account = useContext(ReaderDisplayContext);
  const [second, setSecond] = useState(false);
  const [tabError, setTabError] = useState(false);
  useLayoutEffect(() => {
    try {
      setSecond(window.sessionStorage.getItem(bookDisplayTabKey) === 'second');
    } catch {
      // The original layout remains usable even without tab storage.
    }
  }, []);
  function selectLayout(next: boolean) {
    setSecond(next);
    try {
      if (next) window.sessionStorage.setItem(bookDisplayTabKey, 'second');
      else window.sessionStorage.removeItem(bookDisplayTabKey);
      setTabError(false);
    } catch {
      setTabError(true);
    }
  }

  // The second layout is local. Only the main browser layout can supply defaults or be copied.
  const synced = account?.layout;
  const main = synced ? { ...synced, display: { ...device.display, ...synced.display } } : device;
  return {
    ...(second ? alternate : main),
    shared: !second && !!synced,
    sync: account?.controls(device),
    second,
    selectLayout,
    tabError,
  };
}

export function bookDisplayAttributes(display: BookDisplay) {
  return {
    'data-size': display.size,
    'data-width': display.width,
    'data-face': display.face,
    'data-indent': display.indent,
    'data-spacing': display.spacing,
    'data-line-spacing': display.lineSpacing,
    'data-paragraph-spacing': display.paragraphSpacing,
    'data-punctuation': display.punctuation,
  };
}

type DisplayOwner = ReturnType<typeof useBookDisplay>;
// Interactive stories share the typography controls but have no pages or reading progress bar.
type Appearance = DisplayOwner & Partial<ReturnType<typeof useReadingLayout>> & { locale: string; groupName?: string };

function toggle(label: string, checked: boolean, change: (value: boolean) => void) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
      {label}
      <Switch aria-label={label} checked={checked} onCheckedChange={change} />
    </label>
  );
}

function choices<Value extends string | number>(
  label: string,
  selected: Value,
  items: readonly (readonly [NoInfer<Value>, string, ReactNode?])[],
  change: (value: Value) => void,
  kind?: 'mode' | 'paper' | 'spread',
) {
  return (
    <fieldset data-choice={kind} className="min-w-0 space-y-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
        {items.map(([value, title, icon]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={kind === 'mode' && value === selected ? 'default' : 'ghost'}
            className={`ui-control-sm min-w-0 rounded-lg px-1.5 text-center leading-snug ${kind === 'mode' ? 'gap-2' : 'aria-pressed:bg-background aria-pressed:shadow-sm'} ${kind === 'paper' ? 'flex-col py-1.5 text-xs' : ''}`}
            aria-pressed={selected === value}
            onClick={() => change(value)}
          >
            {kind === 'paper' ? (
              <span
                aria-hidden="true"
                data-reader-paper={value}
                className="grid h-8 w-full place-items-center rounded-md border font-work-title text-base"
              >
                Aa
              </span>
            ) : (
              icon
            )}
            {title}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

export function BookDisplaySettings({
  display,
  change,
  storageAvailable,
  shared,
  sync,
  second,
  selectLayout,
  tabError,
  layout,
  setLayout,
  layoutStorageAvailable = true,
  locale,
  groupName,
}: Appearance) {
  const options = { locale: locale as never };
  const index = bookTextSizes.indexOf(display.size as (typeof bookTextSizes)[number]);
  const label = m.book_reader_display_settings({}, options);
  const standard = m.book_reader_display_standard({}, options);
  const spacing = [
    ['standard', standard],
    ['relaxed', m.book_reader_display_relaxed({}, options)],
  ] as const;
  const available = storageAvailable && layoutStorageAvailable;

  return (
    <details data-slot="book-display-settings" name={groupName} className="group/appearance min-w-0">
      <NativeDisclosureSummary
        title={label}
        className="ui-control-sm flex w-fit min-w-8 items-center justify-center gap-2 px-2 text-sm font-medium no-underline hover:bg-muted group-open/appearance:bg-muted"
      >
        {layout ? (
          <>
            <CaseSensitive aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.7} />
            <span className="sr-only">{label}</span>
          </>
        ) : (
          <>
            <Type aria-hidden="true" className="size-4 shrink-0" />
            <span>{label}</span>
            <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/appearance:rotate-180" />
          </>
        )}
      </NativeDisclosureSummary>
      <div
        data-reader-panel={groupName || layout ? '' : undefined}
        className="end-0 grid min-w-0 max-w-sm grid-cols-1 gap-4 p-4"
      >
        {layout && setLayout && (
          <>
            {choices(
              m.book_reader_display_mode({}, options),
              layout.mode,
              [
                [
                  'scroll',
                  m.book_reader_display_scroll({}, options),
                  <ScrollText aria-hidden="true" className="size-4 shrink-0" />,
                ],
                [
                  'paged',
                  m.book_reader_display_paged({}, options),
                  <BookOpen aria-hidden="true" className="size-4 shrink-0" />,
                ],
              ],
              (mode) => setLayout({ mode }),
              'mode',
            )}
            {layout.mode === 'paged' &&
              choices(
                m.book_reader_display_spread({}, options),
                layout.columns,
                [
                  [1, m.book_reader_display_single({}, options)],
                  [2, m.book_reader_display_double({}, options)],
                ],
                (columns) => setLayout({ columns }),
                'spread',
              )}
          </>
        )}
        <div
          role="group"
          aria-label={m.book_reader_display_size({}, options)}
          className="flex items-center justify-between gap-2"
        >
          <span className="text-sm font-medium">{m.book_reader_display_size({}, options)}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="ui-touch-target"
              disabled={index <= 0}
              aria-label={m.book_reader_display_smaller({}, options)}
              onClick={() => change({ size: bookTextSizes[index - 1]! })}
            >
              <Minus aria-hidden="true" />
            </Button>
            <output className="min-w-8 text-center tabular-nums" aria-live="polite">
              {new Intl.NumberFormat(locale).format(display.size)}
            </output>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="ui-touch-target"
              disabled={index >= bookTextSizes.length - 1}
              aria-label={m.book_reader_display_larger({}, options)}
              onClick={() => change({ size: bookTextSizes[index + 1]! })}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
        {choices(
          m.book_reader_display_face({}, options),
          display.face,
          [
            ['serif', m.book_reader_display_serif({}, options)],
            ['sans', m.book_reader_display_sans({}, options)],
          ],
          (face) => change({ face }),
        )}
        {layout && setLayout && (
          <>
            {choices(
              m.book_reader_display_theme({}, options),
              layout.theme,
              [
                ['follow', m.book_reader_display_follow({}, options)],
                ['light', m.shell_theme_light({}, options)],
                ['warm', m.book_reader_display_warm({}, options)],
                ['dark', m.shell_theme_dark({}, options)],
              ],
              (theme) => setLayout({ theme }),
              'paper',
            )}
            {choices(
              m.book_reader_display_ink({}, options),
              layout.ink,
              [
                ['default', standard],
                ['soft', m.book_reader_display_soft({}, options)],
              ],
              (ink) => setLayout({ ink }),
            )}
            {choices(
              m.book_reader_display_weight({}, options),
              layout.weight,
              [
                ['regular', standard],
                ['medium', m.book_reader_display_medium({}, options)],
                ['bold', m.editor_bold({}, options)],
              ],
              (weight) => setLayout({ weight }),
            )}
            {choices(
              m.book_reader_display_margins({}, options),
              layout.margins,
              [
                ['small', m.book_reader_display_tight({}, options)],
                ['medium', standard],
                ['large', m.book_reader_display_roomy({}, options)],
              ],
              (margins) => setLayout({ margins }),
            )}
          </>
        )}
        {choices(
          m.book_reader_display_width({}, options),
          display.width,
          [
            ['narrow', m.book_reader_display_narrow({}, options)],
            ['standard', standard],
            ['wide', m.book_reader_display_wide({}, options)],
          ],
          (width) => change({ width }),
        )}
        {choices(m.book_reader_display_line_spacing({}, options), display.lineSpacing, spacing, (lineSpacing) =>
          change({ lineSpacing }),
        )}
        {choices(
          m.book_reader_display_paragraph_spacing({}, options),
          display.paragraphSpacing,
          spacing,
          (paragraphSpacing) => change({ paragraphSpacing }),
        )}
        {choices(
          m.book_reader_display_spacing({}, options),
          display.spacing,
          [
            ['auto', m.book_reader_display_auto({}, options)],
            ['none', m.book_reader_display_none({}, options)],
          ],
          (spacing) => change({ spacing }),
        )}
        {choices(
          m.book_reader_display_punctuation({}, options),
          display.punctuation,
          [
            ['standard', standard],
            ['strict', m.book_reader_display_strict({}, options)],
          ],
          (punctuation) => change({ punctuation }),
        )}
        <div className="grid gap-1 text-sm font-medium">
          {toggle(m.book_reader_display_indent({}, options), display.indent, (indent) => change({ indent }))}
          {layout &&
            setLayout &&
            toggle(m.book_reader_display_progress({}, options), layout.progress, (progress) => setLayout({ progress }))}
          {layout &&
            setLayout &&
            layout.mode === 'paged' &&
            toggle(m.book_reader_display_motion({}, options), layout.motion, (motion) => setLayout({ motion }))}
        </div>
        <div className="grid gap-3 border-t pt-4">
          {choices(
            m.book_reader_layout_tab({}, options),
            second ? 'second' : 'main',
            [
              ['main', m.book_reader_layout_main({}, options)],
              ['second', m.book_reader_layout_second({}, options)],
            ],
            (value) => selectLayout(value === 'second'),
          )}
          {second && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.book_reader_layout_scope({}, options)}
            </p>
          )}
          {tabError && storageAvailable && (
            <p role="status" className="text-sm">
              {m.book_reader_layout_unavailable({}, options)}
            </p>
          )}
          {sync && <div hidden={second}>{sync}</div>}
          {(!available || (!second && !shared)) && (
            <p role={available ? undefined : 'status'} className="text-sm text-muted-foreground">
              {available ? m.book_reader_display_local({}, options) : m.book_reader_display_unavailable({}, options)}
            </p>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ui-control-sm"
            onClick={() => {
              change(defaultBookDisplay);
              setLayout?.(defaultReadingLayout);
            }}
          >
            {m.book_reader_display_reset({}, options)}
          </Button>
        </div>
      </div>
    </details>
  );
}
