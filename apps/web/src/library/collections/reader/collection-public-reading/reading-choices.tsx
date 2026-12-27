import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ChevronRight } from 'lucide-react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { readingDate } from '../../reading-schedule';
import { planLimit, type Deadline } from './reading-plan';

export type Selection = {
  pageHref: string;
  choices: Deadline[];
  onChange: (choices: Deadline[]) => void;
};

export function ReadingChoices({
  pageHref,
  rows,
  choices,
  onChange,
  missing = [],
  window = [],
  disabled = false,
}: Selection & { rows: Deadline[]; missing?: Deadline[]; window?: Deadline[]; disabled?: boolean }) {
  const peers = identityPeers(
    [...rows, ...missing, ...choices, ...window],
    (row) => row.id,
    (row) => [row.title, row.chapter, row.day],
  );
  return (
    <ol className="divide-y border-y">
      {[...missing, ...rows].map((row) => {
        const { id, title, chapter, day } = row;
        const before = choices.find((choice) => choice.id === id);
        const unavailable = missing.includes(row);
        const changed = before && (before.day !== day || before.chapter !== chapter || before.title !== title);
        const date = readingDate(day, getLocale());
        const content = (
          <>
            <time className="text-muted-foreground tabular-nums sm:w-28" dateTime={day}>
              {date}
            </time>
            <span className="col-start-1 min-w-0 sm:col-start-2">
              <span className="block font-semibold">{chapter}</span>
              {title}
            </span>
          </>
        );
        return (
          <li key={id} className="flex items-start gap-x-1 wrap-anywhere">
            <label className="ui-control flex w-11 shrink-0 cursor-pointer items-center justify-center self-stretch">
              <Checkbox
                aria-label={`${chapter} · ${title} · ${date}${peers.has(id) ? ' · ' + id : ''}`}
                checked={!!before}
                disabled={disabled || (!before && choices.length >= planLimit)}
                onCheckedChange={(checked) =>
                  onChange(checked ? [...choices, row] : choices.filter((choice) => choice.id !== id))
                }
              />
            </label>
            <div className="min-w-0 flex-1">
              {unavailable ? (
                <div className="py-3">
                  {content}
                  <p className="mt-1 font-medium text-destructive">{m.collection_plan_missing()}</p>
                </div>
              ) : (
                <a
                  href={collectionSharedMemberAddress(pageHref, id)}
                  className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-3 py-3 hover:bg-accent focus-visible:bg-accent sm:grid-cols-[auto_1fr_auto]"
                >
                  {content}
                  <ChevronRight
                    className="col-start-2 row-span-2 row-start-1 size-4 rtl:rotate-180 sm:col-start-3 sm:row-span-1"
                    aria-hidden
                  />
                </a>
              )}
              {changed && (
                <p className="pb-2 text-muted-foreground">
                  {m.collection_plan_was({
                    value: [
                      readingDate(before.day, getLocale()),
                      before.chapter !== chapter ? before.chapter : '',
                      before.title !== title ? before.title : '',
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  })}
                </p>
              )}
              {peers.has(id) && <ResourceIdentifier value={id} peers={peers.get(id)} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
