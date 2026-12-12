import { useEffect, useId, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  outlineInputLimit,
  reviewOutlineImport,
  selectedOutlineRows,
  type OutlineReviewRow,
} from './book-outline-import';

type Review = { rows: OutlineReviewRow[]; body: DocumentSnapshot };
type ApplyResult = 'applied' | 'stale' | 'invalid';

export function BookOutlineImport({
  body,
  disabled,
  apply,
}: {
  body: DocumentSnapshot;
  disabled: boolean;
  apply: (reviewed: DocumentSnapshot, rows: readonly OutlineReviewRow[]) => ApplyResult;
}) {
  const id = useId();
  const locale = getLocale();
  const options = { locale };
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<'too-large' | ApplyResult | null>(null);
  const current = review?.body === body;
  const selected = selectedOutlineRows(review?.rows ?? [], excluded);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    setText('');
    setReview(null);
    setExcluded(new Set());
    trigger.current?.focus();
  }

  function preview() {
    const rows = reviewOutlineImport(text, body);
    setReview(rows ? { rows, body } : null);
    setExcluded(new Set());
    setNotice(rows ? null : 'too-large');
  }

  function approve() {
    if (!review || !current || !selected.size || disabled) return;
    const result = apply(review.body, review.rows.filter((row) => selected.has(row.line)));
    setNotice(result);
    if (result === 'applied') close();
    else if (result === 'stale') setReview(null);
  }

  const message =
    notice === 'applied'
      ? m.studio_workspace_outline_import_applied({}, options)
      : notice === 'too-large'
        ? m.studio_workspace_outline_import_limit({}, options)
        : notice === 'invalid'
          ? m.studio_workspace_outline_import_invalid({}, options)
          : notice === 'stale' || (review && !current)
            ? m.studio_workspace_outline_import_changed({}, options)
            : null;

  return (
    <div className="studio-stack">
      <div>
        <Button
          className="ui-control"
          ref={trigger}
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => {
            setNotice(null);
            if (open) close();
            else setOpen(true);
          }}
        >
          {m.studio_workspace_outline_import({}, options)}
        </Button>
      </div>
      <section id={`${id}-panel`} hidden={!open} className="studio-stack">
        {open ? (
          <>
            <label htmlFor={`${id}-text`}>{m.studio_workspace_outline_import_text({}, options)}</label>
            <Textarea
              ref={input}
              id={`${id}-text`}
              aria-describedby={`${id}-help`}
              value={text}
              rows={5}
              maxLength={outlineInputLimit + 1}
              onChange={(event) => {
                setText(event.target.value);
                setReview(null);
                setNotice(null);
              }}
            />
            <p id={`${id}-help`} className="studio-help">
              {m.studio_workspace_outline_import_help({}, options)}
            </p>
            {review && current ? (
              <fieldset className="studio-stack min-w-0">
                <legend>{m.studio_workspace_outline_import_review({}, options)}</legend>
                <ol className="studio-stack">
                  {review.rows.map((row) => {
                    const parentIncluded =
                      row.kind === 'addition' && (row.parentLine === null || selected.has(row.parentLine));
                    const status =
                      row.kind === 'duplicate'
                        ? m.studio_workspace_outline_import_duplicate({}, options)
                        : row.kind === 'unmatched'
                          ? m.studio_workspace_outline_import_depth({}, options)
                          : !parentIncluded
                            ? m.studio_workspace_outline_import_parent({}, options)
                            : null;
                    const content = (
                      <span>
                        {m.studio_workspace_outline_import_row({ line: row.line, level: row.level }, options)}{' '}
                        <bdi>{row.title}</bdi>
                        {status ? <span className="block text-sm text-muted-foreground">{status}</span> : null}
                      </span>
                    );
                    return (
                      <li
                        key={row.line}
                        className="min-w-0 wrap-anywhere"
                        style={{ marginInlineStart: `${Math.max(0, Math.min(4, row.level - 1)) * 0.5}rem` }}
                      >
                        {row.kind === 'addition' ? (
                          <label className="flex min-w-0 items-baseline gap-2">
                            <input
                              type="checkbox"
                              checked={selected.has(row.line)}
                              disabled={!parentIncluded}
                              onChange={(event) => {
                                const next = new Set(excluded);
                                if (event.target.checked) next.delete(row.line);
                                else next.add(row.line);
                                setExcluded(next);
                              }}
                            />
                            {content}
                          </label>
                        ) : (
                          content
                        )}
                      </li>
                    );
                  })}
                </ol>
              </fieldset>
            ) : null}
            <div className="studio-action-row">
              <Button className="ui-control" type="button" variant="outline" disabled={disabled || !text.trim()} onClick={preview}>
                {m.studio_workspace_outline_import_preview({}, options)}
              </Button>
              {review && current ? (
                <Button className="ui-control" type="button" disabled={disabled || !selected.size} onClick={approve}>
                  {m.studio_workspace_outline_import_apply({ count: selected.size }, options)}
                </Button>
              ) : null}
              <Button
                className="ui-control"
                type="button"
                variant="ghost"
                onClick={() => {
                  close();
                  setNotice(null);
                }}
              >
                {m.action_cancel({}, options)}
              </Button>
            </div>
          </>
        ) : null}
      </section>
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
