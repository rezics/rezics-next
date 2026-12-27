import type { AtlasDefinition } from '@rezics/document/atlas';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { ChevronsUpDown, ListTree } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { EventLink } from './reader-navigation';
import type { StudioSelection } from './studio-events';
import { studioEvents } from './studio-chronology';
import { eventLabel, sheetOptions } from './studio-fields';
import { eventLimit, sheetLimit } from './studio-model';

type Outline = {
  definition: AtlasDefinition;
  active: StudioSelection;
  select: (selection: StudioSelection) => void;
};

function Results({ definition, active, select, query, timeline }: Outline & { query: string; timeline: boolean }) {
  const names = new Map(sheetOptions(definition.sheets).map((item) => [item.value, item.label]));
  const sheets = new Map(definition.sheets.map((item) => [item.key, item]));
  const matches = (parts: unknown[]) => parts.join(' ').normalize('NFKC').toLowerCase().includes(query);
  const places = definition.sheets.filter((sheet) =>
    matches([names.get(sheet.key), sheet.parent && names.get(sheet.parent), sheet.branch]),
  );
  const counts = Map.groupBy(definition.events, (event) => event.sheet);
  const events = studioEvents(definition.events).filter(({ event }) =>
    matches([event.title, event.note, event.at ?? m.footprint_undated(), event.branch, names.get(event.sheet)]),
  );
  const count = timeline ? events.length : places.length;
  const { start, controls } = usePage(count);
  if (!count)
    return (
      <p role="status" className="py-4 text-sm text-muted-foreground">
        {m.atlas_reader_no_results()}
      </p>
    );
  return (
    <div className="grid min-w-0 gap-2">
      {controls}
      <div key={start} className="grid max-h-[46dvh] min-w-0 gap-1 overflow-y-auto overscroll-contain">
        {timeline
          ? events
              .slice(start, start + pageSize)
              .map(({ event, number }) => (
                <EventLink
                  key={event.key}
                  event={event}
                  sheet={sheets.get(event.sheet)}
                  author={{ label: eventLabel({ event, number }), sheet: names.get(event.sheet)! }}
                  active={event.key === active.event}
                  onOpen={(item) => select({ sheet: item.sheet, marker: item.marker, event: item.key })}
                />
              ))
          : places.slice(start, start + pageSize).map((sheet) => (
              <Button
                key={sheet.key}
                type="button"
                className="ui-control h-auto min-w-0 justify-start rounded-lg px-2 py-2 text-start whitespace-normal"
                variant={active.sheet === sheet.key ? 'secondary' : 'ghost'}
                aria-current={active.sheet === sheet.key ? 'step' : undefined}
                onClick={() => select({ sheet: sheet.key })}
              >
                <span className="min-w-0 wrap-anywhere">
                  <bdi>{names.get(sheet.key)}</bdi>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {[
                      sheet.parent && names.get(sheet.parent),
                      sheet.branch,
                      m.geography_events() + ' · ' + (counts.get(sheet.key)?.length ?? 0),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </Button>
            ))}
      </div>
    </div>
  );
}

function Index(props: Outline) {
  const [search, type] = useState('');
  const query = search.trim().normalize('NFKC').toLowerCase();
  return (
    <div className="grid min-w-0 gap-2">
      <Input
        type="search"
        value={search}
        aria-label={m.atlas_reader_search()}
        placeholder={m.atlas_reader_search()}
        onChange={(event) => type(event.currentTarget.value)}
      />
      <Tabs defaultValue={props.active.event ? 'events' : 'sheets'} className="min-w-0">
        <TabsList aria-label={m.atlas_world_outline()} className="w-full group-data-horizontal/tabs:h-auto">
          <TabsTrigger className="ui-control" value="sheets">
            {m.atlas_studio_sheets()} · {props.definition.sheets.length}/{sheetLimit}
          </TabsTrigger>
          <TabsTrigger className="ui-control" value="events">
            {m.geography_events()} · {props.definition.events.length}/{eventLimit}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="sheets">
          <Results key={query} {...props} timeline={false} query={query} />
        </TabsContent>
        <TabsContent value="events">
          <Results key={query} {...props} timeline query={query} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function StudioOutline({
  fields,
  definition,
  active,
  select,
}: Outline & { fields: RefObject<HTMLFieldSetElement | null> }) {
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const jump = useRef(false);
  const destination = () =>
    (jump.current && fields.current?.querySelector<HTMLInputElement>('[data-studio="event"] input[aria-required]')) ||
    trigger.current;
  const sheet = sheetOptions(definition.sheets).find((item) => item.value === active.sheet);
  const event = studioEvents(definition.events).find((row) => row.event.key === active.event);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="ui-control h-auto w-full min-w-0 justify-start gap-3 rounded-xl py-2 text-start whitespace-normal"
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          jump.current = false;
          show(true);
        }}
      >
        <ListTree aria-hidden />
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="block text-xs font-normal text-muted-foreground">{m.atlas_world_outline()}</span>
          <bdi>{sheet?.label}</bdi>
          {event ? (
            <>
              {' '}
              · <bdi>{eventLabel(event)}</bdi>
            </>
          ) : null}
        </span>
        <ChevronsUpDown aria-hidden />
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={show}
        title={m.atlas_world_outline()}
        description={definition.calendar}
        closeLabel={m.post_sections_close()}
        finalFocus={() => destination() ?? false}
        onOpenChangeComplete={(visible) => {
          // The dialog also resolves finalFocus on subsequent pointer focus. Never scroll during that lookup.
          if (!visible && jump.current) destination()?.scrollIntoView({ block: 'center' });
        }}
      >
        {open ? (
          <Index
            definition={definition}
            active={active}
            select={(next) => {
              jump.current = !!next.event;
              select(next);
              show(false);
            }}
          />
        ) : null}
      </ResponsiveDialog>
    </>
  );
}
