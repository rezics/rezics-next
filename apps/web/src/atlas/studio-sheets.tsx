import { useState } from 'react';
import type { MapMarker } from '@rezics/document';
import type { AtlasBinding, AtlasSheet } from '@rezics/document/atlas';
import { FormFields } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowDown, ArrowUp, ExternalLink } from 'lucide-react';
import { PreviewImages } from '../editor/preview-images';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { MapCanvas } from '../threads/subject-boards/map-canvas';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { useAtlasSource } from './sources';
import { SheetEvents, type ActiveSheet } from './studio-events';
import { ChoiceField, fieldStyle, RemoveItem, sheetOptions, WindowFields } from './studio-fields';
import {
  availableTargets,
  changeOptional,
  moveSheet,
  parentChoices,
  removeSheet,
  replaceSource,
  targetPattern,
  updateBinding,
} from './studio-model';
import { PickSheets } from './studio-sources';

function TargetPicker({
  binding,
  sheets,
  edit,
}: {
  binding: AtlasBinding;
  sheets: AtlasSheet[];
  edit: (binding: AtlasBinding) => void;
}) {
  const [query, search] = useState('');
  const targets = availableTargets(sheets, binding);
  const matches = targets.filter((value) => value.toLowerCase().includes(query.trim().toLowerCase()));
  const target = binding.target ?? '';
  const valid = !target.trim() || targetPattern.test(target.trim());
  return (
    <div className="grid min-w-0 gap-1">
      <label className={fieldStyle}>
        {m.atlas_studio_target()}
        <Input
          dir="ltr"
          maxLength={64}
          autoCapitalize="off"
          spellCheck={false}
          value={target}
          aria-invalid={!valid}
          onChange={(e) => edit(changeOptional(binding, 'target', e.currentTarget.value))}
        />
        <small className="text-muted-foreground">{m.atlas_studio_share()}</small>
        {!valid ? <small className="text-destructive">{m.atlas_studio_bad_target()}</small> : null}
      </label>
      {targets.length ? (
        <NativeDisclosure label={m.atlas_studio_reuse()}>
          <div className="grid min-w-0 gap-2">
            {targets.length > 12 ? (
              <Input
                dir="ltr"
                type="search"
                maxLength={64}
                aria-label={m.search_label()}
                placeholder={m.search_label()}
                value={query}
                onChange={(e) => search(e.currentTarget.value)}
              />
            ) : null}
            <div className="flex min-w-0 flex-wrap gap-1">
              {matches.slice(0, 12).map((value) => (
                <Button
                  key={value}
                  type="button"
                  className="ui-control-sm"
                  size="sm"
                  variant="secondary"
                  aria-pressed={value === target}
                  onClick={() => edit({ ...binding, target: value })}
                >
                  {value}
                </Button>
              ))}
              <small className="self-center tabular-nums">
                {Math.min(matches.length, 12)}/{matches.length}
              </small>
            </div>
          </div>
        </NativeDisclosure>
      ) : null}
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
        <ChoiceField
          label={m.atlas_studio_portal()}
          value={binding.to}
          empty={m.book_reader_display_none()}
          options={destinations}
          change={(to) => edit(changeOptional(binding, 'to', to))}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{m.atlas_studio_portal_help()}</p>
      )}
      <TargetPicker binding={binding} sheets={definition.sheets} edit={edit} />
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
      choose={(source) => {
        const key = crypto.randomUUID();
        update(replaceSource(definition, sheet, source, key));
        select({ sheet: key });
      }}
    />
  );
}

function SheetDrawing({ result, ...props }: ActiveSheet & { result: ReturnType<typeof useAtlasSource> }) {
  const { sheet, active, select } = props;
  const [revealed, reveal] = useState(false);
  const data = result.status === 'unavailable' ? null : result.data;
  const map = data?.map;
  const layers = new Map(map?.layers.map((layer) => [layer.key, layer]));
  const markers = map?.markers.filter((marker) => revealed || !layers.get(marker.layer)?.spoiler) ?? [];
  const records = usePreviews(
    markers.flatMap((marker) => (marker.subjectId && !marker.label?.trim() ? [marker.subjectId] : [])),
  );
  const label = (marker: MapMarker) =>
    marker.label?.trim() ||
    records.get(marker.subjectId)?.title ||
    (records.get(marker.subjectId) === undefined ? m.candidate_loading() : m.footprint_unknown_subject());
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
  const selected = markers.find((marker) => marker.key === active.marker);
  const choose = (marker: string | undefined) => select({ ...active, marker });
  return (
    <>
      {map && data ? (
        <div className="grid min-w-0 gap-3" data-studio="marker">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <a
              className="inline-flex min-w-0 items-center gap-2 text-sm underline underline-offset-4"
              target="_blank"
              rel="noopener"
              href={exactRevisionHref(sheet.source, getLocale())}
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
                <ChoiceField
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
  const { definition, sheet, select, update } = props;
  const { sheets } = definition;
  const index = sheets.indexOf(sheet);
  const options = sheetOptions(sheets);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-end gap-1">
        <div className="min-w-0 flex-1 basis-48">
          <ChoiceField
            label={m.atlas_studio_sheet()}
            options={options}
            value={sheet.key}
            change={(key) => select({ sheet: key })}
          />
        </div>
        {([-1, 1] as const).map((offset) => {
          const label = offset < 0 ? m.library_member_move_up() : m.library_member_move_down();
          const next = moveSheet(sheets, index, offset);
          return (
            <Button
              key={offset}
              type="button"
              size="icon"
              variant="ghost"
              className="ui-touch-target"
              title={label}
              aria-label={label}
              disabled={next === sheets}
              onClick={() => update({ ...definition, sheets: next })}
            >
              {offset < 0 ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
            </Button>
          );
        })}
      </div>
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
            <ChoiceField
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
