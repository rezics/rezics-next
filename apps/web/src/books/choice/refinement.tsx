import { previewFacts, type ReadingChoiceScan, type ReadingSelection } from '@rezics/client/reading-choice';
import { readingChanges, type AgentHandoffContext } from '@rezics/operations/agent-handoff';
import { emptyReadingPlan, type ReadingPlan } from '@rezics/operations/reading-choice';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useRef, useState } from 'react';
import { HandoffExchange } from '../../ai/handoff';
import { signalCopy } from '../../library/reading-signals/copy';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { choiceCopy } from './copy';
import { filterSummary } from './criteria';
import { sourceLabel } from './source';

type Props = {
  selection: ReadingSelection;
  scan: ReadingChoiceScan;
  current: () => boolean;
  refine: (next: ReadingPlan) => void;
};
type Field = keyof ReadingPlan;
type Context = Extract<AgentHandoffContext, { kind: 'reading' }>;
const action = 'ui-touch-target h-auto min-h-10 max-w-full whitespace-normal py-2';

function FilterChanges({
  before,
  after,
  accept,
}: {
  before: ReadingPlan;
  after: ReadingPlan;
  accept: (draft: ReadingPlan) => void;
}) {
  const copy = choiceCopy[getLocale()];
  const labels = signalCopy[getLocale()];
  const titles: Record<Field, string> = {
    language: copy.language,
    maxCharacters: copy.max,
    moods: labels.moods,
    pace: labels.pace,
    difficulty: labels.difficulty,
    focus: labels.focus,
    avoid: copy.avoid,
    owned: copy.own,
    purchased: copy.purchased,
    unread: copy.unread,
    unresolved: copy.unsupported,
  };
  const fields = readingChanges(before, after);
  const [include, choose] = useState(fields);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  function describe(plan: ReadingPlan, key: Field) {
    if (key === 'unresolved') return plan.unresolved.join(' · ') || m.ai_handoff_books_none();
    if (key === 'maxCharacters') return plan.maxCharacters?.toLocaleString(getLocale()) ?? copy.any;
    if (key === 'purchased' || key === 'owned' || key === 'unread') return copy[plan[key]];
    return filterSummary({ ...emptyReadingPlan(), [key]: plan[key] }) || copy.any;
  }
  return (
    <div className="grid min-w-0 gap-2">
      <h3 tabIndex={-1} ref={heading} className="font-medium">
        {m.ai_handoff_books_changes()}
      </h3>
      <div className="divide-y">
        {fields.map((key) => (
          <label key={key} className="flex min-w-0 cursor-pointer items-start gap-3 py-3 wrap-anywhere">
            <Checkbox
              className="mt-1"
              checked={include.includes(key)}
              onCheckedChange={(yes) => choose(yes ? [...include, key] : include.filter((field) => field !== key))}
            />
            <span className="grid min-w-0 gap-1">
              <span className="font-medium">{titles[key]}</span>
              <span className="sr-only">
                {m.ai_handoff_books_change({ before: describe(before, key), after: describe(after, key) })}
              </span>
              <span aria-hidden>
                <bdi className="text-muted-foreground">{describe(before, key)}</bdi>
                {' → '}
                <bdi>{describe(after, key)}</bdi>
              </span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-muted-foreground">{m.ai_handoff_books_edit()}</p>
      <Button
        type="button"
        className={action + ' justify-self-start'}
        disabled={!include.length}
        onClick={() => accept({ ...before, ...Object.fromEntries(include.map((field) => [field, after[field]])) })}
      >
        {m.ai_handoff_books_continue()}
      </Button>
    </div>
  );
}

function Ask({ selection, scan, current, refine }: Props) {
  const { plan, source } = selection;
  const { examined, ended, unavailable } = scan;
  const [included, choose] = useState<string[]>([]);
  const [after, review] = useState<ReadingPlan>();
  const [stale, retire] = useState(false);
  const copy = choiceCopy[getLocale()];
  const candidates = [...scan.matches, ...scan.uncertain].flatMap((row) => {
    const facts = previewFacts(row);
    if (!facts) return [];
    const data: Context['selected'][number] = {
      type: row.book.type,
      status: row.missing.length ? 'uncertain' : 'match',
      facts,
    };
    return [{ id: row.book.subjectId, data }];
  });
  const selected = candidates.filter(({ id }) => included.includes(id)).map((row) => row.data);
  const summary = [filterSummary(plan), ...plan.unresolved].filter(Boolean).join(' · ') || copy.any;
  if (stale) return <p role="alert">{m.ai_handoff_books_stale()}</p>;
  if (after)
    return (
      <FilterChanges
        before={plan}
        after={after}
        accept={(draft) => {
          if (current()) refine(draft);
          else retire(true);
        }}
      />
    );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="space-y-1 wrap-anywhere">
        <p className="font-medium">
          {sourceLabel(source.kind)} · {copy.scope} · {examined.toLocaleString(getLocale())}
        </p>
        <p className="text-muted-foreground">{ended ? copy.complete : copy.partial}</p>
        <p>
          {copy.filters} · <bdi>{summary}</bdi>
        </p>
      </div>
      {!!candidates.length && (
        <fieldset className="min-w-0">
          <legend className="font-medium">{m.ai_handoff_books_examples()}</legend>
          <div className="mt-1 max-h-48 divide-y overflow-auto">
            {candidates.map(({ id, data }) => {
              const { title, characterCount, languages } = data.facts;
              const peers = candidates.filter((row) => row.data.facts.title === title).map((row) => row.id);
              return (
                <label key={id} className="ui-touch-target flex min-w-0 cursor-pointer items-start gap-2.5 py-2">
                  <Checkbox
                    className="mt-1"
                    checked={included.includes(id)}
                    onCheckedChange={(yes) =>
                      choose(yes ? [...included, id] : included.filter((value) => value !== id))
                    }
                  />
                  <span className="min-w-0 wrap-anywhere">
                    <bdi>{title}</bdi>
                    <span className="block text-xs text-muted-foreground">
                      {[
                        data.type === 'bf:Instance' ? m.library_books_edition() : m.library_books_work(),
                        languages.join(' / '),
                        characterCount !== null &&
                          m.book_overview_characters({ count: characterCount.toLocaleString(getLocale()) }),
                        data.status === 'uncertain' && copy.unchecked,
                        peers.length > 1 && shortenIdentifier(id, peers),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <HandoffExchange
        context={{ kind: 'reading', source: source.kind, plan, examined, ended, unavailable, selected }}
        current={current}
        onReview={(reply) => {
          if (reply.kind === 'reading') review(reply.plan);
        }}
      />
    </div>
  );
}

export function BookRefinement(props: Props) {
  const [open, show] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next || props.current()) show(next);
      }}
    >
      <DialogTrigger render={<Button type="button" size="sm" variant="outline" className={action} />}>
        {m.ai_handoff_books_refine()}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] min-w-0 gap-3 overflow-y-auto sm:max-w-xl">
        <DialogTitle className="ui-overlay-heading pe-8">{m.ai_handoff_books_title()}</DialogTitle>
        <DialogDescription>{m.ai_handoff_books_disclosure()}</DialogDescription>
        {open && <Ask {...props} />}
      </DialogContent>
    </Dialog>
  );
}
