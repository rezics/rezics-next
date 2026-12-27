import { useRef, useState } from 'react';
import type { MapMarker, SubjectMap } from '@rezics/document';
import type { AtlasBinding, AtlasSheet } from '@rezics/document/atlas';
import { FormFields } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react';
import { PreviewImages } from '../editor/preview-images';
import { m } from '../paraglide/messages.js';
import { MapCanvas } from '../threads/subject-boards/map-canvas';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { sheetPath } from './reader-model';
import { sourceHref, useAtlasSource } from './sources';
import { SheetEvents, type ActiveSheet } from './studio-events';
import { AtlasKeyField, fieldStyle, RemoveItem, sheetOptions, WindowFields } from './studio-fields';
import {
  shareMarkers,
  changeOptional,
  moveSheet,
  parentChoices,
  removeSheet,
  replaceSource,
  updateBinding,
} from './studio-model';
import { PickSheets } from './studio-sources';

function useMarkerChoices(sheet: AtlasSheet, map: SubjectMap | undefined, revealed: boolean) {
  const layers = new Map(map?.layers.map((layer) => [layer.key, layer]));
  const markers = map?.markers.filter((marker) => revealed || !layers.get(marker.layer)?.spoiler) ?? [];
  const records = usePreviews(
    markers.flatMap((marker) => (marker.subjectId && !marker.label?.trim() ? [marker.subjectId] : [])),
  );
  const label = (marker: MapMarker) =>
    marker.label?.trim() ||
    records.get(marker.subjectId)?.title ||
    (marker.subjectId && records.get(marker.subjectId) === undefined
      ? m.candidate_loading()
      : m.footprint_unknown_subject());
  const bound = new Set(sheet.bindings.map((binding) => binding.marker));
  const choices = markers.map((marker, i) => ({
    value: marker.key,
    label:
      String(i + 1) +
      '. ' +
      label(marker) +
      ' · ' +
      layers.get(marker.layer)?.label +
      (bound.has(marker.key) ? ' ✓' : ''),
  }));
  return { markers, choices, records, label };
}

function OtherMarker({
  sheet,
  exclude,
  target,
  link,
}: {
  target: string | undefined;
  sheet: AtlasSheet;
  exclude: string | undefined;
  link: (marker: string) => void;
}) {
  const result = useAtlasSource(sheet.source);
  const map = result.status === 'ready' ? result.data?.map : undefined;
  const [revealed, reveal] = useState(false);
  const [selected, choose] = useState<string>();
  const { choices, records, markers } = useMarkerChoices(sheet, map, revealed);
  const linked = new Set(sheet.bindings.filter((item) => target && item.target === target).map((item) => item.marker));
  const options = choices
    .filter((item) => item.value !== exclude)
    .map((item) =>
      linked.has(item.value) ? { ...item, label: item.label + ' · ' + m.atlas_studio_already_linked() } : item,
    );
  const active = options.find((item) => item.value === selected);
  if (result.status === 'error' || result.status === 'unavailable')
    return (
      <div className="space-y-2">
        <p role="alert">{m.atlas_studio_missing_map()}</p>
        <Button type="button" className="ui-control" variant="outline" onClick={result.retry}>
          {m.board_directory_retry()}
        </Button>
      </div>
    );
  if (!map) return <p role="status">{m.candidate_loading()}</p>;
  return (
    <>
      {map.layers.some((layer) => layer.spoiler) && (
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <Checkbox checked={revealed} onCheckedChange={reveal} />
          {m.atlas_studio_show_spoilers()}
        </label>
      )}
      {options.length ? (
        <AtlasKeyField
          label={m.atlas_studio_other_marker()}
          value={active?.value}
          options={options}
          empty={m.atlas_studio_select_marker()}
          change={choose}
        />
      ) : (
        <p role="status">{m.atlas_studio_no_other_marker()}</p>
      )}
      {markers.some((marker) => marker.subjectId && records.error(marker.subjectId)) && (
        <Button type="button" className="ui-control" variant="outline" onClick={records.retry}>
          {m.board_directory_retry()}
        </Button>
      )}
      {active && !linked.has(active.value) && (
        <Button type="button" className="ui-control justify-self-start" onClick={() => link(active.value)}>
          {m.atlas_studio_link_markers()}
        </Button>
      )}
    </>
  );
}

function TargetPicker({
  binding,
  sheet,
  definition,
  update,
  edit,
}: Pick<ActiveSheet, 'sheet' | 'definition' | 'update'> & {
  binding: AtlasBinding;
  edit: (binding: AtlasBinding) => void;
}) {
  const sheets = definition.sheets;
  const summary = useRef<HTMLParagraphElement>(null);
  const [otherKey, setOther] = useState<string>();
  const [open, toggle] = useState(false);
  const other = sheets.find((item) => item.key === otherKey);
  const group = binding.target
    ? sheets.flatMap((item) =>
        item.bindings.filter((mark) => mark.target === binding.target && mark !== binding).map(() => item.key),
      )
    : [];
  const options = sheetOptions(sheets);
  const names = options.filter((item) => group.includes(item.value)).map((item) => item.label);
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <p className="font-medium">{m.atlas_studio_target()}</p>
      <p ref={summary} tabIndex={-1} role="status" className="wrap-anywhere text-muted-foreground">
        {names.length ? m.atlas_studio_shared({ sheets: names.join(' · ') }) : m.atlas_studio_separate()}
      </p>
      {binding.target && (
        <Button
          variant="link"
          type="button"
          className="ui-control-sm justify-self-start p-0"
          onClick={() => {
            edit(changeOptional(binding, 'target', undefined));
            summary.current?.focus();
          }}
        >
          {m.atlas_studio_unlink()}
        </Button>
      )}
      <NativeDisclosure
        open={open}
        onToggle={(event) => toggle(event.currentTarget.open)}
        label={m.atlas_studio_reuse()}
      >
        {open && (
          <div className="grid min-w-0 gap-2 py-1">
            <p className="text-muted-foreground">{m.atlas_studio_share()}</p>
            <AtlasKeyField
              label={m.atlas_studio_sheet()}
              value={other?.key}
              options={options}
              empty={m.book_reader_display_none()}
              change={setOther}
            />
            {other && (
              <OtherMarker
                key={other.key}
                target={binding.target}
                sheet={other}
                exclude={other === sheet ? binding.marker : undefined}
                link={(marker) => {
                  update({
                    ...definition,
                    sheets: shareMarkers(
                      sheets,
                      { sheet: sheet.key, marker: binding.marker },
                      { sheet: other.key, marker },
                    ),
                  });
                  toggle(false);
                  summary.current?.focus();
                  setOther(undefined);
                }}
              />
            )}
          </div>
        )}
      </NativeDisclosure>
    </div>
  );
}

function MarkerRules({ definition, sheet, update, marker }: ActiveSheet & { marker: string }) {
  const current = sheet.bindings.find((binding) => binding.marker === marker);
  const binding: AtlasBinding = current ?? { marker };
  function edit(next: AtlasBinding) {
    update({
      ...definition,
      sheets: definition.sheets.map((item) => (item === sheet ? updateBinding(sheet, next) : item)),
    });
  }
  const destinations = sheetOptions(definition.sheets).filter((item) => item.value !== sheet.key);
  return (
    <div className="grid min-w-0 gap-3">
      {destinations.length ? (
        <AtlasKeyField
          label={m.atlas_studio_portal()}
          value={binding.to}
          empty={m.book_reader_display_none()}
          options={destinations}
          change={(to) => edit(changeOptional(binding, 'to', to))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{m.atlas_studio_portal_help()}</p>
      )}
      <TargetPicker binding={binding} sheet={sheet} definition={definition} update={update} edit={edit} />
      <WindowFields definition={definition} item={binding} change={edit} />
      {current ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ui-control-sm justify-self-start"
          onClick={() => edit({ marker })}
        >
          {m.atlas_studio_reset_marker()}
        </Button>
      ) : null}
    </div>
  );
}

function ReplaceMap({ definition, sheet, update, select }: ActiveSheet) {
  return (
    <PickSheets
      sheets={definition.sheets}
      replace={sheet.source}
      choose={(source, marker) => {
        const key = crypto.randomUUID();
        update(replaceSource(definition, sheet, source, key));
        select({ sheet: key, marker });
      }}
    />
  );
}

function SheetDrawing({ result, ...props }: ActiveSheet & { result: ReturnType<typeof useAtlasSource> }) {
  const { sheet, active, select } = props;
  const [revealed, reveal] = useState(false);
  const data = result.status === 'unavailable' ? null : result.data;
  const map = data?.map;
  const { markers, choices, records, label } = useMarkerChoices(sheet, map, revealed);
  const selected = markers.find((marker) => marker.key === active.marker);
  const choose = (marker: string | undefined) => select({ sheet: sheet.key, marker });
  const event = active.event ? props.definition.events.find((item) => item.key === active.event) : undefined;
  const path = sheetPath(new Map(props.definition.sheets.map((item) => [item.key, item])), sheet.key);
  return (
    <>
      {map && data ? (
        <div className="grid min-w-0 gap-3" data-studio="marker">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <a
              className="inline-flex min-w-0 items-center gap-2 text-sm underline underline-offset-4"
              target="_blank"
              rel="noopener noreferrer"
              href={sourceHref(data, path, selected?.key, event)}
            >
              <bdi className="min-w-0 wrap-anywhere">{map.title}</bdi>
              <ExternalLink aria-hidden className="size-4 shrink-0" />
            </a>
            {map.layers.some((layer) => layer.spoiler) ? (
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <Checkbox checked={revealed} onCheckedChange={reveal} />
                {m.atlas_studio_show_spoilers()}
              </label>
            ) : null}
          </div>
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,1fr)]">
            <PreviewImages.Provider value={(id) => (id === map.upload && data.image?.id === id ? data.image : null)}>
              <MapCanvas map={{ ...map, markers }} selected={selected?.key ?? null} onSelect={choose} label={label} />
            </PreviewImages.Provider>
            <div className="grid min-w-0 gap-3">
              {choices.length ? (
                <AtlasKeyField
                  label={m.atlas_studio_marker()}
                  value={selected?.key}
                  options={choices}
                  change={choose}
                  empty={m.atlas_studio_select_marker()}
                />
              ) : (
                <p className="text-muted-foreground">{m.subject_map_no_layers()}</p>
              )}
              {markers.some((marker) => marker.subjectId && records.error(marker.subjectId)) ? (
                <Button className="ui-control" type="button" variant="outline" onClick={records.retry}>
                  {m.board_directory_retry()}
                </Button>
              ) : null}
              {selected ? (
                <MarkerRules {...props} key={selected.key} marker={selected.key} />
              ) : (
                <p className="text-sm text-muted-foreground">{m.atlas_studio_markers_help()}</p>
              )}
            </div>
          </div>
        </div>
      ) : result.status === 'loading' || result.status === 'idle' ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted p-3">
          <p role="alert">{m.atlas_studio_missing_map()}</p>
          <Button className="ui-control" type="button" variant="outline" onClick={result.retry}>
            {m.board_directory_retry()}
          </Button>
          <ReplaceMap {...props} />
        </div>
      )}
      <SheetEvents {...props} markers={choices} />
    </>
  );
}

export function SheetEditor(props: ActiveSheet) {
  const result = useAtlasSource(props.sheet.source);
  const missing = result.status === 'unavailable' || (result.status === 'error' && !result.data);
  const { sheet } = props;
  return (
    <div className="grid min-w-0 gap-3">
      <SheetSettings missing={missing} key={'settings-' + sheet.key} {...props} />
      <SheetDrawing result={result} key={sheet.key} {...props} />
    </div>
  );
}

function SheetSettings({ missing, ...props }: ActiveSheet & { missing: boolean }) {
  const { definition, sheet, select, update } = props;
  const { sheets } = definition;
  const index = sheets.indexOf(sheet);
  const [initiallyOpen] = useState(() => !sheet.title.trim());
  const options = sheetOptions(sheets);
  const parents = new Set(parentChoices(sheets, sheet).map((item) => item.key));
  function edit(next: AtlasSheet) {
    update({ ...definition, sheets: sheets.map((item) => (item === sheet ? next : item)) });
  }
  return (
    <NativeDisclosure data-studio="sheet" label={m.atlas_studio_sheet_settings()} open={initiallyOpen}>
      <div className="grid min-w-0 gap-3">
        <label className={fieldStyle}>
          {m.atlas_studio_sheet_title()} *
          <Input
            dir="auto"
            maxLength={100}
            value={sheet.title}
            aria-required
            aria-invalid={!sheet.title.trim()}
            onChange={(e) => edit({ ...sheet, title: e.currentTarget.value })}
          />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {([-1, 1] as const).map((offset) => {
            const label = offset < 0 ? m.library_member_move_up() : m.library_member_move_down();
            const next = moveSheet(sheets, index, offset);
            return (
              <Button
                key={offset}
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control-sm"
                title={label}
                aria-label={label}
                disabled={next === sheets}
                onClick={() => update({ ...definition, sheets: next })}
              >
                {offset < 0 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                {label}
              </Button>
            );
          })}
        </div>
        <FormFields>
          <label className={fieldStyle}>
            {m.atlas_studio_floor()}
            <Input
              dir="auto"
              value={sheet.floor ?? ''}
              maxLength={100}
              onChange={(e) => edit(changeOptional(sheet, 'floor', e.currentTarget.value))}
            />
          </label>
          {index ? (
            <AtlasKeyField
              label={m.atlas_studio_parent()}
              options={options.filter((option) => parents.has(option.value))}
              value={sheet.parent}
              empty={m.atlas_studio_root()}
              change={(parent) => edit(changeOptional(sheet, 'parent', parent))}
            />
          ) : (
            <p className="self-center text-sm text-muted-foreground">{m.atlas_studio_root_help()}</p>
          )}
        </FormFields>
        <WindowFields item={sheet} definition={definition} change={edit} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          {!missing ? <ReplaceMap {...props} /> : null}
          <RemoveItem
            label={m.atlas_studio_remove_sheet()}
            detail={m.atlas_studio_remove_help()}
            remove={() => {
              const next = removeSheet(definition, sheet);
              update(next);
              select({ sheet: (next.sheets[index] ?? next.sheets.at(-1))?.key });
            }}
          />
        </div>
      </div>
    </NativeDisclosure>
  );
}
