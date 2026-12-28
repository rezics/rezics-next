import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { isVisibleChapterBlock } from './chapter-find-text';
import { revealChapterHit } from './chapter-find-position';
import { visiblePassages } from './visible-passages';

/** The report numbers the admitted edition, independently of disclosure changes in the live page. */
export function ChapterPassage({
  snapshot,
  article,
  current,
  locale,
  visited,
}: {
  snapshot: DocumentSnapshot;
  article: RefObject<HTMLElement | null>;
  current: () => boolean;
  locale: string;
  visited: () => void;
}) {
  const options = { locale: locale as never };
  const [number, setNumber] = useState('');
  const [failed, setFailed] = useState(false);
  const [hit, setHit] = useState<{ block: HTMLElement }>();
  const input = useRef<HTMLInputElement>(null);
  const ids = useMemo(() => Array.from(visiblePassages(snapshot.doc), (item) => item.id), [snapshot]);
  const cleaned = number.normalize('NFKC').trim();
  const id = /^\d+$/.test(cleaned) ? ids[Number(cleaned) - 1] : undefined;

  useLayoutEffect(() => {
    if (!hit || !input.current || !current() || !article.current?.contains(hit.block)) return;
    const { block } = hit;
    const range = block.ownerDocument.createRange();
    range.selectNodeContents(block);
    block.setAttribute('data-chapter-find-current', 'block');
    revealChapterHit(block, range, input.current);
    return () => block.removeAttribute('data-chapter-find-current');
  }, [hit, article, current]);

  if (!ids.length) return null;
  function jump() {
    if (!current() || !id) return;
    const body = article.current?.querySelector<HTMLElement>('[data-slot="document-body"]');
    const matches = body?.querySelectorAll<HTMLElement>('[data-block-id="' + CSS.escape(id) + '"]');
    const block = matches?.length === 1 && matches[0];
    if (!body || !block || !isVisibleChapterBlock(body, block)) {
      setHit(undefined);
      setFailed(true);
      return;
    }
    setFailed(false);
    setHit({ block });
    visited();
  }

  return (
    <div className="space-y-1 px-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-wrap items-center gap-2">
          {m.library_pair_position({}, options)}
          <Input
            ref={input}
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            className="w-20 text-center tabular-nums sm:h-8"
            placeholder="1"
            aria-invalid={failed || (!!number && !id)}
            value={number}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              jump();
            }}
            onChange={(event) => {
              setNumber(event.target.value);
              setHit(undefined);
              setFailed(false);
            }}
          />
          <span className="text-muted-foreground tabular-nums">/ {ids.length}</span>
        </label>
        <Button type="button" size="sm" className="ui-control-sm" variant="outline" disabled={!id} onClick={jump}>
          {m.study_window_jump({}, options)}
        </Button>
      </div>
      {hit && (
        <span className="sr-only" role="status">
          {m.library_pair_position({}, options)} {cleaned} / {ids.length}
        </span>
      )}
      {failed && <p role="status">{m.book_reader_bookmarks_position_unavailable({}, options)}</p>}
    </div>
  );
}
