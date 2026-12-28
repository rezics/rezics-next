import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { useRef, useState } from 'react';
import { bookPreferredLanguages, type BookLanguagePreference } from '../books/reader/languages';
import { languageName } from '../subject/language';
import { m } from '../paraglide/messages.js';
import type { LanguagePage } from './contract';
import type { GamebookSession, Reading } from './session';

export type SelectLanguage = (preference: BookLanguagePreference) => void;

export function ReadingLanguage({
  groupName,
  session,
  reading,
  disabled,
  select,
}: {
  groupName: string;
  session: GamebookSession;
  reading: Reading;
  disabled: boolean;
  select?: SelectLanguage | undefined;
}) {
  const [page, setPage] = useState<LanguagePage>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const { locale } = session.scope;
  const { chapter, preference } = reading;
  const options = { locale };
  const name = (id: string) => languageName(id, locale) ?? id;
  async function more() {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await session.source.languages(chapter.occurrenceId, page?.nextCursor ?? undefined);
      setPage({ items: [...new Set([...(page?.items ?? []), ...next.items])], nextCursor: next.nextCursor });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  function languageButton(language: string | null) {
    const current = language === (preference?.language ?? null);
    return (
      <Button
        key={language ?? 'automatic'}
        className="ui-control"
        variant="outline"
        type="button"
        aria-pressed={current}
        disabled={disabled || loading}
        onClick={() => {
          if (disclosure.current) {
            disclosure.current.open = false;
            // Automatic and an explicit language can resolve to exactly the same text.
            disclosure.current.querySelector<HTMLElement>(':scope > summary')?.focus();
          }
          if (current) return;
          const next = {
            language,
            preferredLanguages: preference?.preferredLanguages ?? bookPreferredLanguages(navigator.languages),
          };
          if (select) select(next);
          else void session.open(next);
        }}
      >
        {language ? name(language) : m.book_reader_language_automatic({}, options)}
        {current && <Check aria-hidden />}
      </Button>
    );
  }
  return (
    <details
      className="group/languages min-w-0"
      name={groupName}
      ref={disclosure}
      onToggle={(e) => {
        if (e.currentTarget.open && !page && !loading) void more();
      }}
    >
      <NativeDisclosureSummary
        className="ui-control flex w-fit items-center gap-2 rounded-md px-2 text-sm font-medium hover:bg-muted"
        title={m.book_reader_language_heading({}, options)}
      >
        <Languages aria-hidden className="size-4 shrink-0" />
        <span>{chapter.language ? name(chapter.language) : m.book_reader_language_heading({}, options)}</span>
        <ChevronDown aria-hidden className="size-3.5 group-open/languages:rotate-180" />
      </NativeDisclosureSummary>
      <div data-reader-panel="" className="start-0 flex max-w-md flex-wrap items-center gap-2 p-3" aria-busy={loading}>
        {languageButton(null)}
        {page?.items.map(languageButton)}
        {loading ? (
          <p role="status">{m.book_reader_language_loading({}, options)}</p>
        ) : failed ? (
          <>
            <p role="alert">{m.book_reader_language_unavailable({}, options)}</p>
            <Button type="button" variant="link" onClick={() => void more()}>
              {m.book_reader_language_retry({}, options)}
            </Button>
          </>
        ) : (
          page?.nextCursor && (
            <Button type="button" variant="ghost" className="ui-control" onClick={() => void more()}>
              {m.book_reader_language_more({}, options)}
            </Button>
          )
        )}
      </div>
    </details>
  );
}
