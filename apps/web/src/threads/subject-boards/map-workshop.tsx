import { useState } from 'react';
import {
  isMapGeometry,
  isSubjectMap,
  mapMarkerLimit,
  type MapMarker,
  type MapPoint,
  type SubjectMap,
} from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { AlertCircle, Check, MapPin, Pentagon, Redo2, Route, Trash2, Undo2 } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { MapCanvas } from './map-canvas';
import { MapSymbol } from './map-symbol';
import { LayerTools, MarkerTools } from './map-workshop-fields';
import {
  addMarker,
  canAppend,
  openMap,
  placePoint,
  remainingPoints,
  selectMarker,
  stepDraft,
  updateDraft,
  type MapDraft,
  type MapHistory,
} from './map-workshop-model';
import { usePreviews, type PreviewUploader } from './preview-scope';
import { actionSize, UploadButton, useBoardUpload } from './settings';
import { panel } from './workshop';

function newMap(): SubjectMap {
  return {
    title: '',
    layers: [{ key: 'places', label: m.geography_places(), color: '#0d9488', icon: 'pin', spoiler: false }],
    markers: [],
  };
}

function problem(marker: MapMarker) {
  if (!isMapGeometry(marker.shape, marker.points)) {
    if (marker.shape === 'area') return m.subject_map_edit_need_area();
    if (marker.shape === 'path') return m.subject_map_edit_need_path();
    return m.subject_map_edit_need_point();
  }
  return marker.label?.trim() || marker.subjectId ? null : m.subject_map_edit_need_name();
}

export function MapWorkshop({
  initial,
  upload,
  save,
  cancel,
  remove,
}: {
  initial?: SubjectMap | undefined;
  upload: PreviewUploader;
  save: (next: SubjectMap) => boolean;
  cancel: () => void;
  remove?: (() => boolean) | undefined;
}) {
  const [original] = useState(() => initial ?? newMap());
  const [history, setHistory] = useState<MapHistory>(() => ({ current: openMap(original), undo: [], redo: [] }));
  const [confirm, setConfirm] = useState<'dismiss' | 'remove' | null>(null);
  const [error, setError] = useState(false);
  const files = useBoardUpload(upload);
  const { current: draft } = history;
  const { map, placement } = draft;
  const marker = map.markers.find((item) => item.key === draft.selected);
  const layers = new Map(map.layers.map((item) => [item.key, item]));
  const ids = map.markers.flatMap((item) => (item.subjectId ? [item.subjectId] : []));
  const records = usePreviews(ids);
  const subject = (item: MapMarker) => {
    if (!item.subjectId) return '';
    const record = records.get(item.subjectId);
    return record?.title || (record === undefined ? m.candidate_loading() : m.footprint_unknown_subject());
  };
  const label = (item: MapMarker) => item.label?.trim() || subject(item) || m.subject_map_edit_unnamed();
  const issue = map.markers.find(problem);
  const empty = map.layers.find((layer) => !layer.label.trim());
  const valid = !!map.upload && !!map.markers.length && isSubjectMap(map);
  const remaining = remainingPoints(map);
  const room = map.markers.length < mapMarkerLimit && remaining > 0;
  function change(next: MapDraft, field?: string) {
    setHistory(updateDraft(history, next, field));
    setError(false);
  }
  function close() {
    if (files.busy) return;
    if (map !== original) setConfirm('dismiss');
    else cancel();
  }
  const shapes = [
    { shape: 'point', label: m.subject_map_edit_point(), Icon: MapPin, minimum: 1 },
    { shape: 'path', label: m.subject_map_edit_path(), Icon: Route, minimum: 2 },
    { shape: 'area', label: m.subject_map_edit_area(), Icon: Pentagon, minimum: 3 },
  ] as const;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[94dvh] min-w-0 flex-col gap-3 rounded-2xl p-3 sm:max-w-5xl sm:p-5"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="me-auto">{m.subject_map_title()}</DialogTitle>
          {(['undo', 'redo'] as const).map((direction) => (
            <Button
              key={direction}
              type="button"
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              aria-label={direction === 'undo' ? m.editor_undo() : m.editor_redo()}
              disabled={files.busy || !history[direction].length}
              onClick={() => {
                setHistory(stepDraft(history, direction));
                setError(false);
              }}
            >
              {direction === 'undo' ? <Undo2 /> : <Redo2 />}
            </Button>
          ))}
          <Button type="button" size="sm" className={actionSize} variant="ghost" disabled={files.busy} onClick={close}>
            {m.action_cancel()}
          </Button>
          <Button
            type="button"
            size="sm"
            className={actionSize}
            disabled={files.busy || !valid}
            onClick={() => {
              if (save(map)) files.retain(map.upload);
              else setError(true);
            }}
          >
            {m.editor_apply()}
          </Button>
        </div>
        {error ? <p role="alert">{m.authored_preview_unavailable()}</p> : null}
        <div className="min-h-0 space-y-3 overflow-auto overscroll-contain p-1">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-32 flex-1 basis-52"
              maxLength={160}
              value={map.title}
              placeholder={m.subject_map_edit_title()}
              aria-label={m.subject_map_edit_title()}
              onChange={(e) => change({ ...draft, map: { ...map, title: e.target.value } }, 'title')}
            />
            <UploadButton
              files={files}
              onAdd={(upload) => {
                // Preserve edits made while the attachment was being processed.
                setHistory((state) => updateDraft(state, { ...state.current, map: { ...state.current.map, upload } }));
                setError(false);
              }}
            />
            {remove ? (
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="ui-touch-target text-destructive"
                disabled={files.busy}
                aria-label={m.subject_map_edit_remove()}
                title={m.subject_map_edit_remove()}
                onClick={() => setConfirm('remove')}
              >
                <Trash2 />
              </Button>
            ) : null}
          </div>
          {!map.upload ? (
            <p role="status" className="rounded-xl bg-muted/50 p-4">
              {files.enabled ? m.subject_map_edit_image() : m.editor_upload_unavailable()}
            </p>
          ) : null}
          {map.upload || map.markers.length ? (
            <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
              <div className="grid min-w-0 gap-2 md:sticky md:top-0">
                <div className="flex flex-wrap items-center gap-1">
                  {shapes.map(({ shape, label: shapeLabel, Icon, minimum }) => (
                    <Button
                      type="button"
                      size="sm"
                      className={actionSize}
                      variant="outline"
                      key={shape}
                      disabled={!room || remaining < minimum || !!(marker && problem(marker))}
                      onClick={() => change(addMarker(draft, shape))}
                    >
                      <Icon aria-hidden />
                      {shapeLabel}
                    </Button>
                  ))}
                  <span className="ms-auto text-xs text-muted-foreground">
                    {m.subject_map_markers()} · {map.markers.length}/{mapMarkerLimit}
                  </span>
                </div>
                {map.upload ? (
                  <MapCanvas
                    map={map}
                    selected={draft.selected}
                    localImage={files.image(map.upload)}
                    onSelect={(key) =>
                      change(
                        selectMarker(
                          draft,
                          map.markers.find((item) => item.key === key),
                        ),
                      )
                    }
                    label={label}
                    onPlace={
                      (marker ? placement !== null : room)
                        ? (point: MapPoint) => change(placePoint(draft, point))
                        : undefined
                    }
                  />
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 basis-36 text-muted-foreground" role="status">
                    {!marker
                      ? room
                        ? m.subject_map_edit_tap()
                        : m.subject_map_edit_full()
                      : typeof placement === 'number'
                        ? m.subject_map_edit_move({ number: placement + 1 })
                        : placement === 'append'
                          ? m.subject_map_edit_draw()
                          : label(marker)}
                  </p>
                  {marker && placement === null && canAppend(map, marker) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className={actionSize}
                      onClick={() => change({ ...draft, placement: 'append' })}
                    >
                      {m.subject_map_edit_add_point()}
                    </Button>
                  ) : null}
                  {marker?.shape === 'point' && marker.points.length ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={placement === 0 ? 'secondary' : 'outline'}
                      className={actionSize}
                      aria-pressed={placement === 0}
                      onClick={() => change({ ...draft, placement: placement === 0 ? null : 0 })}
                    >
                      {m.subject_map_edit_move_pin()}
                    </Button>
                  ) : null}
                </div>
                {marker && problem(marker) ? <p role="status">{problem(marker)}</p> : null}
                {issue && issue !== marker ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={actionSize + ' justify-self-start text-destructive'}
                    onClick={() => change(selectMarker(draft, issue))}
                  >
                    <AlertCircle aria-hidden />
                    {label(issue)} · {problem(issue)}
                  </Button>
                ) : empty ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={actionSize + ' justify-self-start text-destructive'}
                    onClick={() => change({ ...selectMarker(draft), layer: empty.key })}
                  >
                    {m.subject_map_edit_layer_name()}
                  </Button>
                ) : !map.title.trim() ? (
                  <p className="text-muted-foreground">{m.subject_map_edit_title()}</p>
                ) : null}
                {ids.some(records.error) ? (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => records.retry()}>
                    {m.document_image_retry()}
                  </Button>
                ) : null}
              </div>
              <div className="min-w-0 space-y-3">
                {marker ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="me-auto min-w-0 font-medium wrap-anywhere">{label(marker)}</h3>
                      <Button
                        type="button"
                        size="sm"
                        className={actionSize}
                        variant="secondary"
                        onClick={() => change(selectMarker(draft))}
                      >
                        <Check aria-hidden />
                        {m.library_selection_review_close()}
                      </Button>
                    </div>
                    <MarkerTools
                      key={marker.key}
                      draft={draft}
                      marker={marker}
                      change={change}
                      subject={subject(marker)}
                    />
                  </>
                ) : (
                  <>
                    <LayerTools draft={draft} change={change} />
                    {map.markers.length ? (
                      <div className="grid min-w-0 gap-1 border-t pt-3">
                        <h3 className="font-medium">{m.subject_map_markers()}</h3>
                        {map.markers.map((item, index) => {
                          const layer = layers.get(item.layer)!;
                          return (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className={actionSize + ' min-w-0 justify-start text-start'}
                              key={item.key}
                              onClick={() => change(selectMarker(draft, item))}
                            >
                              <span style={{ color: layer.color }}>
                                <MapSymbol icon={layer.icon} />
                              </span>
                              {index + 1}. {label(item)}
                              {problem(item) ? <AlertCircle className="text-destructive" aria-hidden /> : null}
                            </Button>
                          );
                        })}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
        {confirm ? (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setConfirm(null);
            }}
          >
            <DialogContent className={panel}>
              <DialogTitle className="pe-8">
                {confirm === 'remove' ? m.subject_map_edit_confirm_remove() : m.subject_map_edit_discard()}
              </DialogTitle>
              <div className="flex flex-wrap justify-end gap-2">
                <Button className="ui-control" type="button" variant="outline" onClick={() => setConfirm(null)}>
                  {m.action_cancel()}
                </Button>
                <Button
                  className="ui-control"
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    if (confirm === 'dismiss') cancel();
                    else if (!remove?.()) {
                      setConfirm(null);
                      setError(true);
                    }
                  }}
                >
                  {confirm === 'dismiss' ? m.board_preview_leave() : m.library_remove()}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
