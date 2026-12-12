import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Minus, Plus, Type } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import './display-settings.css';

export const bookDisplayStorageKey = 'rezics.book-reader.display.v1';
export const bookTextSizes = [12, 14, 15, 16, 17, 18, 19, 20, 22, 24, 25, 26, 28, 30, 32] as const;
export type BookDisplay = {
  size: number;
  width: 'narrow' | 'standard' | 'wide';
  face: 'sans' | 'serif';
  indent: boolean;
  spacing: 'auto' | 'none';
  lineSpacing: 'standard' | 'relaxed';
  paragraphSpacing: 'standard' | 'relaxed';
  punctuation: 'standard' | 'strict';
  navigation: 'pinned' | 'flow';
};
export const defaultBookDisplay: Readonly<BookDisplay> = {
  size: 17,
  width: 'standard',
  face: 'sans',
  indent: false,
  spacing: 'auto',
  lineSpacing: 'standard',
  paragraphSpacing: 'standard',
  punctuation: 'standard',
  navigation: 'pinned',
};

/** Display choices only: no document, chapter coordinates, identity or private reading state. */
export function parseBookDisplay(value: string | null): BookDisplay {
  if (!value || value.length > 256) return { ...defaultBookDisplay };
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ...defaultBookDisplay };
    const row = data as Record<string, unknown>;
    if (row.version !== 1) return { ...defaultBookDisplay };
    return {
      size: bookTextSizes.some((size) => row.size === size) ? (row.size as number) : defaultBookDisplay.size,
      width: row.width === 'narrow' || row.width === 'wide' ? row.width : 'standard',
      face: row.face === 'serif' ? 'serif' : 'sans',
      indent: row.indent === true,
      spacing: row.spacing === 'none' ? 'none' : 'auto',
      lineSpacing: row.lineSpacing === 'relaxed' ? 'relaxed' : 'standard',
      paragraphSpacing: row.paragraphSpacing === 'relaxed' ? 'relaxed' : 'standard',
      punctuation: row.punctuation === 'strict' ? 'strict' : 'standard',
      navigation: row.navigation === 'flow' ? 'flow' : 'pinned',
    };
  } catch {
    return { ...defaultBookDisplay };
  }
}

export function useBookDisplay() {
  const [display, setDisplay] = useState<BookDisplay>(() => ({ ...defaultBookDisplay }));
  const [storageAvailable, setStorageAvailable] = useState(true);
  const current = useRef(display);
  useEffect(() => {
    try {
      const loaded = parseBookDisplay(window.localStorage.getItem(bookDisplayStorageKey));
      current.current = loaded;
      setDisplay(loaded);
    } catch {
      setStorageAvailable(false);
    }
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
  return { display, change, storageAvailable };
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
const control = 'h-auto min-h-11 min-w-0 max-w-full whitespace-normal text-start wrap-anywhere sm:min-h-8';
const sizeControl = 'min-h-11 min-w-11 sm:min-h-8 sm:min-w-8';

export function BookDisplaySettings({ display, change, storageAvailable, locale }: DisplayOwner & { locale: string }) {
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
        className="flex min-h-11 min-w-11 w-fit max-w-full items-center justify-center gap-2 px-2 text-sm font-medium wrap-anywhere no-underline hover:bg-muted sm:min-h-8 sm:min-w-8"
      >
        <Type aria-hidden="true" className="size-4 shrink-0" />
        <span className="book-tool-label">{m.book_reader_display_settings({}, options)}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/appearance:rotate-180" />
      </NativeDisclosureSummary>
      <div className="grid min-w-0 gap-4 border-t px-2 pt-4 sm:grid-cols-2">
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
            onClick={() => change({ ...defaultBookDisplay, navigation: display.navigation })}
          >
            {m.book_reader_display_reset({}, options)}
          </Button>
          <p role={storageAvailable ? undefined : 'status'} className="text-sm text-muted-foreground">
            {storageAvailable
              ? m.book_reader_display_local({}, options)
              : m.book_reader_display_unavailable({}, options)}
          </p>
        </div>
      </div>
    </details>
  );
}
