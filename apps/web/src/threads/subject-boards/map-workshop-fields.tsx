import { useId } from 'react';
import { mapExtent, mapLayerIcons, mapLayerLimit, type MapLayer, type MapMarker } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Crosshair, Plus, Trash2, X } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { MapSymbol } from './map-canvas';
import {
  addLayer,
  canAppend,
  editMarker,
  nextPoint,
  placePoint,
  removeLayer,
  selectMarker,
  type MapDraft,
} from './map-workshop-model';
import { PickSubject } from './picker';
import { actionSize } from './settings';

type Fields = { draft: MapDraft; change: (next: MapDraft, field?: string) => void };

function LayerField({ draft, change, marker }: Fields & { marker: MapMarker | undefined }) {
  const id = useId();
  const { map, layer } = draft;
  const choices = map.layers.map((item, index) => ({
    value: item.key,
    label: item.label.trim() || m.subject_map_edit_layer_number({ number: index + 1 }),
  }));
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id}>{marker ? m.subject_map_edit_layer() : m.subject_map_edit_destination()}</FieldLabel>
      <Select
        value={layer}
        items={choices}
        onValueChange={(key) => {
          if (key && key !== layer)
            change(marker ? editMarker(draft, { ...marker, layer: key }) : { ...draft, layer: key });
        }}
      >
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue className="truncate" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {choices.map((choice, index) => {
              const option = map.layers[index]!;
              return (
                <SelectItem key={choice.value} value={choice.value}>
                  <span className="flex min-w-0 items-center gap-2 whitespace-normal wrap-anywhere">
                    <span style={{ color: option.color }}>
                      <MapSymbol icon={option.icon} />
                    </span>
                    {choice.label}
                  </span>
                </SelectItem>
              );
            })}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function LayerTools({ draft, change }: Fields) {
  const { map } = draft;
  const current = map.layers.find((item) => item.key === draft.layer)!;
  const inUse = map.markers.some((marker) => marker.layer === current.key);
  const names = {
    pin: m.subject_map_edit_pin(),
    flag: m.subject_map_edit_flag(),
    star: m.subject_map_edit_star(),
    chest: m.subject_map_edit_chest(),
    person: m.work_franchise_kind_person(),
    home: m.subject_map_edit_house(),
  };
  function edit(patch: Partial<MapLayer>, field?: string) {
    const layers = map.layers.map((item) => (item === current ? { ...current, ...patch } : item));
    change({ ...draft, map: { ...map, layers } }, field);
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="me-auto font-medium">
          {m.subject_map_layers()} · {map.layers.length}/{mapLayerLimit}
        </h3>
        <Button
          type="button"
          className={actionSize}
          size="sm"
          variant="outline"
          disabled={map.layers.length >= mapLayerLimit}
          onClick={() => change(addLayer(draft, m.subject_map_edit_layer_number({ number: map.layers.length + 1 })))}
        >
          <Plus aria-hidden />
          {m.subject_map_edit_add_layer()}
        </Button>
      </div>
      <LayerField draft={draft} change={change} marker={undefined} />
      <div className="flex items-center gap-2">
        <Input
          aria-label={m.subject_map_edit_layer_name()}
          placeholder={m.subject_map_edit_layer_name()}
          maxLength={60}
          value={current.label}
          onChange={(e) => edit({ label: e.target.value }, 'layer-label')}
        />
        <Input
          type="color"
          className="size-10 shrink-0 cursor-pointer rounded-lg p-1"
          aria-label={m.subject_map_edit_color()}
          value={current.color}
          onChange={(e) => edit({ color: e.target.value }, 'layer-color')}
        />
      </div>
      <div role="group" aria-label={m.realm_appearance_icon()} className="flex flex-wrap gap-1">
        {mapLayerIcons.map((icon) => (
          <Button
            key={icon}
            type="button"
            size="icon-sm"
            className="pointer-coarse:size-11"
            title={names[icon]}
            aria-label={names[icon]}
            aria-pressed={current.icon === icon}
            variant={current.icon === icon ? 'secondary' : 'ghost'}
            onClick={() => edit({ icon })}
          >
            <MapSymbol icon={icon} />
          </Button>
        ))}
      </div>
      <label className="flex min-h-10 items-center gap-3">
        <Checkbox checked={current.spoiler} onCheckedChange={(spoiler) => edit({ spoiler })} />
        {m.subject_map_edit_spoiler()}
      </label>
      {map.layers.length > 1 ? (
        inUse ? (
          <small className="text-muted-foreground">{m.subject_map_edit_in_use()}</small>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={actionSize + ' justify-self-start text-destructive'}
            onClick={() => change(removeLayer(draft))}
          >
            <Trash2 aria-hidden />
            {m.subject_map_edit_delete_layer()}
          </Button>
        )
      ) : null}
    </div>
  );
}

type MarkerFields = Fields & { marker: MapMarker };

function Coordinates({ draft, marker, change }: MarkerFields) {
  const canAdd = canAppend(draft.map, marker);
  return (
    <NativeDisclosure label={m.subject_map_edit_coordinates({ count: marker.points.length })}>
      <p className="mb-2 text-xs text-muted-foreground">{m.subject_map_edit_axes({ max: mapExtent })}</p>
      <div className="grid max-h-48 gap-2 overflow-auto p-1">
        {marker.points.map((point, index) => {
          const move = m.subject_map_edit_move({ number: index + 1 });
          return (
            <div className="flex items-center gap-1" key={index}>
              <span className="w-5 text-xs tabular-nums">{index + 1}</span>
              {(['x', 'y'] as const).map((axis) => (
                <Input
                  key={axis}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={mapExtent}
                  step={1}
                  value={point[axis]}
                  className="min-w-0 flex-1 rounded-lg px-1 tabular-nums"
                  aria-label={axis.toUpperCase() + ' ' + (index + 1)}
                  onChange={(e) => {
                    const value = Math.round(Number(e.currentTarget.value));
                    if (!Number.isFinite(value) || value < 0 || value > mapExtent) return;
                    const points = [...marker.points];
                    points[index] = { ...point, [axis]: value };
                    change(editMarker(draft, { ...marker, points }), axis + index);
                  }}
                />
              ))}
              <Button
                type="button"
                size="icon-sm"
                className="pointer-coarse:size-11"
                title={move}
                aria-label={move}
                aria-pressed={draft.placement === index}
                variant={draft.placement === index ? 'secondary' : 'ghost'}
                onClick={() => change({ ...draft, placement: draft.placement === index ? null : index })}
              >
                <Crosshair aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="pointer-coarse:size-11"
                aria-label={m.subject_map_edit_delete_point({ number: index + 1 })}
                onClick={() => {
                  const points = marker.points.filter((_, i) => i !== index);
                  change({ ...editMarker(draft, { ...marker, points }), placement: points.length ? null : 'append' });
                }}
              >
                <X aria-hidden />
              </Button>
            </div>
          );
        })}
      </div>
      {canAdd ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className={actionSize}
          onClick={() => change(placePoint({ ...draft, placement: 'append' }, nextPoint(marker)))}
        >
          <Plus aria-hidden />
          {m.subject_map_edit_add_point()}
        </Button>
      ) : null}
    </NativeDisclosure>
  );
}

export function MarkerTools({ draft, marker, change, subject }: MarkerFields & { subject: string }) {
  const { map } = draft;
  const update = (patch: Partial<MapMarker>, field?: string) =>
    change(editMarker(draft, { ...marker, ...patch }), field);
  return (
    <div className="grid min-w-0 gap-3">
      <Input
        aria-label={m.board_preview_alias()}
        placeholder={subject || m.board_preview_alias()}
        value={marker.label ?? ''}
        maxLength={120}
        onChange={(e) => update({ label: e.currentTarget.value }, 'label')}
      />
      {marker.subjectId ? (
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 font-medium wrap-anywhere">{subject}</span>
          <Button
            type="button"
            size="sm"
            className={actionSize}
            variant="ghost"
            onClick={() => {
              const { subjectId, ...rest } = marker;
              change(editMarker(draft, rest));
            }}
          >
            {m.editor_unlink()}
          </Button>
        </div>
      ) : (
        <PickSubject choose={(subjectId) => update({ subjectId })} />
      )}
      <div role="group" aria-label={m.editor_formatting_emphasis_shape()} className="flex flex-wrap gap-1">
        {(['point', 'path', 'area'] as const).map((shape) => (
          <Button
            type="button"
            key={shape}
            size="sm"
            className={actionSize}
            variant={marker.shape === shape ? 'secondary' : 'ghost'}
            aria-pressed={marker.shape === shape}
            disabled={shape === 'point' && marker.points.length > 1}
            onClick={() => {
              if (shape === marker.shape) return;
              const next = { ...marker, shape };
              change({ ...editMarker(draft, next), placement: canAppend(map, next) ? 'append' : null });
            }}
          >
            {
              { point: m.subject_map_edit_pin(), path: m.subject_map_edit_route(), area: m.subject_map_edit_region() }[
                shape
              ]
            }
          </Button>
        ))}
      </div>
      <LayerField draft={draft} marker={marker} change={change} />
      <Textarea
        maxLength={500}
        value={marker.note ?? ''}
        placeholder={m.library_member_note()}
        aria-label={m.library_member_note()}
        onChange={(e) => update({ note: e.target.value }, 'note')}
      />
      <Coordinates draft={draft} change={change} marker={marker} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={actionSize + ' justify-self-start text-destructive'}
        onClick={() =>
          change(selectMarker({ ...draft, map: { ...map, markers: map.markers.filter((item) => item !== marker) } }))
        }
      >
        <Trash2 aria-hidden />
        {m.subject_map_edit_delete_marker()}
      </Button>
    </div>
  );
}
