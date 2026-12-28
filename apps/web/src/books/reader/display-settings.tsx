import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Minus, Plus, Type } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import './display-settings.css';

import {
  bookDisplayStorageKey,
  bookTextSizes,
  defaultBookDisplay,
  parseBookDisplay,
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
  const [display, setDisplay] = useState<BookDisplay>(() => ({ ...defaultBookDisplay }));
  const [storageAvailable, setStorageAvailable] = useState(true);
  const current = useRef(display);
  useEffect(() => {
    function load(event?: StorageEvent) {
      if (event?.key && event.key !== bookDisplayStorageKey) return;
      try {
        const loaded = parseBookDisplay(window.localStorage.getItem(bookDisplayStorageKey));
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
  }, []);
  const change = (patch: Partial<BookDisplay>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setDisplay(next);
    try {
      window.localStorage.setItem(bookDisplayStorageKey, JSON.stringify({ version: 1, ...next }));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  };
  const account = useContext(ReaderDisplayContext);
  const device = { display, change, storageAvailable };
  return {
    ...(account?.layout ?? device),
    // A browser choice is a display fallback, never a new account preference.
    display: account?.layout ? { ...device.display, ...account.layout.display } : device.display,
    shared: !!account?.layout,
    sync: account?.controls(device),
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
  locale,
}: DisplayOwner & { locale: string }) {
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
    <details data-slot="book-display-settings" className="group/appearance min-w-0 open:basis-full open:pb-3">
      <NativeDisclosureSummary
        title={m.book_reader_display_settings({}, options)}
        className="ui-control-sm flex min-w-8 w-fit items-center justify-center gap-2 px-2 text-sm font-medium no-underline hover:bg-muted"
      >
        <Type aria-hidden="true" className="size-4 shrink-0" />
        <span>{m.book_reader_display_settings({}, options)}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/appearance:rotate-180" />
      </NativeDisclosureSummary>
      <div className="grid min-w-0 gap-4 border-t px-2 pt-4 sm:grid-cols-2">
        {sync}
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
          {(!storageAvailable || !shared) && (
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
