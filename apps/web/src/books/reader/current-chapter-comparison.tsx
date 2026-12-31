import { languageName } from '../../subject/language';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { CurrentSuccessor } from './native-current-chapter';
import { sameBookBody, type BookChapterAddress, type BookChapterPage } from './source';

/** Compare the two selected versions locally. Neither chapter order nor an exact revision proves unread progress. */
export function CurrentChapterComparison({
  page,
  current,
  parent,
  next,
  locale,
  busy,
  onContinue,
}: {
  page: BookChapterPage;
  current: BookChapterAddress;
  parent?: string | null;
  next: CurrentSuccessor;
  locale: Locale;
  busy: boolean;
  onContinue: (keyboard: boolean) => void;
}) {
  const options = { locale };
  const before = page.address.selection;
  const after = current.selection;
  const unknown = m.book_reader_language_unknown({}, options);
  const name = (code?: string) => (code ? (languageName(code, locale) ?? code) : unknown);
  const language =
    before.bodyLanguage !== after.bodyLanguage
      ? m.gaprelease_other_language({ before: name(before.bodyLanguage), after: name(after.bodyLanguage) }, options)
      : after.bodyLanguage
        ? m.gaprelease_same_language({ language: name(after.bodyLanguage) }, options)
        : unknown;
  return (
    <div className="grid min-w-0 gap-2 border-s-2 ps-3 wrap-anywhere">
      <p>
        {sameBookBody(before.body, after.body)
          ? m.gaprelease_same_revision({}, options)
          : m.gaprelease_other_revision({}, options)}{' '}
        {language}
      </p>
      {parent !== undefined &&
        page.releaseParentOccurrenceId !== undefined &&
        page.releaseParentOccurrenceId !== parent && <p>{m.ai_handoff_reader_change_moved({}, options)}</p>}
      {next.state === 'end' && <p>{m.gaprelease_end({}, options)}</p>}
      {next.state === 'unavailable' && <p>{m.gaprelease_next_unavailable({}, options)}</p>}
      {next.state === 'available' && (
        <>
          {page.next.state === 'end' && <p>{m.gaprelease_after_end({}, options)}</p>}
          {page.next.state === 'available' &&
            page.next.address.selection.occurrenceId !== next.address.selection.occurrenceId && (
              <p>{m.gaprelease_next_changed({}, options)}</p>
            )}
          <Button
            type="button"
            variant="outline"
            className="ui-control w-fit flex-wrap justify-start gap-x-2 gap-y-0 px-3 py-2 text-start"
            disabled={busy}
            focusableWhenDisabled
            aria-busy={busy}
            onClick={(event) => onContinue(event.detail === 0)}
          >
            <span>{m.gaprelease_continue({}, options)}</span>
            <bdi className="min-w-0 font-normal" lang={next.address.selection.bodyLanguage ?? ''}>
              {next.title}
            </bdi>
          </Button>
        </>
      )}
    </div>
  );
}
