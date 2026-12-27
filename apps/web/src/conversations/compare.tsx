import { documentTextWithoutSpoilers } from '@rezics/document';
import type { ConversationMessage } from '@rezics/document/conversation';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowUpRight } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { passageLabel } from '../passage-label';
import { help, row } from './common';
import { TurnActions, type Source } from './turn-actions';

type Turn = { message: ConversationMessage; speaker: string; number: number };
export type ComparisonSelection = { kind: 'review' | 'select'; choose: (ids: string[]) => void };

function name({ message, speaker }: Turn) {
  return message.generation?.sourceModelName || speaker;
}

function label(turn: Turn) {
  return '#' + turn.number + ' · ' + name(turn);
}

function options(answers: Turn[]) {
  const counts = new Map<string, number>();
  for (const turn of answers) counts.set(name(turn), (counts.get(name(turn)) ?? 0) + 1);
  return answers.map((turn) => {
    const excerpt =
      counts.get(name(turn))! > 1 &&
      passageLabel(documentTextWithoutSpoilers(turn.message.body).trim().replace(/\s+/g, ' '));
    return { value: turn.message.id, label: label(turn) + (excerpt ? ' · ' + excerpt : '') };
  });
}

function ComparedTurn({
  turn,
  language,
  source,
  jump,
  children,
}: {
  turn: Turn;
  language: string | undefined;
  source: Source | undefined;
  jump: (id: string) => void;
  children?: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const { message, number } = turn;
  const open = (
    <Button type="button" size="sm" variant="ghost" className="px-0 text-sm" onClick={() => jump(message.id)}>
      {m.conversation_jump()} #{number}
      <ArrowUpRight aria-hidden />
    </Button>
  );
  return (
    <>
      <div ref={body} lang={language} className="min-w-0">
        <DocumentBody document={message.body} className="mx-0! w-full min-w-0 max-w-full overflow-x-auto" />
      </div>
      {source ? (
        <TurnActions source={source} messageId={message.id} bodyRef={body}>
          {open}
        </TurnActions>
      ) : (
        <div className={row}>
          {children}
          {open}
        </div>
      )}
    </>
  );
}

/** The pair comes from one parent in the active record, including replies outside the current window. */
export function CompareAnswers({
  prompt,
  answers,
  initial,
  language,
  source,
  selection,
  trigger,
  onClose,
}: {
  prompt: Turn;
  answers: Turn[];
  initial: string | undefined;
  language: string | undefined;
  source: Source | undefined;
  selection: ComparisonSelection | undefined;
  trigger: HTMLButtonElement;
  onClose: (messageId?: string) => void;
}) {
  const [pair, setPair] = useState(() => {
    const first = initial ?? answers[0]!.message.id;
    return [first, answers.find((item) => item.message.id !== first)!.message.id];
  });
  const items = useMemo(() => (answers.length > 2 ? options(answers) : undefined), [answers]);
  const turns = pair.map((id) => answers.find((turn) => turn.message.id === id)!);
  const [open, setOpen] = useState(true);
  const destination = useRef<string | undefined>(undefined);
  const chosen = useRef<string[] | undefined>(undefined);
  function jump(id: string) {
    destination.current = id;
    setOpen(false);
  }
  function select(replies: Turn[]) {
    if (!selection) return null;
    const ordered = [prompt, ...replies].sort((a, b) => a.number - b.number);
    const scope = { turns: ordered.map((turn) => '#' + turn.number).join(' + ') };
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="ui-control-sm"
        onClick={() => {
          chosen.current = ordered.map((turn) => turn.message.id);
          setOpen(false);
        }}
      >
        {selection.kind === 'review' ? m.conversation_compare_review(scope) : m.conversation_compare_select(scope)}
      </Button>
    );
  }
  const shared = { language, source, jump };
  return (
    <ResponsiveDialog
      open={open}
      title={m.conversation_compare()}
      description={m.conversation_compare_prompt() + ' · ' + label(prompt)}
      closeLabel={m.conversation_close()}
      className="sm:max-w-[min(62rem,calc(100%-3rem))]"
      onOpenChange={setOpen}
      finalFocus={() => (destination.current || chosen.current ? false : trigger)}
      onOpenChangeComplete={(visible) => {
        if (visible) return;
        onClose(destination.current);
        if (chosen.current) selection?.choose(chosen.current);
      }}
    >
      <div className="grid min-w-0 gap-2 wrap-anywhere">
        <ComparedTurn {...shared} turn={prompt} />
        <div className="grid min-w-0 divide-y border-t sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          {turns.map((turn, side) => {
            const { message, speaker } = turn;
            return (
              <section
                key={side}
                aria-label={label(turn)}
                className="grid min-w-0 content-start gap-2 pt-4 pb-2 sm:first:pe-6 sm:last:ps-6"
              >
                {items ? (
                  <ChoiceField
                    aria-label={m.conversation_branch() + ' ' + (side + 1)}
                    value={message.id}
                    onValueChange={(value) =>
                      setPair((current) =>
                        current.includes(value) ? current : current.map((id, i) => (i === side ? value : id)),
                      )
                    }
                    items={items.map((item) => ({ ...item, disabled: item.value === pair[1 - side] }))}
                  />
                ) : (
                  <h3 className="text-base font-semibold">{label(turn)}</h3>
                )}
                {message.generation && (
                  <p className={help}>
                    {message.generation.sourceModelName && speaker + ' · '}
                    {message.generation.provenance === 'imported'
                      ? m.conversation_imported()
                      : m.conversation_declared()}
                  </p>
                )}
                <ComparedTurn key={message.id} {...shared} turn={turn}>
                  {select([turn])}
                </ComparedTurn>
              </section>
            );
          })}
        </div>
        {selection && <div className="border-t pt-3">{select(turns)}</div>}
      </div>
    </ResponsiveDialog>
  );
}
