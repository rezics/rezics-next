import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ListPlus } from 'lucide-react';
import { useState } from 'react';
import { planCopy, PlanOrder, SaveReadingPlan, planLimit, type ReadingStop } from '../../library/reading-plan';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { ChapterPlacement } from './catalogue-chapters';
import { printedChapterPosition } from './chapter-number';
import { shortenIdentifier } from '@rezics/ui/short-identifier';

type Props = {
  id: string;
  context: string;
  locale: Locale;
  label: string;
  viewer: string | null;
  ready: boolean;
  generation: number | string;
};
export function useChapterPlan({ id, context, locale, label, viewer, ready, generation }: Props) {
  const scope = JSON.stringify([id, context, locale, viewer, generation]);
  const [draft, setDraft] = useState<{ scope: string; stops: ReadingStop[] }>();
  const stops = draft?.scope === scope && ready ? draft.stops : undefined;
  const copy = planCopy[locale];
  const change = (next: ReadingStop[]) => setDraft({ scope, stops: next });
  const name = (row: ChapterPlacement) =>
    printedChapterPosition(row.position) !== undefined
      ? m.atlas_reader_chapter({ chapter: row.position! }, { locale })
      : m.book_reader_chapter({}, { locale }) + ' · ' + shortenIdentifier(row.statement);
  return {
    active: !!stops,
    toggle: ready && (
      <Button
        type="button"
        variant={stops ? 'secondary' : 'ghost'}
        className="ui-control-sm"
        size="sm"
        aria-pressed={!!stops}
        onClick={() => (stops ? setDraft(undefined) : change([]))}
      >
        <ListPlus aria-hidden />
        {stops ? m.action_cancel() : copy.pick}
        {stops && ' · ' + stops.length + '/' + planLimit}
      </Button>
    ),
    choice: (row: ChapterPlacement, ordinal?: number) => {
      if (!stops) return null;
      const chosen = stops.some((item) => item.statementId === row.statement);
      const caption = name(row) + (ordinal ? ' · ' + ordinal : '');
      return (
        <label className="ui-touch-target flex shrink-0 cursor-pointer items-center justify-center">
          <Checkbox
            checked={chosen}
            disabled={!chosen && stops.length >= planLimit}
            aria-label={caption}
            onCheckedChange={(checked) => {
              if (checked === true && !chosen && stops.length < planLimit)
                change([
                  ...stops,
                  {
                    chapterId: row.id,
                    holderId: id,
                    statementId: row.statement,
                    label: caption,
                    position: row.position,
                  },
                ]);
              else if (checked === false) change(stops.filter((item) => item.statementId !== row.statement));
            }}
          />
        </label>
      );
    },
    review: !!stops?.length && (
      <section className="min-w-0 space-y-2 border-t px-2 py-3">
        <h4 className="text-base font-semibold">
          {copy.plan} · {stops.length}/{planLimit}
        </h4>
        <PlanOrder
          items={stops}
          change={change}
          render={(item) => <bdi>{item.label}</bdi>}
          name={(item) => item.label}
        />
        <SaveReadingPlan {...{ stops, context, locale, viewer }} title={label + ' · ' + copy.plan} />
      </section>
    ),
  };
}
