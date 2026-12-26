import { useState } from 'react';
import type { AtlasSheet, AtlasSource } from '@rezics/document/atlas';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { parseAtlasPost, useAtlasPost } from './sources';
import { actionSize, AtlasKeyField, fieldStyle } from './studio-fields';
import { sameSource, sheetLimit } from './studio-model';

type Post = Pick<AtlasSource, 'postId' | 'revisionId'>;
type Picker = {
  sheets: AtlasSheet[];
  replace?: AtlasSource;
  choose: (source: AtlasSource) => void;
};

function MapsInPost({
  post,
  sheets,
  replace,
  choose,
}: Omit<Picker, 'choose'> & {
  post: Post;
  choose: (source: AtlasSource, multiple: boolean) => void;
}) {
  const result = useAtlasPost(post);
  if (!result.data || result.status === 'unavailable') {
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
  const { maps } = result.data;
  if (!maps.length) return <p role="status">{m.atlas_studio_no_maps()}</p>;
  return (
    <ul className="grid min-w-0 divide-y">
      {maps.map(({ source, map }, index) => {
        const used = sheets.filter((sheet) => sameSource(sheet.source, source)).length;
        return (
          <li key={source.occurrenceId} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
              <p>
                {index + 1}. <bdi>{map.title}</bdi>
              </p>
              <small className="text-muted-foreground">
                {m.subject_map_markers()} · {map.markers.length}
                {used ? ' · ' + m.atlas_studio_sheets() + ' × ' + used : null}
              </small>
            </div>
            <Button
              type="button"
              size="sm"
              className="ui-control-sm"
              variant="secondary"
              disabled={replace ? sameSource(replace, source) : sheets.length >= sheetLimit}
              aria-label={
                (replace ? m.atlas_studio_replace() : m.atlas_studio_add_sheet()) +
                ' · ' +
                (index + 1) +
                '. ' +
                map.title
              }
              onClick={() => choose(source, maps.length > 1)}
            >
              {replace ? m.atlas_studio_replace() : m.atlas_studio_add_sheet()}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function ExactPostLinks({ close, ...props }: Picker & { close: () => void }) {
  const [input, type] = useState('');
  const [posts, setPosts] = useState<Post[]>([]);
  const [index, select] = useState(0);
  const [bad, invalid] = useState(false);
  const post = posts[index];
  function lookup() {
    const lines = input.trim().split(/\s+/);
    const links = new Map<string, Post>();
    if (!input.trim() || lines.length > sheetLimit) return invalid(true);
    for (const line of lines) {
      const parsed = parseAtlasPost(line);
      if (!parsed) return invalid(true);
      links.set(parsed.postId + '/' + parsed.revisionId, parsed);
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
          choose={(source, multiple) => {
            props.choose(source);
            if (props.replace || (!multiple && posts.length === 1) || props.sheets.length + 1 >= sheetLimit) close();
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
      <DialogContent>
        <DialogTitle className="pe-8">{label}</DialogTitle>
        {open ? <ExactPostLinks {...props} close={() => show(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
