import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../../paraglide/messages.js';
import { addCollectionMember } from './collection-edit';
import { previewCollectionEditionLinks } from './collection-edition-link-preview';
import { editionLinkLines, editionLinkTextLimit, type EditionLinkPreview } from './collection-edition-links';

type AddRun = {
  rows: { index: number; subjectId: string }[];
  next: number;
  revision: number;
  command?:
    | {
        sender: typeof addCollectionMember;
        headers: { 'X-CSRF-Token': string };
        data: { collectionId: string; subjectId: string; note: null; revision: number; idempotencyKey: string };
      }
    | undefined;
  failed?: string;
};

export function CollectionEditionLinkPaste({
  collectionId,
  canStart,
  currentCsrf,
  retained,
  onAdded,
  onBack,
}: {
  collectionId: string;
  canStart: boolean;
  currentCsrf: () => string | null;
  retained: () => boolean;
  onAdded: () => Promise<void>;
  onBack: () => void;
}) {
  const inputId = useId();
  const [text, setText] = useState('');
  const [review, setReview] = useState<EditionLinkPreview | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  const run = useRef<AddRun | null>(null);
  const ready = Boolean(currentCsrf());
  const active = run.current;
  const finished = active !== null && (active.failed !== undefined || active.next === active.rows.length);

  async function preview() {
    const csrf = currentCsrf();
    if (!canStart || !csrf || busy.current || (active && !finished)) return;
    if (!editionLinkLines(text)) {
      setError(m.library_collection_paste_limit());
      return;
    }
    busy.current = true;
    setPending(true);
    setError('');
    setReview(null);
    setSelected(new Set());
    run.current = null;
    try {
      const result = await previewCollectionEditionLinks({
        data: { collectionId, text },
        headers: { 'X-CSRF-Token': csrf },
      });
      if (!currentCsrf()) return;
      if (result?.destination.id === collectionId) setReview(result);
      else setError(m.error_message());
    } catch {
      if (currentCsrf()) setError(m.error_message());
    } finally {
      busy.current = false;
      if (retained()) setPending(false);
    }
  }

  async function add() {
    if (!currentCsrf() || !review || busy.current || finished || (!active && !canStart)) return;
    const attempt = (run.current ??= {
      rows: review.rows.flatMap((row, index) =>
        row.status === 'canonical' && selected.has(index) ? [{ index, subjectId: row.id }] : [],
      ),
      next: 0,
      revision: review.destination.revision,
    });
    if (attempt.rows.length === 0) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      while (attempt.next < attempt.rows.length) {
        const token = currentCsrf();
        if (!token) return;
        const replaying = attempt.command !== undefined;
        const command = (attempt.command ??= {
          sender: addCollectionMember,
          headers: { 'X-CSRF-Token': token },
          data: {
            collectionId,
            subjectId: attempt.rows[attempt.next]!.subjectId,
            note: null,
            revision: attempt.revision,
            idempotencyKey: crypto.randomUUID(),
          },
        });
        const result = await command.sender({ data: command.data, headers: command.headers });
        if (!retained()) return;
        if (result.ok && result.revision !== undefined) {
          attempt.revision = result.revision;
          attempt.next++;
          attempt.command = undefined;
          continue;
        }
        // An admission refusal may precede the original receipt lookup on replay.
        if (
          !result.ok &&
          result.reason !== 'unavailable' &&
          (!replaying || result.reason === 'conflict' || result.reason === 'full')
        ) {
          attempt.command = undefined;
          attempt.failed =
            result.reason === 'full'
              ? m.library_collection_full()
              : result.reason === 'conflict'
                ? m.library_collection_conflict()
                : m.error_message();
        }
        break;
      }
      if (currentCsrf() && attempt.next > 0 && (attempt.next === attempt.rows.length || attempt.failed !== undefined))
        await onAdded();
    } catch {
      if (currentCsrf()) setError(m.error_message());
    } finally {
      busy.current = false;
      if (retained()) setPending(false);
    }
  }

  const peers = identityPeers(
    review?.rows.flatMap((row) => (row.status === 'canonical' ? [{ id: row.id, title: row.title }] : [])) ?? [],
    (row) => row.id,
    (row) => [row.title],
  );
  return (
    <section
      hidden={!ready}
      className="min-w-0 space-y-3 border-t border-border pt-4 [overflow-wrap:anywhere]"
      aria-labelledby={`${inputId}-heading`}
    >
      <h2 id={`${inputId}-heading`} className="font-semibold">
        {m.library_collection_paste_links()}
      </h2>
      <label className="block space-y-2" htmlFor={inputId}>
        <span>{m.library_collection_paste_help()}</span>
        <Textarea
          id={inputId}
          value={text}
          maxLength={editionLinkTextLimit}
          disabled={!canStart || pending || (active !== null && !finished)}
          onChange={(event) => {
            if (!currentCsrf() || busy.current || (run.current && !finished)) return;
            setText(event.target.value);
            setReview(null);
            setSelected(new Set());
            run.current = null;
            setError('');
          }}
        />
      </label>
      <Button
        className="ui-control"
        type="button"
        onClick={() => void preview()}
        disabled={!canStart || pending || (!!active && !finished)}
      >
        {m.library_collection_paste_preview()}
      </Button>
      {review && (
        <fieldset className="min-w-0 space-y-3">
          <legend className="font-semibold">{review.destination.title}</legend>
          <ol className="list-decimal space-y-2 ps-6">
            {review.rows.map((row, index) => (
              <li key={index} className="min-w-0">
                {row.status === 'canonical' ? (
                  <label className="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      checked={selected.has(index)}
                      disabled={!ready || !!active || pending}
                      onChange={(event) => {
                        if (!currentCsrf() || busy.current || run.current) return;
                        const next = new Set(selected);
                        if (event.target.checked) next.add(index);
                        else next.delete(index);
                        setSelected(next);
                      }}
                    />
                    <span>
                      {row.title}{' '}
                      {peers.has(row.id) && (
                        <bdi className="font-mono text-xs text-muted-foreground">
                          {shortenIdentifier(row.id, peers.get(row.id))}
                        </bdi>
                      )}
                    </span>
                  </label>
                ) : (
                  <p>
                    {row.status === 'redirect'
                      ? m.library_collection_paste_redirect()
                      : row.status === 'invalid'
                        ? m.library_collection_paste_invalid()
                        : m.error_message()}
                  </p>
                )}
                {row.status !== 'canonical' && <p className="text-sm text-muted-foreground">{row.input}</p>}
                {row.status === 'redirect' ? (
                  <a className="text-sm underline" href={row.href}>
                    {row.href}
                  </a>
                ) : null}
                {active?.rows.slice(0, active.next).some((row) => row.index === index) ? (
                  <p className="text-sm">{m.library_collection_paste_added()}</p>
                ) : null}
              </li>
            ))}
          </ol>
          {!finished ? (
            <Button
              className="ui-control"
              type="button"
              disabled={pending || (!active && (!canStart || selected.size === 0))}
              onClick={() => void add()}
            >
              {active?.command ? m.library_collection_add_retry_action() : m.library_collection_paste_confirm()}
            </Button>
          ) : null}
        </fieldset>
      )}
      {active?.command && !pending ? <p role="status">{m.library_collection_add_retry_action()}</p> : null}
      {active?.failed || error ? <p role="alert">{active?.failed ?? error}</p> : null}
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        disabled={pending || !!active?.command}
        onClick={onBack}
      >
        {m.library_collection_cancel()}
      </Button>
    </section>
  );
}
