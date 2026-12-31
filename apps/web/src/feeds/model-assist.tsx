import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { HostedAction, HostedOffers } from '../ai/hosted';
import { usePaymentPending } from '../ai/hosted-review';
import { ModelExchange } from '../ai/model-exchange';
import { m } from '../paraglide/messages.js';
import {
  modelInput,
  modelItemLimit,
  readSuggestion,
  responseConstraint,
  type ModelItem,
  type ModelSuggestion,
} from './model-prompt';

export type ModelAssistProps = {
  intent: string;
  draftKey?: string;
  recoveryOnly?: boolean;
  items: readonly ModelItem[];
  onApply: (suggestion: ModelSuggestion) => void;
};

type Exchange = { input: ReturnType<typeof modelInput>; key: string };

function PromptControls({
  input,
  onApply,
  retired,
  recoveryOnly,
}: {
  input: Exchange['input'];
  onApply: ModelAssistProps['onApply'];
  retired: boolean;
  recoveryOnly: boolean;
}) {
  const [ticket] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, '0'));
  const [hosted, setHosted] = useState<ModelSuggestion>();
  const { request, items } = input;
  const task = { purpose: 'feed_tuning' as const, request, items, ticket };
  const pending = usePaymentPending();
  // An on-device request can finish after payment starts. The hosted reply can outlive its batch.
  const live = useRef({ pending, retired });
  useLayoutEffect(() => {
    live.current = { pending, retired };
  }, [pending, retired]);
  function accept(answer: string) {
    if (live.current.pending || live.current.retired) return false;
    const suggestion = readSuggestion(answer, ticket, input);
    if (!suggestion) return false;
    onApply(suggestion);
    return true;
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      <fieldset className="min-w-0" disabled={pending} hidden={retired}>
        <HostedOffers value={false}>
          <ModelExchange
            task={task}
            constraint={responseConstraint}
            accept={accept}
            disableReplies={pending || retired}
          />
        </HostedOffers>
      </fieldset>
      {retired && !recoveryOnly && <p role="status">{m.feeds_changed()}</p>}
      <HostedAction
        task={task}
        retired={retired}
        accept={(answer) => {
          if (live.current.retired) return false;
          const suggestion = readSuggestion(answer, ticket, input);
          if (suggestion) setHosted(suggestion);
          return !!suggestion;
        }}
      />
      {hosted && !retired && !pending && (
        <Button
          type="button"
          className="h-auto min-h-11 max-w-full justify-self-start whitespace-normal wrap-anywhere"
          onClick={() => onApply(hosted)}
        >
          {m.ai_exchange_paid_preview()}
        </Button>
      )}
    </div>
  );
}

export function ModelAssist({ intent, items, onApply, draftKey = '', recoveryOnly = false }: ModelAssistProps) {
  const [open, setOpen] = useState(false);
  const [rank, setRank] = useState(true);
  const pending = usePaymentPending();
  const [review, setReview] = useState<(Exchange & { retired?: true }) | null>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const id = useId();
  const input = open && intent.trim() ? modelInput(intent, rank ? items : []) : null;
  const key = JSON.stringify([input, rank]) + draftKey;
  const retired = recoveryOnly || (!!review && (review.retired === true || review.key !== key));
  // Preserve the exact task and its payment controls through background refreshes.
  // If the batch changed, keep the receipt but never use that answer, even if the batch comes back.
  useLayoutEffect(() => {
    if (pending && !review && input) setReview({ input, key });
    else if (review && retired && !review.retired) setReview({ ...review, retired: true });
    else if (!pending && review && !retired) setReview(null);
  }, [input, key, pending, retired, review]);
  const exchange = review ?? (input && { input, key });

  function apply(suggestion: ModelSuggestion) {
    if (pending || retired || !disclosure.current?.open) return;
    disclosure.current.open = false;
    disclosure.current.querySelector('summary')?.focus();
    onApply(suggestion);
  }

  return (
    <NativeDisclosure
      ref={disclosure}
      data-model-assist=""
      label={m.ai_exchange_title()}
      onToggle={(event) => {
        const section = event.currentTarget;
        if (event.target !== section) return;
        if (pending || recoveryOnly) return;
        setOpen(section.open);
        if (!section.open) setReview(null);
        if (section.open && intent.trim()) section.querySelector('summary')?.scrollIntoView({ block: 'start' });
      }}
    >
      {open && !exchange && <p className="text-muted-foreground">{m.feeds_ai_describe()}</p>}
      {exchange && (
        <>
          {!retired && items.length > 0 && (
            <Field orientation="horizontal" className="mb-3 gap-2">
              <Checkbox id={id} checked={rank} disabled={pending} onCheckedChange={setRank} />
              <FieldLabel htmlFor={id} className="min-h-9 cursor-pointer leading-snug">
                {m.feeds_ai_include({ count: Math.min(modelItemLimit, items.length) })}
              </FieldLabel>
            </Field>
          )}
          <PromptControls
            key={exchange.key}
            input={exchange.input}
            retired={retired}
            recoveryOnly={recoveryOnly}
            onApply={apply}
          />
        </>
      )}
    </NativeDisclosure>
  );
}
