import { useCallback, useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReaderPassagePosition } from './checkpoint-position';

type Target = ReturnType<ReaderPassagePosition['bookmark']>;
type Passage = { target: Target; text: string | null };

/** Keep the chosen block with the name. Only the open disclosure holds excerpts from the live chapter. */
export function usePassageDraft(position: ReaderPassagePosition) {
  const [name, setName] = useState('');
  const [selected, select] = useState<Target>(null);
  const [passages, setPassages] = useState<Passage[]>([]);
  const reset = useCallback(() => {
    setName('');
    select(null);
    setPassages([]);
  }, []);

  function toggle(open: boolean) {
    if (!open) return setPassages([]);
    const opening = position.bookmark();
    if (!name) select(opening);
    const targets = name && selected?.blockId !== opening?.blockId ? [selected, opening] : [opening];
    setPassages(targets.map((target) => ({ target, text: target && position.passageText(target) })));
  }

  const target = passages.find((item) => item.target?.blockId === selected?.blockId && item.text !== null)?.target;
  return { name, setName, reset, toggle, passages, selected, select, target };
}

export function BookmarkPassage({
  draft,
  locale,
  busy,
}: {
  draft: ReturnType<typeof usePassageDraft>;
  locale: Locale;
  busy: boolean;
}) {
  const group = useId();
  const options = { locale };
  const choose = draft.passages.length > 1;
  const Row = choose ? 'label' : 'div';
  if (!draft.passages.length) return null;
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-1">
      {choose && <legend className="sr-only">{m.book_reader_bookmarks_save({}, options)}</legend>}
      {draft.passages.map(({ target, text }, index) => (
        <Row
          key={index}
          className="flex min-w-0 items-start gap-2 has-[input]:cursor-pointer has-[input]:py-1 has-checked:text-primary"
        >
          {choose && (
            <input
              type="radio"
              className="mt-1 shrink-0 accent-primary"
              name={group}
              checked={target?.blockId === draft.selected?.blockId}
              disabled={text === null}
              onChange={() => draft.select(target)}
            />
          )}
          <span className="grid min-w-0 gap-0.5 text-sm">
            <span className="font-medium">
              {choose && index === 0
                ? m.book_reader_bookmark_original({}, options)
                : choose
                  ? m.book_reader_bookmark_reopened({}, options)
                  : m.book_reader_bookmark_opening({}, options)}
            </span>
            <bdi data-slot="bookmark-passage" className="font-serif leading-snug wrap-anywhere text-foreground">
              {text === null
                ? m.book_reader_bookmarks_position_unavailable({}, options)
                : text || m.book_reader_bookmark_no_preview({}, options)}
            </bdi>
          </span>
        </Row>
      ))}
    </fieldset>
  );
}
