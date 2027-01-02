import { isBlogUrl } from '@rezics/blog';
import { documentVersion, type DocumentSnapshot } from '@rezics/document/snapshot';
import { EditorExtensionAction, type EditorExtensionTools } from '@rezics/editor';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ImagePlus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';

type Medium = 'image' | 'audio' | 'file';

export function MediaInsert({ tools }: { tools: EditorExtensionTools }) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [apply, setApply] = useState<((document: DocumentSnapshot) => boolean) | null>(null);
  const [kind, setKind] = useState<Medium>('image');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);

  function close() {
    setApply(null);
    setUrl('');
    setText('');
    setFailed(false);
    tools.dismiss();
  }
  function insert() {
    const src = url.trim();
    if (!apply || !isBlogUrl(src)) return;
    const attrs = { id: crypto.randomUUID(), src };
    if (
      apply({
        version: documentVersion,
        profile: 'blocks',
        doc: {
          type: 'doc',
          content: [
            kind === 'image'
              ? { type: 'image', attrs: { ...attrs, alt: text } }
              : { type: 'media', attrs: { ...attrs, kind, caption: text } },
          ],
        },
      })
    )
      close();
    else setFailed(true);
  }

  return (
    <>
      <EditorExtensionAction
        id="blog-media"
        label={m.blog_editor_insert_media()}
        icon={ImagePlus}
        ref={opener}
        onSelect={() => {
          const insert = tools.prepareInsertion();
          setFailed(!insert);
          setApply(() => insert);
        }}
      />
      {failed && !apply && <p role="alert">{m.blog_editor_insert_failed()}</p>}
      <ResponsiveDialog
        open={!!apply}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        finalFocus={() => opener.current ?? false}
        title={m.blog_editor_insert_media()}
        description={null}
        closeLabel={m.action_cancel()}
      >
        <div
          className="space-y-4"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') e.stopPropagation();
          }}
        >
          <ChoiceField<Medium>
            value={kind}
            label={m.thread_inspection_media()}
            onValueChange={setKind}
            items={[
              { value: 'image', label: m.editor_image() },
              { value: 'audio', label: m.video_player_audio() },
              { value: 'file', label: m.library_episode_file_source() },
            ]}
          />
          <Field className="gap-2">
            <FieldLabel htmlFor={id + '-url'}>{m.benchmark_media_url()}</FieldLabel>
            <Input
              id={id + '-url'}
              dir="ltr"
              type="url"
              value={url}
              maxLength={2048}
              placeholder="https://"
              onChange={(e) => setUrl(e.currentTarget.value)}
            />
            {url && !isBlogUrl(url.trim()) && <p role="alert">{m.blog_editor_invalid_cover()}</p>}
          </Field>
          <Field className="gap-2">
            <FieldLabel htmlFor={id + '-text'}>
              {kind === 'image' ? m.editor_image_alt() : m.editor_media_media_caption()}
            </FieldLabel>
            <Input id={id + '-text'} dir="auto" value={text} onChange={(e) => setText(e.currentTarget.value)} />
          </Field>
          {failed && <p role="alert">{m.blog_editor_insert_failed()}</p>}
          <Button type="button" className="ui-control" disabled={!isBlogUrl(url.trim()) || failed} onClick={insert}>
            {m.editor_apply()}
          </Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}
