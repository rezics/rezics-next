import type { PreviewStyle } from '@rezics/document';
import { artworkFrame, Cover } from '@rezics/ui/cover';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Choice, Range, artworkRoleLabels } from '../../subject/artwork-controls';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import type { SubjectPreviewRecord } from '../../subject/preview-lookup';
import { previewAppearance, type Entry, type Placement, type StylePatch } from './preview-model';
import { useRetainImage, type PreviewUploader } from './preview-scope';
import { Preview } from './preview';

export const actionSize = 'ui-control-sm';

export function useBoardUpload(upload: PreviewUploader) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const local = useRef(new Map<string, { file: File; url: string }>());
  const retain = useRetainImage();
  useEffect(
    () => () => {
      active.current?.abort();
      for (const { url } of local.current.values()) URL.revokeObjectURL(url);
      local.current.clear();
    },
    [],
  );
  async function attach(file: File, apply: (id: string) => void) {
    if (!upload || active.current) return;
    const operation = new AbortController();
    active.current = operation;
    setBusy(true);
    setFailed(false);
    try {
      const { src } = await upload(file, operation.signal);
      if (operation.signal.aborted) return;
      const previous = local.current.get(src);
      if (previous) URL.revokeObjectURL(previous.url);
      local.current.set(src, { file, url: URL.createObjectURL(file) });
      apply(src);
    } catch {
      if (!operation.signal.aborted) setFailed(true);
    } finally {
      active.current = null;
      if (!operation.signal.aborted) setBusy(false);
    }
  }
  return {
    busy,
    failed,
    enabled: !!upload,
    attach,
    image: (id?: string) => (id ? local.current.get(id)?.url : undefined),
    retain: (id?: string) => {
      const image = id && local.current.get(id);
      if (id && image) retain?.(id, image.file);
    },
  };
}

type Upload = ReturnType<typeof useBoardUpload>;

export function UploadButton({ files, onAdd }: { files: Upload; onAdd: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  if (!files.enabled) return null;
  return (
    <>
      <input
        type="file"
        className="hidden"
        ref={input}
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void files.attach(file, onAdd);
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={actionSize}
        disabled={files.busy}
        onClick={() => input.current?.click()}
      >
        <ImagePlus aria-hidden />
        {files.busy ? m.candidate_loading() : m.realm_appearance_upload()}
      </Button>
      {files.failed ? <span role="alert">{m.board_preview_upload_failed()}</span> : null}
    </>
  );
}

const auto = () => m.editor_preferences_auto();
const clearCrop = { x: undefined, y: undefined, zoom: undefined, fit: undefined };

export function Settings({
  entry,
  record,
  placement,
  style,
  defaults,
  patch,
  reset,
  changeEntry,
  files,
  gap,
  onGap,
}: {
  entry?: Entry | undefined;
  record?: SubjectPreviewRecord | null | undefined;
  placement: Placement;
  style: PreviewStyle;
  defaults?: PreviewStyle;
  patch: (patch: StylePatch) => void;
  reset: () => void;
  changeEntry?: ((entry: Entry) => void) | undefined;
  files: Upload;
  gap?: number;
  onGap?: (gap: number) => void;
}) {
  const single = entry !== undefined && changeEntry !== undefined;
  const appearance = previewAppearance(placement, { ...defaults, ...style }, record ?? undefined);
  function chooseImage(upload: string) {
    patch({
      ...clearCrop,
      artworkStatement: undefined,
      upload,
      ...(appearance.mode === 'text' ? { mode: 'inline' } : {}),
    });
  }
  const labels = artworkRoleLabels();
  const automatic = previewAppearance(
    placement,
    { ...defaults, ...(style.ratio ? { ratio: style.ratio } : {}) },
    record ?? undefined,
  );
  const roles = { auto: single && record ? `${auto()} · ${labels[automatic.role]}` : auto(), ...labels };
  const modes = {
    auto: auto(),
    text: m.curation_review_text(),
    inline: m.board_preview_inline(),
    image: m.editor_image(),
    tile: m.board_preview_tile(),
    row: m.board_preview_row(),
    card: m.board_preview_card(),
  };
  return (
    <fieldset
      disabled={files.busy}
      className="grid min-w-0 gap-3 rounded-xl bg-muted/25 p-3"
      onPaste={(event) => {
        const file = event.clipboardData.files[0];
        if (single && file && files.enabled) {
          event.preventDefault();
          event.stopPropagation();
          void files.attach(file, chooseImage);
        }
      }}
      onDragOver={(event) => {
        if (single && files.enabled && event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={(event) => {
        const file = event.dataTransfer.files[0];
        if (single && file && files.enabled) {
          event.preventDefault();
          event.stopPropagation();
          void files.attach(file, chooseImage);
        }
      }}
    >
      {entry ? (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="max-w-full">
            <Preview
              entry={{ ...entry, style }}
              placement={placement}
              record={record}
              defaults={defaults ?? {}}
              localImage={files.image(style.upload)}
            />
          </div>
          {single ? (
            <div className="grid min-w-0 flex-1 basis-44 gap-2">
              {record ? <span className="text-xs text-muted-foreground wrap-anywhere">{record.title}</span> : null}
              <Input
                aria-label={m.board_preview_alias()}
                placeholder={record?.title || m.board_preview_alias()}
                value={entry.label ?? ''}
                maxLength={120}
                onChange={(e) => changeEntry({ ...entry, label: e.target.value })}
              />
              <Input
                aria-label={m.library_member_note()}
                placeholder={m.library_member_note()}
                value={entry.note ?? ''}
                maxLength={500}
                onChange={(e) => changeEntry({ ...entry, note: e.target.value })}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <Choice
        label={m.board_preview_display()}
        options={modes}
        value={style.mode ?? 'auto'}
        onChange={(v) => patch({ mode: v === 'auto' ? undefined : v })}
      />
      {!single || entry.subjectId ? (
        <Choice
          label={m.board_preview_source()}
          options={roles}
          value={style.upload ? undefined : (style.role ?? 'auto')}
          onChange={(v) =>
            patch({ ...clearCrop, role: v === 'auto' ? undefined : v, artworkStatement: undefined, upload: undefined })
          }
        />
      ) : null}
      {single ? (
        <div className="flex flex-wrap items-center gap-2">
          {record?.artwork.map(({ role, cover }, index) => {
            const frame = cover.aspectRatio ? artworkFrame(cover) : cover.width + ' × ' + cover.height;
            const pinned = style.artworkStatement === cover.statement;
            const selected = !style.upload && appearance.cover?.statement === cover.statement;
            const label = [roles[role], frame, m.facts_selected_value({ number: index + 1 })].join(' · ');
            return (
              <Button
                key={cover.statement}
                type="button"
                className="grid h-auto w-20 grid-cols-[minmax(0,1fr)] justify-items-stretch gap-1 rounded-lg p-1 text-xs aria-pressed:ring-2 aria-pressed:ring-primary"
                title={label}
                aria-label={label}
                aria-pressed={pinned}
                variant={selected ? 'secondary' : 'ghost'}
                onClick={() =>
                  patch({
                    ...clearCrop,
                    role,
                    artworkStatement: pinned ? undefined : cover.statement,
                    upload: undefined,
                    ...(appearance.mode === 'text' ? { mode: 'inline' } : {}),
                  })
                }
              >
                <span className="flex h-14 w-full items-center justify-center">
                  <Cover
                    subject={record}
                    cover={cover.withheld ? null : cover}
                    size="fill"
                    maxBlockSize={56}
                    ratio="artwork"
                    src={coverSrc}
                    inline
                    decorative
                  />
                </span>
                <span className="block min-w-0 truncate">{roles[role]}</span>
                <span className="text-muted-foreground tabular-nums">{frame}</span>
              </Button>
            );
          })}
          <UploadButton files={files} onAdd={chooseImage} />
          {files.enabled ? <small className="text-muted-foreground">{m.board_preview_drop()}</small> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Choice
          label={m.board_preview_ratio()}
          options={{
            auto: auto(),
            '1:1': '1:1',
            '5:7': '5:7',
            '2:3': '2:3',
            '4:3': '4:3',
            '16:9': '16:9',
            '3:1': '3:1',
          }}
          value={style.ratio ?? 'auto'}
          onChange={(v) => patch({ ratio: v === 'auto' ? undefined : v })}
        />
        <Choice
          label={m.board_preview_fit()}
          options={{ auto: auto(), contain: m.board_preview_contain(), cover: m.board_preview_fill() }}
          value={style.fit ?? 'auto'}
          onChange={(v) => patch({ fit: v === 'auto' ? undefined : v })}
        />
      </div>
      <Range label={m.library_size()} min={24} max={240} value={appearance.width} change={(size) => patch({ size })} />
      {gap !== undefined && onGap ? <Range label={m.board_preview_gap()} max={24} value={gap} change={onGap} /> : null}
      {single ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Range
            label={m.board_preview_zoom()}
            min={100}
            max={300}
            value={appearance.crop.zoom}
            change={(zoom) => patch({ fit: 'cover', zoom })}
          />
          <Range label="X" value={appearance.x} change={(x) => patch({ fit: 'cover', x })} />
          <Range label="Y" value={appearance.y} change={(y) => patch({ fit: 'cover', y })} />
        </div>
      ) : null}
      <Button type="button" variant="ghost" className={actionSize + ' justify-self-start'} size="sm" onClick={reset}>
        <RotateCcw aria-hidden />
        {m.board_preview_reset()}
      </Button>
    </fieldset>
  );
}
