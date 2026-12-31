import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { documentText } from '@rezics/document';
import type { Conversation, ConversationMessage } from '@rezics/document/conversation';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';

export function speaker(record: Conversation, message: ConversationMessage) {
  return record.participants.find((p) => p.id === message.participantId)!.displayName;
}

type Props = {
  label: string;
  record: Conversation;
  current?: string;
  sourceNumbers?: number[];
  value: string;
  onValueChange: (value: string) => void;
};

function turn({ record, sourceNumbers, current }: Pick<Props, 'record' | 'sourceNumbers' | 'current'>, i: number) {
  const message = record.messages[i]!;
  const number = sourceNumbers?.[i] ?? i + 1;
  const name = speaker(record, message) + (message.id === current ? ' (current)' : '');
  const text = documentText(message.body);
  return { value: message.id, number, name, text, label: '#' + number + ' · ' + name + ' · ' + text.slice(0, 46) };
}

const step = 8;

function Messages(props: Props & { start: number }) {
  const { record, sourceNumbers, current, value, onValueChange } = props;
  const [start, move] = useState(props.start);
  const [query, search] = useState('');
  const term = query.trim().toLowerCase();
  const ordinal = /^#\d+$/.test(term);
  const searchText = !!term && !ordinal;
  // Opening a long transcript only formats the visible messages. Index its text on demand.
  const text = useMemo(
    () =>
      searchText
        ? record.messages.map((m) =>
            (speaker(record, m) + (m.id === current ? ' (current)' : '') + ' ' + documentText(m.body)).toLowerCase(),
          )
        : undefined,
    [record, current, searchText],
  );
  const matches = useMemo(() => {
    if (!term) return;
    const positions: number[] = [];
    for (let i = 0; i < record.messages.length; i++) {
      const number = sourceNumbers?.[i] ?? i + 1;
      if ('#' + number === term || String(number) === term || text?.[i]?.includes(term)) positions.push(i);
    }
    return positions;
  }, [record, sourceNumbers, term, text]);
  const count = matches?.length ?? record.messages.length;
  const visible = Array.from({ length: Math.min(step, count - start) }, (_, i) =>
    turn(props, matches?.[start + i] ?? start + i),
  );
  return (
    <div className="grid min-w-0 gap-3">
      <Input
        type="search"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="none"
        aria-label="Find a message"
        placeholder="#Number, speaker or text"
        value={query}
        onChange={(event) => {
          search(event.target.value);
          move(0);
        }}
      />
      <OffsetPageNavigation label="Messages" total={count} size={step} offset={start} onOffsetChange={move} />
      {!count && (
        <p className="text-sm text-muted-foreground" role="status">
          No matching messages.
        </p>
      )}
      <div key={start + ':' + query} className="grid max-h-[46dvh] min-w-0 gap-1 overflow-y-auto overscroll-contain">
        {visible.map((item) => {
          const at = term ? item.text.toLowerCase().indexOf(term) : -1;
          const from = Math.max(0, at - 30);
          return (
            <Button
              key={item.value}
              type="button"
              variant="ghost"
              aria-pressed={item.value === value}
              className="h-auto min-w-0 justify-start rounded-lg px-3 py-2 text-start whitespace-normal aria-pressed:bg-accent"
              onClick={() => onValueChange(item.value)}
            >
              <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
                <strong>
                  #{item.number} · <bdi>{item.name}</bdi>
                </strong>
                <bdi className="line-clamp-2 font-normal text-muted-foreground">
                  {from > 0 && '…'}
                  {item.text.slice(from, from + 120)}
                  {item.text.length > from + 120 && '…'}
                </bdi>
              </span>
              {item.value === value && <Check aria-hidden />}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export function MessageChoice(props: Props) {
  const { label, record, value, onValueChange } = props;
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, show] = useState(false);
  if (record.messages.length <= step) {
    return (
      <ChoiceField
        label={label}
        value={value}
        onValueChange={onValueChange}
        items={record.messages.map((_, i) => turn(props, i))}
      />
    );
  }
  const selected = record.messages.findIndex((message) => message.id === value);
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Button
        ref={trigger}
        id={id}
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        className="ui-control min-w-0 justify-between font-normal"
        onClick={() => show(true)}
      >
        <bdi className="truncate">{selected < 0 ? 'Choose a message' : turn(props, selected).label}</bdi>
        <ChevronDown aria-hidden />
      </Button>
      <ResponsiveDialog
        title={label}
        description={null}
        closeLabel="Close"
        open={open}
        onOpenChange={show}
        finalFocus={() => trigger.current ?? false}
      >
        {open && (
          <Messages
            {...props}
            start={Math.floor(Math.max(0, selected) / step) * step}
            onValueChange={(id) => {
              onValueChange(id);
              show(false);
            }}
          />
        )}
      </ResponsiveDialog>
    </Field>
  );
}
