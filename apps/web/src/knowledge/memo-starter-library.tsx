import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clapperboard,
  ClipboardList,
  PenLine,
  Scale,
  Sun,
  Users,
} from 'lucide-react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { starterCopy, type Starter } from './memo-starter-copy';
import { localStamp, templateBody } from './memo-template';
import { knowledgeControl } from './workspace';

const groups = [
  [
    'everyday',
    [
      ['focus', Sun],
      ['meeting', Users],
      ['project', ClipboardList],
      ['week', CalendarDays],
    ],
  ],
  [
    'creative',
    [
      ['book', BookOpen],
      ['episode', Clapperboard],
      ['sources', Scale],
      ['scene', PenLine],
    ],
  ],
] as const;

type Props = { disabled: boolean; insert: (body: DocumentSnapshot) => boolean };

export function StarterLibrary(props: Props) {
  const [selected, select] = useState<Starter>();
  const trigger = useRef<HTMLButtonElement>(null);
  const copy = starterCopy();
  useLayoutEffect(() => {
    if (!selected) trigger.current?.focus();
  }, [selected]);
  return (
    <div className="@container min-w-0 text-sm [overflow-wrap:anywhere]">
      <div className="space-y-4" hidden={!!selected}>
        {groups.map(([group, items]) => (
          <section key={group}>
            <h3 className="ms-2 mb-1 text-sm font-semibold">{copy[group]}</h3>
            <div className="grid gap-x-2 @lg:grid-cols-2">
              {items.map(([id, Icon]) => {
                const item = copy[id];
                return (
                  <Button
                    key={id}
                    variant="ghost"
                    className="h-auto min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-start whitespace-normal"
                    disabled={props.disabled}
                    onClick={(event) => {
                      trigger.current = event.currentTarget;
                      select(item);
                    }}
                  >
                    <Icon aria-hidden className="mt-0.5 size-4 text-primary" />
                    <span className="min-w-0 grow">
                      <span className="block font-medium">{item.title}</span>
                      <span className="mt-0.5 block text-sm leading-snug font-normal text-muted-foreground">
                        {item.hint}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="mt-0.5 size-4 text-muted-foreground" />
                  </Button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      {selected && <StarterPreview {...props} item={selected} back={() => select(undefined)} />}
    </div>
  );
}

function StarterPreview({ item, back, disabled, insert }: Props & { item: Starter; back: () => void }) {
  const [date] = useState(() => localStamp().slice(0, 10));
  const [include, setInclude] = useState(true);
  const [missed, setMissed] = useState(false);
  const start = useRef<HTMLButtonElement>(null);
  const copy = starterCopy();
  const body = useMemo(
    () =>
      templateBody(
        item.title + ' · ' + date,
        item.fields.map((label) => ({ label, blank: true })),
        include ? item.tasks : [],
      ),
    [item, date, include],
  );
  useLayoutEffect(() => {
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Button variant="ghost" ref={start} className={knowledgeControl + ' scroll-mt-40'} onClick={back}>
          <ArrowLeft aria-hidden />
          {m.notes_transfer_back()}
        </Button>
        <Button className={knowledgeControl} disabled={disabled} onClick={() => setMissed(!insert(body))}>
          {m.notes_week_start()}
        </Button>
      </div>
      {missed && (
        <p role="alert" className="py-2 text-destructive">
          {copy.blocked}
        </p>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 px-2">
        <Checkbox checked={include} disabled={disabled} onCheckedChange={(value) => setInclude(value)} />
        {copy.tasks}
      </label>
      <div className="border-t border-border px-2 pt-3">
        <DocumentBody document={body} />
      </div>
    </div>
  );
}
