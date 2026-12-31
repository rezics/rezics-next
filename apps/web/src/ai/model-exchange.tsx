import { inferencePrompt, inferenceReplyLimit as replyLimit, type InferenceTask } from '@rezics/operations/inference';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ExternalLink } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { HostedAction } from './hosted';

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
        responseConstraint: object;
        omitResponseConstraintInput: true;
      },
    ): Promise<string>;
    destroy(): void;
  }>;
};

const button = 'ui-touch-target h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere';

function canSharePrompt(text: string) {
  try {
    return (
      typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ text })
    );
  } catch {
    return false;
  }
}

function BrowserAction({
  prompt,
  accept,
  responseConstraint,
  current,
  disabled,
  draft,
}: {
  prompt: string;
  accept: (answer: string) => boolean;
  responseConstraint: object;
  current: () => boolean;
  disabled: boolean;
  draft: object | undefined;
}) {
  const api =
    typeof window === 'undefined' ? undefined : (window as Window & { LanguageModel?: BrowserModel }).LanguageModel;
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
  // The reader can change the receiving draft or move on while the same prompt remains mounted.
  useLayoutEffect(() => {
    setStatus('idle');
    return () => {
      running.current?.abort();
      running.current = null;
    };
  }, [draft, disabled]);

  function cancel() {
    running.current?.abort();
    running.current = null;
    setStatus('idle');
  }

  async function suggest() {
    if (!provider || disabled || running.current || !current()) return;
    const task = new AbortController();
    running.current = task;
    setStatus('working');
    try {
      const session = await provider.create({ ...options, signal: task.signal });
      try {
        if (task.signal.aborted || !current()) return;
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
          disabled={disabled}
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

/** A new ticket also invalidates copied replies, on-device callbacks, quotes and approvals. */
export function ModelExchange({
  task,
  constraint,
  accept,
  acceptHosted,
  disableReplies = false,
  draft,
}: {
  task: InferenceTask | { purpose: 'personal'; prompt: string; handoff?: { current: () => boolean } };
  constraint: object;
  accept: (answer: string) => boolean;
  acceptHosted?: (answer: string) => boolean;
  disableReplies?: boolean;
  draft?: object | undefined;
}) {
  const prompt = task.purpose === 'personal' ? task.prompt : inferencePrompt(task);
  const feed = task.purpose === 'feed_tuning';
  const handoff = task.purpose === 'personal' ? task.handoff : undefined;
  const current = handoff?.current ?? (() => true);
  const [reply, setReply] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [shareStatus, setShareStatus] = useState<'hidden' | 'ready' | 'sharing' | 'failed'>('hidden');
  const preview = useRef<HTMLDetailsElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);

  async function share() {
    if (!preview.current?.open || shareStatus === 'sharing' || !current()) return;
    setCopyStatus('idle');
    setShareStatus('sharing');
    let failed = false;
    try {
      await navigator.share({ text: prompt });
    } catch (error) {
      failed = !(typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError');
    }
    setShareStatus((state) => (state === 'sharing' ? (failed ? 'failed' : 'ready') : state));
  }

  async function copy() {
    if (!current()) return;
    if (shareStatus === 'failed') setShareStatus('ready');
    try {
      await navigator.clipboard.writeText(prompt);
      setCopyStatus('copied');
    } catch {
      if (!current()) return;
      setCopyStatus('manual');
      if (preview.current) preview.current.open = true;
      text.current?.focus();
      text.current?.select();
    }
  }

  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <div className="grid min-w-0 gap-1">
        <p className="font-semibold">{m.feeds_ai_title()}</p>
        <p className="text-muted-foreground">{m.feeds_ai_privacy()}</p>
        <details
          ref={preview}
          className="min-w-0"
          onToggle={(event) => {
            const section = event.currentTarget;
            if (section.open && !current()) return;
            setShareStatus(section.open && canSharePrompt(prompt) ? 'ready' : 'hidden');
            if (section.open) section.scrollIntoView({ block: 'nearest' });
          }}
        >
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
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <Button type="button" className={button} onClick={() => void copy()}>
            {m.feeds_ai_copy()}
          </Button>
          {shareStatus !== 'hidden' && (
            <Button
              type="button"
              variant="outline"
              className={button}
              disabled={shareStatus === 'sharing'}
              onClick={() => void share()}
            >
              {m.ai_exchange_share()}
            </Button>
          )}
          <a
            href={
              handoff
                ? '/agents/skills/rezics-handoff/SKILL.md'
                : task.purpose === 'personal'
                  ? '/agents/skills/rezics-subjects/SKILL.md'
                  : feed
                    ? '/agents/skills/rezics-feeds/SKILL.md'
                    : '/agents/skills/rezics-reading/SKILL.md'
            }
            target="_blank"
            rel="noopener noreferrer"
            className="ui-touch-target inline-flex min-h-9 min-w-0 items-center gap-1 underline underline-offset-4"
          >
            {handoff
              ? m.ai_handoff_guide()
              : task.purpose === 'personal'
                ? m.open_music_agent()
                : feed
                  ? m.ai_exchange_agent_feed()
                  : m.ai_exchange_agent_reading()}
            <ExternalLink aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only"> {m.catalogue_context_new_tab()}</span>
          </a>
        </div>
        {copyStatus === 'copied' && <span role="status">{m.feeds_ai_copied()}</span>}
        {copyStatus === 'manual' && <span role="status">{m.feeds_ai_manual()}</span>}
        {shareStatus === 'failed' && <span role="status">{m.ai_exchange_share_failed()}</span>}
      </div>
      <label className="grid min-w-0 gap-1">
        {m.feeds_ai_paste()}
        <Textarea
          value={reply}
          disabled={disableReplies}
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
        disabled={disableReplies || !reply.trim()}
        onClick={() => setInvalid(!accept(reply))}
      >
        {m.feeds_ai_apply()}
      </Button>
      <div className="min-w-0 border-t pt-3">
        <BrowserAction
          prompt={prompt}
          accept={accept}
          responseConstraint={constraint}
          current={current}
          disabled={disableReplies}
          draft={draft}
        />
      </div>
      {task.purpose !== 'personal' && <HostedAction task={task} accept={acceptHosted ?? accept} />}
    </div>
  );
}
