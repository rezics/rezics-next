import { useState, type ReactNode } from 'react';
import { Check, SquarePen, X } from 'lucide-react';
import { allows, variantDefinition, type Condition, type Passage, type TrialAddress } from '@rezics/narrata';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { authorCopy } from './narrata-author-copy';
import { trialCopy } from './narrata-trial-copy';
import type { TrialPlay } from './narrata-trial-session';

function excerpt(text: string) {
  return text.length > 100 ? text.slice(0, 100) + '…' : text;
}

function RuleDetails({ label, count, children }: { label: string; count: number; children: () => ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  if (count <= 3) return children();
  return (
    <NativeDisclosure label={label + ' · ' + count} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      {expanded && <div className="grid min-w-0 gap-1">{children()}</div>}
    </NativeDisclosure>
  );
}

export function PassageReason({
  play,
  view,
  pending,
  state,
  describe,
  jump,
}: {
  play: TrialPlay;
  view: Passage;
  pending: boolean;
  state: ReadonlyMap<string, number>;
  describe: (condition: Condition) => string;
  jump: (address: TrialAddress) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState<string>();
  const { chapter, row } = play.frame;
  const { locale } = play.book.binding;
  const copy = trialCopy(locale);
  const words = authorCopy[locale];
  const current = play.visits.at(-1)!;
  const point = current.position.point;
  const groups = chapter.variants.filter((group) => group.point === point);
  if (current.ended || !groups.length) return null;

  const { variant } = groups.find((group) => group.variant.variantId === selected) ?? groups[0]!;
  const { variantId, alternatives } = variant;
  const address = { occurrenceId: row.occurrenceId, variantId };
  // The interpreter keeps one displayed block per source block, even for multi-line alternatives.
  const from = point === 0 ? 0 : chapter.offsets[point - 1]! + 1;
  const visible = open && !pending;
  const paragraphs =
    visible && groups.length > 1
      ? view.blocks.filter((_, index) => chapter.blocks[from + index]?.attrs?.definition === variantDefinition)
      : [];
  const matches = visible ? alternatives.map(({ when }) => allows(when, state)) : [];
  const first = matches.indexOf(true);
  return (
    <NativeDisclosure hidden={pending} label={copy.whyPassage} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {visible && (
        <div className="grid min-w-0 gap-3">
          {groups.length > 1 && (
            <ChoiceField
              label={words.variant}
              value={variantId}
              onValueChange={select}
              wrap
              items={groups.map((group, index) => ({
                value: group.variant.variantId,
                lang: row.language ?? undefined,
                label: index + 1 + ' · ' + excerpt(paragraphs[index]?.content?.[0]?.text ?? words.variant),
              }))}
            />
          )}
          {first === -1 && (
            <Button
              className="ui-control h-auto w-fit max-w-full whitespace-normal text-start"
              type="button"
              variant="outline"
              onClick={() => jump(address)}
            >
              <SquarePen aria-hidden />
              {copy.defaultShown}
              <span className="sr-only">{copy.source}</span>
            </Button>
          )}
          <ol className="grid min-w-0 gap-3">
            {alternatives.map(({ id, text, when }, index) => (
              <li key={id} className="grid min-w-0 gap-1 border-s-2 ps-3">
                <p className="font-medium">
                  {words.alternative} {index + 1} ·{' '}
                  {first === index ? copy.firstMatch : matches[index] ? copy.alsoMatches : copy.ruleUnmet}
                </p>
                <p className="text-muted-foreground" lang={row.language ?? undefined} dir="auto">
                  {excerpt(text)}
                </p>
                <RuleDetails label={words.when} count={when.length}>
                  {() =>
                    when.map((condition, ruleRow) => {
                      const met = allows([condition], state);
                      const Icon = met ? Check : X;
                      return (
                        <button
                          key={ruleRow}
                          type="button"
                          className="ui-touch-target flex min-w-0 items-center gap-2 rounded text-start tabular-nums hover:underline focus-visible:outline-offset-2"
                          title={copy.source}
                          onClick={() =>
                            jump({ ...address, alternativeId: id, ruleGroup: 'when', ruleRow, rulePart: 'value' })
                          }
                        >
                          <Icon aria-hidden className="size-4 shrink-0" />
                          <span className="sr-only">
                            {copy.source} · {words.alternative} {index + 1} · {met ? copy.ruleMet : copy.ruleUnmet}
                          </span>
                          <bdi className="min-w-0 wrap-anywhere">{describe(condition)}</bdi>
                          <SquarePen aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                        </button>
                      );
                    })
                  }
                </RuleDetails>
              </li>
            ))}
          </ol>
        </div>
      )}
    </NativeDisclosure>
  );
}
