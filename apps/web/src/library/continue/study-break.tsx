import { useState, type ReactNode } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { useStudyText } from './reading-sync';
import { studyReference } from './study-content';
import { passageId, pauseDays, type Deck, type Paused } from './study-deck';
import type { Practice } from './study-practice';

export type BreakAction = 'save' | 'discard' | 'resume';
const control = 'h-auto min-h-11 max-w-full py-1 whitespace-normal md:min-h-9';

function Confirm({
  label,
  action,
  children,
  busy,
  proceed,
}: {
  label: string;
  action: string;
  children: ReactNode;
  busy: boolean;
  proceed: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button size="sm" variant="outline" className={control} disabled={busy} />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto" onKeyDown={(event) => event.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle>{action}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">{children}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className={control}>{m.action_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            className={control}
            disabled={busy}
            onClick={() => {
              setOpen(false);
              proceed();
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Summary({ paused, cards, locale }: { paused: Paused; cards: Deck['cards']; locale: Locale }) {
  const sync = useStudyText();
  const { remaining, revisit, removed, total, expires } = paused;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(expires);
  const next = cards.find((card) => passageId(card.target) === (remaining[0] ?? revisit[0]));
  return (
    <span className="grid gap-1">
      <span className="font-medium">
        {m.study_set_practicing({ total, left: remaining.length, later: revisit.length })}
      </span>
      {next && (
        <span>
          <bdi>{next.prompt}</bdi> · {studyReference(next.target, cards)}
        </span>
      )}
      {!!removed && <span>{m.study_break_removed({ count: removed })}</span>}
      <span className="text-muted-foreground">
        {sync?.until.replace('{date}', date) ?? m.study_break_until({ date })}
      </span>
    </span>
  );
}

type Props = {
  deck: Deck;
  practice: Practice | undefined;
  busy: boolean;
  locale: Locale;
  now: number;
  change: (action: BreakAction) => void;
  exit: () => void;
};

export function StudyBreak({ deck, practice, busy, locale, now, change, exit }: Props) {
  const sync = useStudyText();
  const paused = deck.paused && deck.paused.expires > now ? deck.paused : undefined;
  const summary = paused && <Summary paused={paused} cards={deck.cards} locale={locale} />;
  if (!practice) {
    if (!paused) return null;
    return (
      <div className="space-y-2 border-b pb-3">
        <div role="status">{summary}</div>
        <div className="flex flex-wrap gap-2">
          {!!(paused.remaining.length + paused.revisit.length) && (
            <Button size="sm" className={control} disabled={busy} onClick={() => change('resume')}>
              {m.study_break_resume()}
            </Button>
          )}
          <Confirm
            label={m.study_break_discard()}
            action={m.study_break_discard()}
            busy={busy}
            proceed={() => change('discard')}
          >
            {summary}
          </Confirm>
        </div>
      </div>
    );
  }
  const label = m.study_break_pause();
  const scope = sync?.pause.replace('{days}', String(pauseDays)) ?? m.study_break_scope({ days: pauseDays });
  return (
    <>
      <p className="text-muted-foreground">{scope}</p>
      <div className="flex flex-wrap gap-2">
        {paused && !practice.resumed ? (
          <Confirm label={label} action={m.study_break_replace()} busy={busy} proceed={() => change('save')}>
            {summary}
          </Confirm>
        ) : (
          <Button size="sm" variant="outline" className={control} disabled={busy} onClick={() => change('save')}>
            {label}
          </Button>
        )}
        {practice.remaining.length < practice.total || practice.resumed ? (
          <Confirm label={m.study_practice_exit()} action={m.study_break_leave()} busy={busy} proceed={exit}>
            {m.study_break_warning()}
          </Confirm>
        ) : (
          <Button size="sm" variant="outline" className={control} disabled={busy} onClick={exit}>
            {m.study_practice_exit()}
          </Button>
        )}
      </div>
    </>
  );
}
