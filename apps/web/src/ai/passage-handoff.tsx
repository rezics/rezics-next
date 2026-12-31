import type { DocumentSnapshot } from '@rezics/document';
import { EditorExtensionAction, type PassageEdit, type PassageEditReader } from '@rezics/editor';
import { matchesHandoff, type AgentHandoffContext, type AgentHandoffProposal } from '@rezics/operations/agent-handoff';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { MessageSquareText } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { HandoffExchange } from './handoff';

type Context = Extract<AgentHandoffContext, { kind: 'studio' | 'notes' }>;
type Edits = Extract<AgentHandoffProposal, { kind: Context['kind'] }>['edits'];
type Selection = {
  source: PassageEdit;
  context: Context;
  current: () => boolean;
};
export type PassageOrigin = {
  baseVersion: string | null;
  draft: boolean;
  current: () => boolean;
  autosave?: boolean;
};

const action = 'ui-touch-target h-auto min-h-10 whitespace-normal py-2';

function substitute(parts: readonly string[], changes: Edits) {
  const next = [...parts];
  for (const { part, text } of changes) next[part - 1] = text;
  return next;
}

function Review({ selection, done }: { selection: Selection; done: () => void }) {
  const { source, context, current } = selection;
  const [request, setRequest] = useState<Context | null>(context);
  const [edits, setEdits] = useState<Edits>([]);
  const [skipped, skip] = useState<number[]>([]);
  const [failed, fail] = useState(false);
  const [rejected, reject] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!request || edits.length) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [request, edits.length]);
  const chosen = edits.filter(({ part }) => !skipped.includes(part));
  const valid = matchesHandoff(context, { kind: context.kind, edits: chosen });

  function review(reply: AgentHandoffProposal) {
    if (!request || reply.kind !== context.kind || !current()) {
      fail(true);
      return;
    }
    const next = substitute(request.parts, reply.edits);
    setEdits(next.flatMap((text, index) => (text === context.parts[index] ? [] : [{ part: index + 1, text }])));
    skip([]);
    reject(false);
    setRequest(null);
  }

  if (failed) return <p role="alert">{m.ai_handoff_passage_changed()}</p>;
  if (request)
    return (
      <div className="grid min-w-0 gap-3 text-sm">
        <div className="min-w-0 space-y-1">
          <h3 ref={heading} tabIndex={-1} className="font-medium">
            {request === context ? m.ai_handoff_passage_selected() : m.ai_handoff_passage_edited()}
            {context.baseVersion && (
              <span className="ms-2 text-xs font-normal text-muted-foreground">
                <bdi>
                  {request.draft
                    ? m.ai_handoff_passage_draft({ version: shortenIdentifier(context.baseVersion) })
                    : m.ai_handoff_passage_version({ version: shortenIdentifier(context.baseVersion) })}
                </bdi>
              </span>
            )}
          </h3>
          <ol className="max-h-44 list-inside list-decimal space-y-1 overflow-auto border-s-2 ps-3 marker:text-muted-foreground">
            {request.parts.map((part, index) => (
              <li key={index} className="whitespace-pre-wrap wrap-anywhere">
                <bdi>{part}</bdi>
              </li>
            ))}
          </ol>
        </div>
        {request !== context && (
          <Button
            type="button"
            className={action + ' justify-self-start'}
            variant="outline"
            onClick={() => setRequest(null)}
          >
            {m.ai_handoff_passage_back()}
          </Button>
        )}
        <HandoffExchange context={request} current={current} onReview={review} />
      </div>
    );
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <h3 ref={heading} tabIndex={-1} className="font-medium">
        {m.ai_handoff_passage_review()}
      </h3>
      {!edits.length && <p role="status">{m.ai_handoff_passage_same()}</p>}
      <div className="min-w-0 divide-y">
        {edits.map(({ part, text }) => {
          const included = !skipped.includes(part);
          return (
            <div key={part} className="grid min-w-0 gap-1 py-2 first:pt-0">
              <label className="ui-touch-target flex w-fit cursor-pointer items-center gap-2 font-medium">
                <Checkbox
                  checked={included}
                  onCheckedChange={(checked) => {
                    reject(false);
                    skip(checked ? skipped.filter((n) => n !== part) : [...skipped, part]);
                  }}
                />
                {m.ai_handoff_passage_use({ part })}
              </label>
              <div className="grid min-w-0 gap-2 sm:grid-cols-2 sm:gap-4">
                <div className="grid min-w-0 content-start gap-1">
                  <span className="text-xs text-muted-foreground">{m.ai_handoff_passage_original()}</span>
                  <p dir="auto" className="max-h-44 overflow-auto whitespace-pre-wrap wrap-anywhere">
                    {context.parts[part - 1]}
                  </p>
                </div>
                <label className="grid min-w-0 gap-1">
                  <span className="text-xs text-muted-foreground">{m.ai_handoff_passage_replacement()}</span>
                  <Textarea
                    aria-label={m.ai_handoff_passage_replacement_label({ part })}
                    disabled={!included}
                    value={text}
                    dir="auto"
                    autoComplete="off"
                    className="max-h-44"
                    maxLength={4000}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      reject(false);
                      setEdits(edits.map((edit) => (edit.part === part ? { part, text: value } : edit)));
                    }}
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      {!valid && !!chosen.length && <p role="alert">{m.ai_handoff_passage_invalid()}</p>}
      {rejected && <p role="alert">{m.ai_handoff_passage_rejected()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          className={action}
          disabled={!valid}
          onClick={() => {
            if (!current()) {
              fail(true);
              return;
            }
            if (!source.replace(chosen)) {
              if (current()) reject(true);
              else fail(true);
              return;
            }
            done();
          }}
        >
          {m.ai_handoff_passage_apply()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className={action}
          disabled={!!chosen.length && !valid}
          onClick={() => {
            if (!current()) {
              fail(true);
              return;
            }
            setRequest({ ...context, draft: true, parts: substitute(context.parts, chosen) });
          }}
        >
          {m.ai_handoff_again()}
        </Button>
      </div>
    </div>
  );
}

/** Take coordinates from the mounted editor. A caret must never expand to the rest of a section. */
export function PassageHandoff({
  kind,
  value,
  read,
  origin,
}: {
  kind: Context['kind'];
  value: DocumentSnapshot;
  read: RefObject<PassageEditReader | null>;
  origin: PassageOrigin;
}) {
  const [selection, setSelection] = useState<Selection | 'missing' | 'unsupported' | 'limit' | 'stale'>();
  const button = useRef<HTMLButtonElement>(null);
  const focus = useRef<HTMLElement | null>(null);
  const { baseVersion, draft, current, autosave } = origin;
  function open() {
    focus.current = button.current;
    const source = current() && read.current?.(value);
    if (!source) {
      setSelection('stale');
      return;
    }
    if (typeof source === 'string') {
      setSelection(source);
      return;
    }
    focus.current ??= source.focusTarget;
    setSelection({
      source,
      context: { kind, baseVersion, draft, parts: [...source.parts] },
      current: () => current() && source.current(),
    });
  }
  return (
    <>
      {kind === 'studio' ? (
        <EditorExtensionAction
          ref={button}
          id="handoff"
          label={m.ai_handoff_passage_ask()}
          icon={MessageSquareText}
          group="tools"
          onSelect={open}
        />
      ) : (
        <ToolbarButton
          ref={button}
          label={m.ai_handoff_passage_ask()}
          aria-haspopup="dialog"
          aria-expanded={!!selection}
          onMouseDown={(event) => event.preventDefault()}
          onClick={open}
        />
      )}
      <ResponsiveDialog
        open={!!selection}
        onOpenChange={(next) => {
          if (!next) setSelection(undefined);
        }}
        title={m.ai_handoff_passage_title()}
        closeLabel={m.editor_cancel()}
        description={autosave ? m.ai_handoff_passage_autosave() : m.ai_handoff_passage_save()}
        className="sm:max-w-2xl"
        finalFocus={() => focus.current ?? false}
      >
        {selection === 'missing' ? (
          <p role="status">{m.ai_handoff_passage_missing()}</p>
        ) : selection === 'unsupported' ? (
          <p role="status">{m.ai_handoff_passage_unsupported()}</p>
        ) : selection === 'limit' ? (
          <p role="status">{m.ai_handoff_passage_limit()}</p>
        ) : selection === 'stale' ? (
          <p role="alert">{m.ai_handoff_passage_changed()}</p>
        ) : (
          selection && (
            <Review
              selection={selection}
              done={() => {
                focus.current = selection.source.focusTarget;
                setSelection(undefined);
              }}
            />
          )
        )}
      </ResponsiveDialog>
    </>
  );
}
