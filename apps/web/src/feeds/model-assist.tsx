import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  modelInput,
  modelItemLimit,
  modelPrompt,
  readSuggestion,
  replyLimit,
  responseConstraint,
  type ModelItem,
  type ModelSuggestion,
} from './model-prompt';

export type ModelAssistProps = {
  intent: string;
  draftKey?: string;
  items: readonly ModelItem[];
  onApply: (suggestion: ModelSuggestion) => void;
};

type LanguageOptions = {
  expectedInputs: { type: 'text'; languages: string[] }[];
  expectedOutputs: { type: 'text'; languages: string[] }[];
};

type BrowserModel = {
  availability(options: LanguageOptions): Promise<string>;
  create(options: LanguageOptions & { signal: AbortSignal }): Promise<{
    prompt(
      text: string,
      options: {
        signal: AbortSignal;
        responseConstraint: typeof responseConstraint;
        omitResponseConstraintInput: true;
      },
    ): Promise<string>;
    destroy(): void;
  }>;
};

const button = 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere';

function BrowserAction({ prompt, accept }: { prompt: string; accept: (answer: string) => boolean }) {
  const api = (window as Window & { LanguageModel?: BrowserModel }).LanguageModel;
  const provider = typeof api?.availability === 'function' && typeof api.create === 'function' ? api : undefined;
  const [options] = useState<LanguageOptions>(() => {
    const text = { type: 'text' as const, languages: [...new Set(['en', getLocale()])] };
    return { expectedInputs: [text], expectedOutputs: [text] };
  });
  const [availability, setAvailability] = useState('');
  const [status, setStatus] = useState<'idle' | 'working' | 'failed'>('idle');
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!provider) return;
    let live = true;
    provider.availability(options).then(
      (state) => {
        if (live) setAvailability(state);
      },
      () => {
        if (live) setAvailability('unavailable');
      },
    );
    return () => {
      live = false;
    };
  }, [provider, options]);
  // Changing the projected request remounts this action. Invalidate late completions before paint.
  useLayoutEffect(() => () => running.current?.abort(), []);

  function cancel() {
    running.current?.abort();
    running.current = null;
    setStatus('idle');
  }

  async function suggest() {
    if (!provider || running.current) return;
    const task = new AbortController();
    running.current = task;
    setStatus('working');
    try {
      const session = await provider.create({ ...options, signal: task.signal });
      try {
        if (task.signal.aborted) return;
        setAvailability('available');
        const answer = await session.prompt(prompt, {
          signal: task.signal,
          responseConstraint,
          omitResponseConstraintInput: true,
        });
        if (!task.signal.aborted) setStatus(accept(answer) ? 'idle' : 'failed');
      } finally {
        session.destroy();
      }
    } catch {
      if (!task.signal.aborted) setStatus('failed');
    } finally {
      if (running.current === task) running.current = null;
    }
  }

  if (!provider || availability === 'unavailable')
    return <p className="text-muted-foreground">{m.feeds_ai_unavailable()}</p>;
  if (!availability) return null;
  const download = availability !== 'available';
  return (
    <div className="grid justify-items-start gap-1">
      {download && <p className="text-muted-foreground">{m.feeds_ai_download_hint()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {status === 'working' && <span role="status">{m.feeds_ai_running()}</span>}
        <Button
          type="button"
          variant="outline"
          className={button}
          onClick={status === 'working' ? cancel : () => void suggest()}
        >
          {status === 'working' ? m.action_cancel() : download ? m.feeds_ai_download() : m.feeds_ai_run()}
        </Button>
      </div>
      {status === 'failed' && (
        <p role="alert" className="text-destructive">
          {m.feeds_ai_failed()}
        </p>
      )}
    </div>
  );
}

function PromptControls({
  input,
  onApply,
}: {
  input: ReturnType<typeof modelInput>;
  onApply: ModelAssistProps['onApply'];
}) {
  const [ticket] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, '0'));
  const prompt = modelPrompt(input, ticket);
  const [reply, setReply] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const preview = useRef<HTMLDetailsElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);

  function accept(answer: string) {
    const suggestion = readSuggestion(answer, ticket, input);
    if (!suggestion) return false;
    onApply(suggestion);
    return true;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
      if (preview.current) preview.current.open = true;
      text.current?.focus();
      text.current?.select();
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <details ref={preview}>
        <NativeDisclosureSummary className="py-1.5 font-medium text-primary">
          {m.feeds_ai_preview()}
        </NativeDisclosureSummary>
        <Textarea
          aria-label={m.feeds_ai_preview()}
          className="max-h-48 font-mono"
          ref={text}
          value={prompt}
          readOnly
          spellCheck={false}
        />
      </details>
      <BrowserAction prompt={prompt} accept={accept} />
      <p className="text-muted-foreground">{m.feeds_ai_privacy()}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className={button} onClick={() => void copy()}>
          {m.feeds_ai_copy()}
        </Button>
        {copyStatus === 'copied' && <span role="status">{m.feeds_ai_copied()}</span>}
        {copyStatus === 'manual' && <span role="status">{m.feeds_ai_manual()}</span>}
      </div>
      <label className="grid min-w-0 gap-1">
        {m.feeds_ai_paste()}
        <Textarea
          value={reply}
          aria-invalid={invalid}
          autoComplete="off"
          spellCheck={false}
          className="max-h-36 font-mono"
          maxLength={replyLimit + 1}
          onChange={(event) => {
            setInvalid(false);
            setReply(event.currentTarget.value);
          }}
        />
      </label>
      {invalid && (
        <p role="alert" className="text-destructive">
          {m.feeds_ai_invalid()}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className={button + ' justify-self-start'}
        disabled={!reply.trim()}
        onClick={() => setInvalid(!accept(reply))}
      >
        {m.feeds_ai_apply()}
      </Button>
    </div>
  );
}

export function ModelAssist({ intent, items, onApply, draftKey }: ModelAssistProps) {
  const [open, setOpen] = useState(false);
  const [rank, setRank] = useState(true);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const id = useId();
  const input = open && intent.trim() ? modelInput(intent, rank ? items : []) : null;

  function apply(suggestion: ModelSuggestion) {
    if (!disclosure.current?.open) return;
    disclosure.current.open = false;
    disclosure.current.querySelector('summary')?.focus();
    onApply(suggestion);
  }

  return (
    <NativeDisclosure
      ref={disclosure}
      label={m.feeds_ai_title()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && !input && <p className="text-muted-foreground">{m.feeds_ai_describe()}</p>}
      {input && (
        <>
          {items.length > 0 && (
            <Field orientation="horizontal" className="gap-2">
              <Checkbox id={id} checked={rank} onCheckedChange={setRank} />
              <FieldLabel htmlFor={id} className="min-h-9 cursor-pointer leading-snug">
                {m.feeds_ai_include({ count: Math.min(modelItemLimit, items.length) })}
              </FieldLabel>
            </Field>
          )}
          <PromptControls key={JSON.stringify([input, draftKey])} input={input} onApply={apply} />
        </>
      )}
    </NativeDisclosure>
  );
}
