import type { ConversationMessage } from '@rezics/document/conversation';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { ArrowUpRight } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { DocumentBody } from '../document-body';

type Answer = { message: ConversationMessage; speaker: string; number: number };

function label({ message, speaker, number }: Answer) {
  return ['#' + number, message.generation?.sourceModelName || speaker].join(' · ');
}

/** Both columns come from the reader's current publication, even across transcript windows. */
export function CompareAnswers({
  prompt,
  answers,
  language,
  trigger,
  onClose,
}: {
  prompt: string;
  answers: Answer[];
  language: string | undefined;
  trigger: HTMLButtonElement;
  onClose: (messageId?: string) => void;
}) {
  const [pair, setPair] = useState([0, 1]);
  const [open, setOpen] = useState(true);
  const destination = useRef<string | undefined>(undefined);
  return (
    <ResponsiveDialog
      open={open}
      title={m.conversation_compare()}
      description={
        <span lang={language} className="line-clamp-3">
          {prompt}
        </span>
      }
      closeLabel={m.conversation_close()}
      className="sm:max-w-[min(62rem,calc(100%-3rem))]"
      onOpenChange={setOpen}
      finalFocus={() => (destination.current ? false : trigger)}
      onOpenChangeComplete={(visible) => {
        if (!visible) onClose(destination.current);
      }}
    >
      <div className="grid min-w-0 divide-y wrap-anywhere sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {pair.map((index, side) => {
          const answer = answers[index]!;
          const { message, number, speaker } = answer;
          return (
            <section key={side} className="grid min-w-0 content-start gap-2 py-4 sm:py-0 sm:first:pe-6 sm:last:ps-6">
              {answers.length > 2 ? (
                <NativeSelect
                  className="w-full"
                  aria-label={m.conversation_branch() + ' ' + (side + 1)}
                  value={index}
                  onChange={(event) => {
                    const next = Number(event.currentTarget.value);
                    setPair(pair.map((current, i) => (i === side ? next : current)));
                  }}
                >
                  {answers.map((item, i) => (
                    <NativeSelectOption key={item.message.id} value={i} disabled={i === pair[1 - side]}>
                      {label(item)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              ) : (
                <h3 className="text-base font-semibold">{label(answer)}</h3>
              )}
              {message.generation?.sourceModelName && <p className="text-sm text-muted-foreground">{speaker}</p>}
              <div key={message.id} lang={language} className="min-w-0">
                <DocumentBody document={message.body} className="mx-0! w-full min-w-0 max-w-full overflow-x-auto" />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="justify-self-start"
                onClick={() => {
                  destination.current = message.id;
                  setOpen(false);
                }}
              >
                {m.conversation_jump()} #{number}
                <ArrowUpRight aria-hidden="true" />
              </Button>
            </section>
          );
        })}
      </div>
    </ResponsiveDialog>
  );
}
