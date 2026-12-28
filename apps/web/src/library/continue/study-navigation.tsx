import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@rezics/ui/shadcn/combobox';
import { Button } from '@rezics/ui/shadcn/button';
import { studyReference } from './study-content';
import { m } from '../../paraglide/messages.js';
import type { PassageKey } from './passage-directory-read';
import { passageId, type StudyCard } from './study-deck';

export function StudyNavigation({
  cards,
  queue,
  current,
  busy,
  review,
  now,
  date,
}: {
  cards: StudyCard[];
  queue: StudyCard[];
  current: StudyCard;
  busy: boolean;
  review: (target?: PassageKey) => void;
  now: number;
  date: (time: number) => string;
}) {
  const label = m.study_find();
  const available = new Set(queue);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {queue.length > 1 && available.has(current) && (
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => review(queue[(queue.indexOf(current) + 1) % queue.length]!.target)}
        >
          {m.study_skip()}
        </Button>
      )}
      {queue[0] && current !== queue[0] && queue[0].due <= now && available.has(current) && (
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
                    {!available.has(item) && <>{m.study_hold_label()} · </>}
                    {item.due <= now ? m.study_due() : m.study_next({ date: date(item.due) })}
                    {' · '}
                    <bdi>{studyReference(item.target, cards)}</bdi>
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
