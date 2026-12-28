import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import type { PassageKey, PassageRead, PassageResult } from './passage-directory-read';
import { studyReference } from './study-content';
import { passageId, type StudyCard } from './study-deck';
import { useStudyChecks } from './study-selection';

const control = 'h-auto min-h-9 max-w-full py-1 whitespace-normal';
const pageSize = 6;

type Props = {
  cards: StudyCard[];
  held: ReadonlySet<string>;
  busy: boolean;
  locale: Locale;
  date: (time: number) => string;
  request: (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;
  denied: () => void;
  cancel: () => void;
  release: (target?: PassageKey) => void;
};

export function StudyHolds({ cards, held, busy, locale, date, request, denied, cancel, release }: Props) {
  const [page, setPage] = useState(1);
  const { check, status } = useStudyChecks({ locale, request, denied });
  const rows = cards.filter(({ target }) => held.has(passageId(target)));
  const offset = (page - 1) * pageSize;
  const heading = m.study_held({ count: rows.length });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{heading}</h3>
        <Button variant="outline" className={control} onClick={cancel}>
          {m.study_practice_exit()}
        </Button>
      </div>
      <p className="text-muted-foreground">{m.study_hold_scope()}</p>
      {rows.length > 1 && (
        <Button className={control} variant="outline" disabled={busy} onClick={() => release()}>
          {m.study_restore_all({ count: rows.length })}
        </Button>
      )}
      <ul key={page} className="divide-y">
        {rows.slice(offset, offset + pageSize).map((card) => {
          const key = passageId(card.target);
          return (
            <li key={key} className="flex scroll-my-24 flex-wrap items-center gap-2 py-3">
              <div className="min-w-0 flex-[1_1_16rem] space-y-1">
                <p dir="auto" className="text-base font-medium">
                  {card.prompt}
                </p>
                <p className="text-muted-foreground">{studyReference(card.target, cards)}</p>
                <p className="text-muted-foreground">{m.study_hold_due({ date: date(card.due) })}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {check(card, key)}
                <Button size="sm" className={control} disabled={busy} onClick={() => release(card.target)}>
                  {m.study_restore_card()}
                </Button>
              </div>
              {status(key)}
            </li>
          );
        })}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(rows.length / pageSize)}
        onPageChange={setPage}
        labels={{
          navigation: heading,
          previous: m.library_import_previous_page(),
          next: m.library_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
    </>
  );
}
