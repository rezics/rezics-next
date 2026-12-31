import {
  handoffPrompt,
  handoffPromptLimit,
  handoffReplySchema,
  isAgentHandoff,
  readHandoffReply,
  type AgentHandoff,
  type AgentHandoffContext,
  type AgentHandoffProposal,
} from '@rezics/operations/agent-handoff';
import { inferenceReplyLimit } from '@rezics/operations/inference';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { parseTemplateJson } from '../templates/portable';
import { ModelExchange } from './model-exchange';

type Props = {
  context: AgentHandoffContext;
  current: () => boolean;
  onReview: (proposal: AgentHandoffProposal) => void;
};

function Ticket({ context, current, onReview, request }: Props & { request: string }) {
  const [ticket] = useState(() => crypto.randomUUID().replaceAll('-', ''));
  const [stale, retire] = useState(false);
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const handoff: AgentHandoff = { version: 1, ticket, request, context };
  function active() {
    if (!live.current) return false;
    if (current()) return true;
    live.current = false;
    retire(true);
    return false;
  }
  function accept(reply: string) {
    if (!active() || reply.length > inferenceReplyLimit) return false;
    const proposal = readHandoffReply(handoff, parseTemplateJson(reply));
    if (!proposal) return false;
    live.current = false;
    onReview(proposal);
    return true;
  }
  if (stale) return <p role="alert">{m.ai_handoff_selection_changed()}</p>;
  const prompt = isAgentHandoff(handoff) ? handoffPrompt(handoff) : '';
  if (!prompt || prompt.length > handoffPromptLimit) {
    return <p role="alert">{m.ai_handoff_unavailable()}</p>;
  }
  return (
    <ModelExchange
      task={{ purpose: 'personal', prompt, handoff: { current: active } }}
      constraint={handoffReplySchema(handoff)}
      accept={accept}
    />
  );
}

/** Keep the source and its editor with the caller. A reply can only open that caller's review. */
export function HandoffExchange({
  context,
  initialRequest = '',
  option,
  ...props
}: Props & { initialRequest?: string; option?: (request: string) => ReactNode }) {
  const [request, write] = useState(initialRequest);
  const [revoked, revoke] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <label className="grid min-w-0 gap-1.5 font-medium">
        {m.ai_handoff_request()}
        <Textarea
          ref={field}
          autoComplete="off"
          className="max-h-32 font-normal"
          value={request}
          maxLength={1000}
          onChange={(event) => {
            revoke(false);
            write(event.currentTarget.value);
          }}
        />
      </label>
      {request.trim() && (
        <>
          {option?.(request)}
          <Ticket {...props} key={JSON.stringify([context, request])} context={context} request={request.trim()} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ui-touch-target"
              onClick={() => {
                write('');
                revoke(true);
                field.current?.focus();
              }}
            >
              {m.ai_handoff_revoke()}
            </Button>
            <p className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">{m.ai_handoff_revoke_help()}</p>
          </div>
        </>
      )}
      {revoked && <p role="status">{m.ai_handoff_revoked()}</p>}
    </div>
  );
}
