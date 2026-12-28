import { useState } from 'react';
import type { AtlasSheet, AtlasSource } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { browserPublicOrigin } from '../shell/origin';
import { parseAtlasPost, type AtlasPostLink } from './address';
import { sheetChoices } from './source-model';
import { useAtlasPost } from './sources';
import { actionSize, AtlasKeyField, fieldStyle } from './studio-fields';
import { SheetChangeDialog, type ReviewSheet } from './studio-sheet-review';
import { sameSource, sheetLimit } from './studio-model';

type Picker = { sheets: AtlasSheet[] } & (
  | { replace: ReviewSheet }
  | { replace?: never; choose: (source: AtlasSource, marker?: string) => void }
);

function MapsInPost({
  post,
  sheets,
  replace,
  choose,
}: Omit<Picker, 'choose'> & {
  post: AtlasPostLink;
  choose: (source: AtlasSource, multiple: boolean, marker?: string) => void;
}) {
  const result = useAtlasPost({ postId: post.postId, revisionId: post.revisionId });
  if (!result.data || result.status === 'unavailable' || (replace && result.status !== 'ready')) {
    return result.status === 'loading' || result.status === 'idle' ? (
      <p role="status">{m.candidate_loading()}</p>
    ) : (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert">{m.atlas_studio_missing_map()}</p>
        <Button className="ui-control" type="button" variant="outline" onClick={result.retry}>
          {m.board_directory_retry()}
        </Button>
      </div>
    );
  }
  const maps = sheetChoices(result.data.maps, post.hash);
  if (!maps.length)
    return <p role="status">{post.hash ? m.atlas_reader_missing_marker() : m.atlas_studio_no_maps()}</p>;
  return (
    <ul className="grid min-w-0 divide-y">
      {maps.map(({ source, map, index, marker, hidden }) => {
        const markerLabel = marker
          ? marker.label?.trim() || m.atlas_embed_marker_number({ number: map.markers.indexOf(marker) + 1 })
          : hidden
            ? m.atlas_studio_hidden()
            : '';
        const used = sheets.filter((sheet) => sameSource(sheet.source, source)).length;
        return (
          <li key={source.occurrenceId} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
              <p>
                {index + 1}. <bdi>{map.title}</bdi>
              </p>
              {markerLabel ? (
                <p className="font-medium">
                  <bdi>{markerLabel}</bdi>
                </p>
              ) : null}
              <small className="text-muted-foreground">
                {m.subject_map_markers()} · {map.markers.length}
                {used ? ' · ' + m.atlas_studio_sheets() + ' × ' + used : null}
              </small>
            </div>
            {replace ? (
              <SheetChangeDialog
                review={replace}
                replacement={{
                  source,
                  label: [index + 1 + '. ' + map.title, markerLabel].filter(Boolean).join(' · '),
                  marker: marker?.key,
                }}
              />
            ) : (
              <Button
                type="button"
                size="sm"
                className="ui-control-sm"
                variant="secondary"
                disabled={sheets.length >= sheetLimit}
                aria-label={
                  m.atlas_studio_add_sheet() +
                  ' · ' +
                  (index + 1) +
                  '. ' +
                  map.title +
                  (markerLabel ? ' · ' + markerLabel : '')
                }
                onClick={() => choose(source, maps.length > 1, marker?.key)}
              >
                {m.atlas_studio_add_sheet()}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ExactPostLinks({ close, ...props }: Picker & { close: () => void }) {
  const [input, type] = useState('');
  const [posts, setPosts] = useState<AtlasPostLink[]>([]);
  const [index, select] = useState(0);
  const [bad, invalid] = useState(false);
  const post = posts[index];
  function lookup() {
    const lines = input.trim().split(/\s+/);
    const links = new Map<string, AtlasPostLink>();
    const main = browserPublicOrigin();
    if (!input.trim() || lines.length > sheetLimit) return invalid(true);
    for (const line of lines) {
      const parsed = parseAtlasPost(line, location.origin, main);
      if (!parsed) return invalid(true);
      links.set(parsed.postId + '/' + parsed.revisionId + (parsed.hash ?? ''), parsed);
    }
    invalid(false);
    select(0);
    setPosts([...links.values()]);
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      {posts.length ? (
        <Button type="button" className="ui-control justify-self-start" variant="outline" onClick={() => setPosts([])}>
          {m.atlas_studio_edit_links()}
        </Button>
      ) : (
        <label className={fieldStyle}>
          {m.atlas_studio_post_links()}
          <Textarea
            dir="ltr"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={input}
            maxLength={sheetLimit * 2048}
            rows={3}
            aria-invalid={bad}
            onChange={(e) => {
              type(e.currentTarget.value);
              setPosts([]);
              invalid(false);
            }}
          />
        </label>
      )}
      {bad ? (
        <p role="alert" className="text-destructive">
          {m.atlas_studio_bad_link()}
        </p>
      ) : null}
      {props.replace ? <p className="text-muted-foreground">{m.atlas_studio_replace_help()}</p> : null}
      {!posts.length ? (
        <Button type="button" className={actionSize + ' justify-self-start'} disabled={!input.trim()} onClick={lookup}>
          {m.atlas_studio_find()}
        </Button>
      ) : null}
      {posts.length > 1 ? (
        <AtlasKeyField
          label={m.atlas_studio_post()}
          value={String(index)}
          options={posts.map((_, i) => ({
            value: String(i),
            label: m.atlas_studio_post() + ' ' + String(i + 1),
          }))}
          change={(value) => select(Number(value))}
        />
      ) : null}
      {post ? (
        <MapsInPost
          {...props}
          key={post.postId + '/' + post.revisionId}
          post={post}
          choose={(source, multiple, marker) => {
            if (props.replace) return;
            props.choose(source, marker);
            if ((!multiple && posts.length === 1) || props.sheets.length + 1 >= sheetLimit) close();
            else if (!multiple && index < posts.length - 1) select(index + 1);
          }}
        />
      ) : null}
      {posts.length > 0 && !props.replace ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span role="status">
            {m.atlas_studio_sheets()} · {props.sheets.length}/{sheetLimit}
          </span>
          <Button type="button" className={actionSize} onClick={close}>
            {m.library_selection_review_close()}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function PickSheets(props: Picker) {
  const [open, show] = useState(false);
  const label = props.replace ? m.atlas_studio_replace() : m.atlas_studio_add_sheet();
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger
        render={
          <Button
            type="button"
            size="sm"
            className="ui-control-sm"
            variant={props.replace ? 'ghost' : props.sheets.length ? 'outline' : 'default'}
            disabled={!props.replace && props.sheets.length >= sheetLimit}
          />
        }
      >
        {props.replace ? <ArrowLeftRight aria-hidden /> : <Plus aria-hidden />}
        {label}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-auto overscroll-contain">
        <DialogTitle className="pe-8">{label}</DialogTitle>
        {open ? <ExactPostLinks {...props} close={() => show(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
