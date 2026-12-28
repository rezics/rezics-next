import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useRef, useState } from 'react';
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
  items: readonly ModelItem[];
  onApply: (suggestion: ModelSuggestion) => void;
};

function PromptControls({
  input,
  onApply,
}: {
  input: ReturnType<typeof modelInput>;
  onApply: ModelAssistProps['onApply'];
}) {
  const [ticket] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, '0'));
  const [hosted, setHosted] = useState<ModelSuggestion>();
  const { request, items } = input;
  function accept(answer: string) {
    const suggestion = readSuggestion(answer, ticket, input);
    if (!suggestion) return false;
    onApply(suggestion);
    return true;
  }
  return (
    <>
      <ModelExchange
        task={{ purpose: 'feed_tuning', request, items, ticket }}
        constraint={responseConstraint}
        accept={accept}
        acceptHosted={(answer) => {
          const suggestion = readSuggestion(answer, ticket, input);
          if (suggestion) setHosted(suggestion);
          return !!suggestion;
        }}
      />
      {hosted && (
        <Button
          type="button"
          className="h-auto min-h-11 max-w-full justify-self-start whitespace-normal wrap-anywhere"
          onClick={() => onApply(hosted)}
        >
          {m.ai_exchange_paid_preview()}
        </Button>
      )}
    </>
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
      data-model-assist=""
      label={m.ai_exchange_title()}
      onToggle={(event) => {
        const section = event.currentTarget;
        if (event.target !== section) return;
        setOpen(section.open);
        if (section.open && intent.trim()) section.querySelector('summary')?.scrollIntoView({ block: 'start' });
      }}
    >
      {open && !input && <p className="text-muted-foreground">{m.feeds_ai_describe()}</p>}
      {input && (
        <>
          {items.length > 0 && (
            <Field orientation="horizontal" className="mb-3 gap-2">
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
