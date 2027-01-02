import type { BlogComment, PublishedArticle } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { useDeskWrite } from '../admin/operations';
import type { BlogPrivateProps } from '../bridge';

export function CommentForm(
  props: BlogPrivateProps & {
    article: PublishedArticle;
    parent: BlogComment | null;
    close: (published?: string) => void;
  },
) {
  const { pageId, articleId } = props.article;
  const { parent, close } = props;
  const [body, setBody] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const write = useDeskWrite(props);
  const text = body.trim();
  const departure = useAuthoringDeparture(!!text, write.busy || !!write.notice, articleId, () => close());
  useEffect(() => {
    editor.current?.focus({ preventScroll: true });
    editor.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <form
      className="grid min-w-0 gap-2 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text || write.busy) return;
        void write.submit(
          {
            op: 'comment',
            pageId,
            articleId,
            body: text,
            ...(parent && { parentId: parent.id }),
          },
          (receipt) => {
            departure.release();
            close(receipt.commentId);
          },
        );
      }}
    >
      <Textarea
        ref={editor}
        dir="auto"
        rows={4}
        maxLength={4000}
        required
        aria-label={parent ? m.thread_reply_label() : m.video_comment_write()}
        placeholder={parent ? m.thread_reply_label() : m.video_comment_write()}
        value={body}
        readOnly={write.busy}
        onChange={(event) => setBody(event.target.value)}
      />
      {write.notice}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="me-auto text-sm text-muted-foreground">{body.length} / 4000</span>
        <Button
          type="button"
          className="ui-control"
          variant="ghost"
          disabled={write.busy}
          onClick={() => (text ? departure.requestDiscard(() => close()) : close())}
        >
          {m.action_cancel()}
        </Button>
        <Button type="submit" className="ui-control" disabled={!text || write.busy}>
          {m.blog_reader_publish()}
        </Button>
      </div>
    </form>
  );
}
