import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { PassageKey } from './passage-directory-read';
import { passageId, type StudyCard } from './study-deck';

export function StudyNavigation({
  cards,
  current,
  busy,
  review,
  now,
  date,
}: {
  cards: StudyCard[];
  current: StudyCard;
  busy: boolean;
  review: (target?: PassageKey) => void;
  now: number;
  date: (time: number) => string;
}) {
  const label = m.study_find();
  const ids = cards.map((item) => item.target.id);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => review(cards[(cards.indexOf(current) + 1) % cards.length]!.target)}
      >
        {m.study_skip()}
      </Button>
      {current !== cards[0] && cards[0]!.due <= now && (
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => review()}>
          {m.study_first()}
        </Button>
      )}
      <Combobox
        items={cards}
        disabled={busy}
        value={null}
        itemToStringLabel={(item: StudyCard) => item.prompt}
        onValueChange={(item: StudyCard | null) => {
          if (item) review(item.target);
        }}
      >
        <ComboboxInput aria-label={label} placeholder={label} className="min-w-0 flex-[1_1_12rem] bg-background" />
        <ComboboxContent>
          <ComboboxEmpty>{m.search_no_results()}</ComboboxEmpty>
          <ComboboxList aria-label={label}>
            {(item: StudyCard) => (
              <ComboboxItem key={passageId(item.target)} value={item}>
                <span className="grid min-w-0 gap-1 wrap-anywhere">
                  <bdi>{item.prompt}</bdi>
                  <span className="text-xs text-muted-foreground">
                    {item.due <= now ? m.study_due() : m.study_next({ date: date(item.due) })}
                    {' · '}
                    <bdi>{shortenIdentifier(item.target.id, ids)}</bdi>
                  </span>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
