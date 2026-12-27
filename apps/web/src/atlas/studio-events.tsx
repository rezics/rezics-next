import { atlasPeriod, compareAtlasEvents, type AtlasEvent, type AtlasSheet } from '@rezics/document/atlas';
import { FormFields } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeft, History, Plus } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { SubjectSelection } from '../templates/fields';
import {
  AtlasKeyField,
  fieldStyle,
  NumberField,
  RemoveItem,
  sheetOptions,
  WindowFields,
  type DefinitionFields,
  type Option,
} from './studio-fields';
import { changeOptional, eventLimit, newEvent } from './studio-model';

export type StudioSelection = {
  sheet?: string | undefined;
  marker?: string | undefined;
  event?: string | undefined;
  returnEvent?: string | undefined;
};

export type ActiveSheet = DefinitionFields & {
  sheet: AtlasSheet;
  active: StudioSelection;
  chronology: () => void;
  returnTo: (event: AtlasEvent) => void;
  select: (next: StudioSelection) => void;
};

export function SheetEvents({
  definition,
  update,
  sheet,
  active,
  select,
  markers,
  chronology,
  returnTo,
}: ActiveSheet & { markers: Option[] }) {
  const { events, sheets } = definition;
  const here = events.filter((event) => event.sheet === sheet.key).sort(compareAtlasEvents);
  const current = here.find((event) => event.key === active.event);
  const period = current && atlasPeriod(new Map(sheets.map((item) => [item.key, item])), sheet, current.marker);
  const previous = events.find((event) => event.key === active.returnEvent);
  const marker = markers.find((marker) => marker.value === active.marker);
  const options =
    current?.marker && !markers.some(({ value }) => value === current.marker)
      ? [{ value: current.marker, label: m.atlas_studio_hidden() }, ...markers]
      : markers;
  function add() {
    const event = newEvent(sheet, definition.initial, marker?.value, sheets);
    update({ ...definition, events: [...events, event] });
    select({ sheet: event.sheet, marker: event.marker, event: event.key });
  }
  function edit(next: AtlasEvent) {
    update({ ...definition, events: events.map((event) => (event.key === next.key ? next : event)) });
  }
  return (
    <section data-studio="event" className="grid min-w-0 gap-3 border-t pt-4">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 className="me-auto font-semibold">
          {m.atlas_studio_sheet_events()} · {here.length}
        </h3>
        <Button
          type="button"
          className="ui-control-sm"
          size="sm"
          variant="outline"
          disabled={events.length >= eventLimit}
          onClick={add}
        >
          <Plus aria-hidden />
          {marker ? m.atlas_studio_at_marker() : m.atlas_studio_add_event()}
        </Button>
      </div>
      {events.length >= eventLimit ? (
        <small role="status">
          {m.geography_events()} · {events.length}/{eventLimit}
        </small>
      ) : null}
      {here.length ? (
        <AtlasKeyField
          label={m.geography_events()}
          value={current?.key}
          empty={m.atlas_studio_select_event()}
          options={here.map((event, i) => ({
            value: event.key,
            label:
              String(i + 1) +
              '. ' +
              (event.at === null ? m.footprint_undated() : Number.isFinite(event.at) ? event.at : '…') +
              ' · ' +
              (event.title.trim() || m.library_collection_title()),
          }))}
          change={(key) =>
            select({ sheet: sheet.key, event: key, marker: here.find((item) => item.key === key)?.marker })
          }
        />
      ) : null}
      {previous && (
        <Button
          type="button"
          variant="ghost"
          className="ui-control h-auto min-w-0 justify-self-start text-start whitespace-normal"
          onClick={() => returnTo(previous)}
        >
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          <span className="min-w-0 wrap-anywhere">{m.atlas_chronology_back({ title: previous.title })}</span>
        </Button>
      )}
      {current ? (
        <div key={current.key} className="grid min-w-0 gap-3">
          <FormFields>
            <label className={fieldStyle}>
              {m.library_collection_title()} *
              <Input
                dir="auto"
                value={current.title}
                aria-required
                aria-invalid={!current.title.trim()}
                maxLength={100}
                onChange={(e) => edit({ ...current, title: e.currentTarget.value })}
              />
            </label>
            <NumberField
              label={definition.calendar || m.atlas_studio_calendar()}
              min={Math.max(current.from ?? definition.start, period?.from ?? definition.start)}
              max={Math.min(current.until ?? definition.end, period?.until ?? definition.end)}
              optional
              placeholder={m.footprint_undated()}
              value={current.at ?? undefined}
              change={(at) => edit({ ...current, at: at ?? null })}
            />
          </FormFields>
          <FormFields>
            <AtlasKeyField
              label={m.atlas_studio_sheet()}
              value={sheet.key}
              options={sheetOptions(sheets)}
              change={(key) => {
                if (!key || key === sheet.key) return;
                edit(changeOptional({ ...current, sheet: key }, 'marker', undefined));
                select({ sheet: key, event: current.key, returnEvent: active.returnEvent });
              }}
            />
            {options.length ? (
              <AtlasKeyField
                label={m.atlas_studio_marker()}
                value={current.marker}
                options={options}
                empty={m.atlas_studio_whole_sheet()}
                change={(marker) => {
                  edit(changeOptional(current, 'marker', marker));
                  select({ ...active, marker });
                }}
              />
            ) : null}
          </FormFields>
          <label className={fieldStyle}>
            {m.atlas_world_event_note()}
            <Textarea
              dir="auto"
              value={current.note ?? ''}
              rows={2}
              maxLength={500}
              onChange={(e) => edit(changeOptional(current, 'note', e.currentTarget.value))}
            />
          </label>
          <fieldset className="grid min-w-0 gap-2 text-sm">
            <legend className="mb-1">{m.home_card_kind_subject()}</legend>
            <SubjectSelection
              ids={current.subjectId ? [current.subjectId] : []}
              limit={1}
              update={(ids) => edit(changeOptional(current, 'subjectId', ids[0]))}
            />
            {current.subjectId && (
              <Button
                type="button"
                variant="outline"
                className="ui-control h-auto max-w-full justify-self-start whitespace-normal"
                aria-haspopup="dialog"
                data-studio="chronology"
                onClick={chronology}
              >
                <History aria-hidden />
                {m.atlas_chronology_title()}
              </Button>
            )}
          </fieldset>
          <WindowFields definition={definition} item={current} change={edit} />
          <div>
            <RemoveItem
              label={m.atlas_studio_remove_event()}
              detail={current.title.trim() || m.atlas_studio_remove_event()}
              remove={() => {
                update({ ...definition, events: events.filter((event) => event !== current) });
                select({ ...active, event: undefined });
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
