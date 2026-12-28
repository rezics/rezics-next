import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Minus, Plus, Type } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import './display-settings.css';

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

function useBrowserLayout(key: string): DisplayLayout {
  const [display, setDisplay] = useState<BookDisplay>(() => ({ ...defaultBookDisplay }));
  const [storageAvailable, setStorageAvailable] = useState(true);
  const current = useRef(display);
  useEffect(() => {
    function load(event?: StorageEvent) {
      if (event?.key && event.key !== key) return;
      try {
        const loaded = parseBookDisplay(window.localStorage.getItem(key));
        current.current = loaded;
        setDisplay(loaded);
        setStorageAvailable(true);
      } catch {
        setStorageAvailable(false);
      }
    }
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [key]);
  const change = (patch: Partial<BookDisplay>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setDisplay(next);
    try {
      window.localStorage.setItem(key, JSON.stringify({ version: 1, ...next }));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  };
  return { display, change, storageAvailable };
}

export function useBookDisplay() {
  const device = useBrowserLayout(bookDisplayStorageKey);
  const alternate = useBrowserLayout(secondBookDisplayKey);
  const account = useContext(ReaderDisplayContext);
  const [second, setSecond] = useState(false);
  const [tabError, setTabError] = useState(false);
  useEffect(() => {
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
const control = 'ui-control-sm min-w-0 text-start';
const sizeControl = 'ui-touch-target';

export function BookDisplaySettings({
  display,
  change,
  storageAvailable,
  shared,
  sync,
  second,
  selectLayout,
  tabError,
  locale,
  groupName,
}: DisplayOwner & { locale: string; groupName?: string }) {
  const options = { locale: locale as never };
  const index = bookTextSizes.indexOf(display.size as (typeof bookTextSizes)[number]);
  const group = <Key extends 'width' | 'face' | 'spacing' | 'punctuation' | 'lineSpacing' | 'paragraphSpacing'>(
    key: Key,
    label: string,
    choices: readonly (readonly [BookDisplay[Key], string])[],
  ) => (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1">
        {choices.map(([value, title]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={display[key] === value ? 'secondary' : 'outline'}
            className={control}
            aria-pressed={display[key] === value}
            onClick={() => change({ [key]: value })}
          >
            {title}
          </Button>
        ))}
      </div>
    </fieldset>
  );
  return (
    <details data-slot="book-display-settings" name={groupName} className="group/appearance min-w-0">
      <NativeDisclosureSummary
        title={m.book_reader_display_settings({}, options)}
        className="ui-control-sm flex min-w-8 w-fit items-center justify-center gap-2 px-2 text-sm font-medium no-underline hover:bg-muted"
      >
        <Type aria-hidden="true" className="size-4 shrink-0" />
        <span>{m.book_reader_display_settings({}, options)}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/appearance:rotate-180" />
      </NativeDisclosureSummary>
      <div
        data-reader-panel={groupName ? '' : undefined}
        className="end-0 grid min-w-0 max-w-lg gap-4 border-t px-2 py-4 sm:grid-cols-2"
      >
        <div className="min-w-0 space-y-2 sm:col-span-2">
          <div role="group" aria-label={m.book_reader_layout_tab({}, options)} className="flex flex-wrap gap-1">
            {[false, true].map((isSecond) => (
              <Button
                key={String(isSecond)}
                type="button"
                size="sm"
                variant={second === isSecond ? 'default' : 'outline'}
                className={`${control} h-auto max-w-full whitespace-normal`}
                aria-pressed={second === isSecond}
                onClick={() => selectLayout(isSecond)}
              >
                {isSecond ? m.book_reader_layout_second({}, options) : m.book_reader_layout_main({}, options)}
              </Button>
            ))}
          </div>
          {second && (
            <p role="status" className="text-sm text-muted-foreground">
              {storageAvailable
                ? m.book_reader_layout_scope({}, options)
                : m.book_reader_display_unavailable({}, options)}
            </p>
          )}
          {tabError && storageAvailable && (
            <p role="status" className="text-sm">
              {m.book_reader_layout_unavailable({}, options)}
            </p>
          )}
          {sync && <div hidden={second}>{sync}</div>}
        </div>
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium">{m.book_reader_display_size({}, options)}</legend>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className={sizeControl}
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
              className={sizeControl}
              disabled={index >= bookTextSizes.length - 1}
              aria-label={m.book_reader_display_larger({}, options)}
              onClick={() => change({ size: bookTextSizes[index + 1]! })}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </fieldset>
        {group('width', m.book_reader_display_width({}, options), [
          ['narrow', m.book_reader_display_narrow({}, options)],
          ['standard', m.book_reader_display_standard({}, options)],
          ['wide', m.book_reader_display_wide({}, options)],
        ])}
        {group('face', m.book_reader_display_face({}, options), [
          ['sans', m.book_reader_display_sans({}, options)],
          ['serif', m.book_reader_display_serif({}, options)],
        ])}
        <div className="flex items-end">
          <Button
            type="button"
            size="sm"
            variant={display.indent ? 'secondary' : 'outline'}
            className={control}
            aria-pressed={display.indent}
            onClick={() => change({ indent: !display.indent })}
          >
            {m.book_reader_display_indent({}, options)}
          </Button>
        </div>
        {group('spacing', m.book_reader_display_spacing({}, options), [
          ['auto', m.book_reader_display_auto({}, options)],
          ['none', m.book_reader_display_none({}, options)],
        ])}
        {group('lineSpacing', m.book_reader_display_line_spacing({}, options), [
          ['standard', m.book_reader_display_standard({}, options)],
          ['relaxed', m.book_reader_display_relaxed({}, options)],
        ])}
        {group('paragraphSpacing', m.book_reader_display_paragraph_spacing({}, options), [
          ['standard', m.book_reader_display_standard({}, options)],
          ['relaxed', m.book_reader_display_relaxed({}, options)],
        ])}
        {group('punctuation', m.book_reader_display_punctuation({}, options), [
          ['standard', m.book_reader_display_standard({}, options)],
          ['strict', m.book_reader_display_strict({}, options)],
        ])}
        <div className="space-y-2 sm:col-span-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={control}
            onClick={() => change(defaultBookDisplay)}
          >
            {m.book_reader_display_reset({}, options)}
          </Button>
          {!second && (!storageAvailable || !shared) && (
            <p role={storageAvailable ? undefined : 'status'} className="text-sm text-muted-foreground">
              {storageAvailable
                ? m.book_reader_display_local({}, options)
                : m.book_reader_display_unavailable({}, options)}
            </p>
          )}
        </div>
      </div>
    </details>
  );
}
