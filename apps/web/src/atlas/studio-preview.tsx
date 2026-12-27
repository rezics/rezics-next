import { compareAtlasEvents, type AtlasDetail, type AtlasEvent, type AtlasReference } from '@rezics/document/atlas';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Eye, EyeOff, Pencil } from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { pageSize, usePage } from './exploration-row';
import { previewDialog, previewTitle } from './gallery-parts';
import { AtlasReader, type PreviewScene } from './reader';
import type { TimelineBlock } from './reader-model';
import type { StudioSelection } from './studio-events';
import { sheetOptions } from './studio-fields';
import { studioDestination } from './studio-model';

function reasonText(reason: TimelineBlock | undefined) {
  if (!reason) return m.atlas_worlddesk_listed();
  if (reason.kind === 'limit') return m.atlas_worlddesk_limit();
  const { item, owner } = reason;
  const label =
    owner === 'sheet'
      ? m.atlas_studio_sheet()
      : owner === 'marker'
        ? m.atlas_studio_marker()
        : m.atlas_worlddesk_event();
  const conditions =
    reason.kind === 'window'
      ? [
          item.branch,
          item.from !== undefined && m.atlas_studio_from() + ' ' + item.from,
          item.until !== undefined && m.atlas_studio_until() + ' ' + item.until,
        ]
      : [
          m.atlas_worlddesk_reveal(),
          item.spoiler && m.editor_behavior_spoiler(),
          item.chapter !== undefined && m.atlas_reader_chapter({ chapter: item.chapter }),
          item.choice && m.atlas_reader_choice(),
        ];
  return [label, ...conditions].filter(Boolean).join(' · ');
}

type Review = PreviewScene & {
  atlas: AtlasDetail;
  selected: string | undefined;
  tryEvent: (event: AtlasEvent) => void;
  edit: (event: AtlasEvent) => void;
};

function Events({ atlas, selected, edit, tryEvent, index, visit }: Review) {
  const [local, filter] = useState(true);
  const [query, search] = useState('');
  const names = new Map(sheetOptions(atlas.definition.sheets).map((option) => [option.value, option.label]));
  const target = visit.selection && index.target(visit.sheet, visit.selection);
  const term = query.trim().normalize('NFKC').toLowerCase();
  const rows = atlas.definition.events
    .filter((event) => {
      if (target && local && (!event.marker || index.target(event.sheet, event.marker) !== target)) return false;
      return (
        !term ||
        [event.title, event.note, event.branch, event.at ?? m.footprint_undated(), names.get(event.sheet)]
          .join(' ')
          .normalize('NFKC')
          .toLowerCase()
          .includes(term)
      );
    })
    .sort(compareAtlasEvents);
  const current = visit.event ?? selected;
  const focused = rows.findIndex((event) => event.key === current);
  if (focused > 0) rows.unshift(...rows.splice(focused, 1));
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <Input
          type="search"
          className="min-w-0 flex-1 basis-60"
          aria-label={m.atlas_reader_search()}
          placeholder={m.atlas_reader_search()}
          value={query}
          onChange={(event) => search(event.currentTarget.value)}
        />
        {target && (
          <label className="flex min-h-11 items-center gap-2">
            <Checkbox checked={local} onCheckedChange={filter} />
            {m.atlas_worlddesk_here()}
          </label>
        )}
      </div>
      <EventRows
        key={JSON.stringify([term, local, target, current])}
        rows={rows}
        names={names}
        index={index}
        current={current}
        tryEvent={tryEvent}
        edit={edit}
      />
    </div>
  );
}

function EventRows({
  rows,
  names,
  current,
  index,
  tryEvent,
  edit,
}: Pick<Review, 'index' | 'tryEvent' | 'edit'> & {
  rows: AtlasEvent[];
  names: Map<string, string>;
  current: string | undefined;
}) {
  const { start, controls } = usePage(rows.length);
  if (!rows.length)
    return (
      <p role="status" className="text-muted-foreground">
        {m.atlas_reader_no_results()}
      </p>
    );
  return (
    <>
      {controls}
      <ol key={start} className="max-h-[40dvh] min-w-0 divide-y overflow-auto overscroll-contain">
        {rows.slice(start, start + pageSize).map((event) => {
          const reason = index.blocked(event);
          const Icon = reason ? EyeOff : Eye;
          return (
            <li
              key={event.key}
              aria-current={event.key === current ? 'step' : undefined}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2 aria-current:bg-muted"
            >
              <div className="min-w-0 flex-1 basis-72">
                <p className="font-medium">
                  <bdi>{event.title}</bdi> · {event.at ?? m.footprint_undated()}
                </p>
                <p className="text-muted-foreground">
                  <bdi>{names.get(event.sheet)}</bdi>
                  {event.branch && (
                    <>
                      {' '}
                      · <bdi>{event.branch}</bdi>
                    </>
                  )}
                </p>
                {event.note && (
                  <p className="line-clamp-2">
                    <bdi>{event.note}</bdi>
                  </p>
                )}
                <p className="mt-1 flex items-start gap-1.5">
                  <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <bdi>{reasonText(reason)}</bdi>
                </p>
              </div>
              <div className="flex min-w-0 flex-wrap gap-1">
                <Button variant="outline" className="ui-control-sm" type="button" onClick={() => tryEvent(event)}>
                  {m.atlas_worlddesk_preview()}
                  <span className="sr-only"> {event.title}</span>
                </Button>
                <Button variant="ghost" className="ui-control-sm" type="button" onClick={() => edit(event)}>
                  <Pencil aria-hidden />
                  {m.thread_content_edit()}
                  <span className="sr-only"> {event.title}</span>
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

function ReviewTools({
  withoutPosts,
  change,
  ...props
}: Review & {
  withoutPosts: ReadonlySet<string>;
  change: (next: Set<string>) => void;
}) {
  const { index, visit, atlas } = props;
  const [open, expand] = useState(false);
  const post = index.visible.find((sheet) => sheet.key === visit.sheet)?.source.postId;
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <p className="text-muted-foreground">{m.atlas_worlddesk_access()}</p>
        {post && (
          <label className="flex min-h-11 items-center gap-2">
            <Checkbox
              checked={withoutPosts.has(post)}
              onCheckedChange={(checked) => {
                const next = new Set(withoutPosts);
                if (checked) next.add(post);
                else next.delete(post);
                change(next);
              }}
            />
            {m.atlas_worlddesk_without()}
          </label>
        )}
      </div>
      <NativeDisclosure label={m.atlas_worlddesk_author()} onToggle={(e) => expand(e.currentTarget.open)}>
        {open && (
          <div className="grid min-w-0 gap-2">
            <p className="font-medium">
              {m.atlas_worlddesk_audience({
                audience: atlas.realmId ? m.atlas_gallery_members() : m.library_visibility_public(),
              })}
            </p>
            <p className="text-muted-foreground">{m.atlas_world_disclosure()}</p>
            <Events {...props} />
          </div>
        )}
      </NativeDisclosure>
    </div>
  );
}

export function StudioPreview({
  atlas,
  active,
  entry,
  close,
  fields,
  trigger,
}: {
  atlas: AtlasDetail;
  active: StudioSelection;
  entry: AtlasReference | undefined;
  close: (selection?: StudioSelection) => void;
  fields: RefObject<HTMLFieldSetElement | null>;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const [scene, start] = useState({ selection: active, step: 0 });
  const [withoutPosts, change] = useState(new Set<string>());
  const title = useRef<HTMLHeadingElement>(null);
  const jump = useRef(false);
  const view = {
    id: atlas.id,
    revision: atlas.revision,
    ...studioDestination(atlas.definition, scene.selection, entry),
  };
  const selection = (event: AtlasEvent) => ({ sheet: event.sheet, marker: event.marker, event: event.key });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className={previewDialog}
        initialFocus={title}
        finalFocus={() => {
          const input =
            (jump.current || active.event) &&
            fields.current?.querySelector<HTMLInputElement>('[data-studio="event"] input[aria-required]');
          if (input) {
            input.scrollIntoView({ block: 'center' });
            return input;
          }
          return trigger.current ?? false;
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 pe-10">
          <DialogTitle ref={title} tabIndex={-1} className={previewTitle + ' flex-1 basis-48 outline-none'}>
            {m.studio_workspace_preview()} · <bdi>{atlas.title}</bdi>
          </DialogTitle>
          <Button className="ui-control-sm" variant="outline" type="button" onClick={() => close()}>
            {m.atlas_worlddesk_return()}
          </Button>
        </div>
        <AtlasReader
          key={scene.step}
          atlas={atlas}
          view={view}
          preview={{
            withoutPosts,
            review: (state) => (
              <ReviewTools
                {...state}
                atlas={atlas}
                withoutPosts={withoutPosts}
                change={change}
                selected={
                  state.visit.sheet === view.sheet &&
                  state.visit.at === view.at &&
                  state.visit.selection === (view.marker ?? null)
                    ? scene.selection.event
                    : undefined
                }
                tryEvent={(event) => {
                  start({ selection: selection(event), step: scene.step + 1 });
                  title.current?.focus();
                  title.current?.scrollIntoView({ block: 'start' });
                }}
                edit={(event) => {
                  jump.current = true;
                  close(selection(event));
                }}
              />
            ),
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
