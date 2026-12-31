import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { HandoffExchange } from '../../ai/handoff';
import { m } from '../../paraglide/messages.js';
import { StatusAudience, type SelectionReviewItem } from '../selection-review-view';
import { selectionIdentity, type SelectionIdentityItem } from '../selection-identity';
import {
  matchStatusFile,
  readStatusInput,
  statusContext,
  statusTarget,
  type StatusSelection,
  type StatusSource,
  type StatusSuggestion,
} from './status-proposal';

/** Both handoff paths only populate a local draft. A separate click requests a native preview. */
export function ShelfStatusAssistant({
  source,
  items,
  peers,
  back,
  preview,
  initial,
}: {
  source: StatusSource;
  items: readonly SelectionReviewItem[];
  peers: readonly SelectionIdentityItem[];
  back?: () => void;
  initial?: StatusSuggestion;
  preview: (selection: StatusSelection) => void;
}) {
  const [draft, setDraft] = useState<StatusSuggestion | undefined>(initial);
  const [included, include] = useState<number[]>(initial?.numbers ?? []);
  const [failed, fail] = useState(false);
  const list = useId();
  const file = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const heading = useRef<HTMLParagraphElement>(null);
  const reviewing = !!draft;
  useLayoutEffect(() => {
    heading.current?.focus();
    return () => {
      generation.current++;
    };
  }, [reviewing]);

  function review(suggestion: StatusSuggestion) {
    if (!source.current()) return;
    generation.current++;
    fail(false);
    include(suggestion.numbers);
    setDraft(suggestion);
  }

  async function open(input: File) {
    const current = ++generation.current;
    fail(false);
    let proposal: StatusSuggestion | null = null;
    try {
      proposal = matchStatusFile(source, await readStatusInput(input));
    } catch {
      // A malformed or unreadable file cannot change the selection or start a request.
    }
    if (current !== generation.current || !source.current()) return;
    if (proposal) review(proposal);
    else fail(true);
  }

  const identity = selectionIdentity([...items, ...peers]);
  const selected = items.filter((_, index) => included.includes(index + 1));
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <p ref={heading} tabIndex={-1} className="font-medium outline-none">
        {draft
          ? m.ai_handoff_status_scope({ count: selected.length, total: items.length })
          : m.ai_handoff_status_help()}
      </p>
      {draft ? (
        <>
          <ul className="divide-y border-y">
            {items.map((item, index) => {
              const number = index + 1;
              if (!draft.numbers.includes(number)) return null;
              return (
                <li key={number} className="flex items-start gap-3 py-2">
                  <Checkbox
                    className="ui-touch-target mt-1 shrink-0"
                    aria-label={m.ai_handoff_status_keep({ number })}
                    aria-describedby={`${list}-${number}`}
                    checked={included.includes(number)}
                    onCheckedChange={(yes) =>
                      include((before) => (yes ? [...before, number] : before.filter((n) => n !== number)))
                    }
                  />
                  <span
                    aria-hidden
                    className="mt-0.5 w-[2ch] shrink-0 text-end text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                  >
                    {number}
                  </span>
                  <div className="min-w-0 grow" id={`${list}-${number}`}>
                    {identity(item)}
                    <bdi className="block text-muted-foreground">{item.stateLabel}</bdi>
                  </div>
                </li>
              );
            })}
          </ul>
          <ChoiceField
            label={m.ai_handoff_status_choose()}
            value={draft.state}
            onValueChange={(state) => setDraft({ ...draft, state })}
            items={source.choices.map(({ id, label }) => ({ value: id, label: label.text, lang: label.lang }))}
          />
          {selected.length > 0 ? (
            <div role="status" className="space-y-1">
              <StatusAudience items={selected} state={draft.state} />
            </div>
          ) : null}
          <Button
            className="ui-control h-auto whitespace-normal"
            disabled={!selected.length}
            onClick={() => {
              if (!source.current()) return;
              const targets = source.entries.filter((_, i) => included.includes(i + 1)).map(statusTarget);
              preview({ state: draft.state, targets });
            }}
          >
            {m.ai_handoff_status_preview()}
          </Button>
        </>
      ) : (
        <>
          <input
            hidden
            type="file"
            accept="application/json,.json"
            ref={file}
            onChange={(event) => {
              const input = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (input) void open(input);
            }}
          />
          <Button
            variant="outline"
            className="ui-control h-auto whitespace-normal"
            onClick={() => file.current?.click()}
          >
            {m.ai_handoff_status_file()}
          </Button>
          {failed && <p role="alert">{m.ai_handoff_status_file_error()}</p>}
          <p className="border-t pt-3 text-muted-foreground">{m.ai_handoff_status_shared({ count: items.length })}</p>
          <HandoffExchange
            context={statusContext(source, m.subject_value_unlabelled())}
            current={source.current}
            onReview={(proposal) => {
              if (proposal.kind === 'shelfStatus') review(proposal);
            }}
          />
        </>
      )}
      {back && (
        <Button variant="ghost" className="ui-control h-auto justify-self-start whitespace-normal" onClick={back}>
          {m.ai_handoff_status_back()}
        </Button>
      )}
    </div>
  );
}
