import { ConversationPostVisible } from '../conversation-visibility';
import { lazy, Suspense, useContext, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import type { SubjectBoard, SubjectPreview, SubjectMap } from '@rezics/document';
import type { AtlasReference, AtlasSource } from '@rezics/document/atlas';
import { atlasNewHref, useAtlasSession } from '../../atlas/api';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { websiteSignInHref } from '../../session/return-target';
import { exactRevisionHref } from '../exact-revision-href';
import type { ReplyQuoteReceiver } from '../reply-quote-blocks';
import { BoardCompare } from './compare';
import { downloadTemplate, readAtlasInput, readInput, reuseBoard } from './model';
import { MapReader } from './map-reader';
import { BoardLayout } from './layout';
import { BoardExport } from './layout-export';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

const AtlasEmbed = lazy(() => import('../../atlas/embed').then(({ AtlasEmbed }) => ({ default: AtlasEmbed })));

export type BoardSource = {
  postId: string;
  revisionId: string;
  author?: string | undefined;
  immutable?: boolean;
  reply?: ReplyQuoteReceiver | undefined;
};
const action = 'ui-control-sm';

function PublishedBoard({
  board,
  source,
  occurrenceId,
}: {
  board: SubjectBoard;
  source?: BoardSource | undefined;
  occurrenceId: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  const ids = board.items.flatMap((item) => (item.subjectId ? [item.subjectId] : []));
  const records = usePreviews(ids);
  function respond(blank: boolean) {
    if (!source?.reply) return;
    const href = location.origin + exactRevisionHref(source, getLocale());
    setError(!source.reply({ href, board: reuseBoard(board, blank) }));
  }
  return (
    <div className="min-w-0 space-y-2 text-sm leading-snug">
      <div ref={root}>
        <BoardLayout
          board={board}
          renderItem={(entry) => (
            <Preview
              entry={entry}
              linked
              placement={board.kind}
              defaults={board.style}
              record={records.get(entry.subjectId)}
            />
          )}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ids.some(records.error) ? (
          <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => records.retry()}>
            {m.document_image_retry()}
          </Button>
        ) : null}
        {source?.reply ? (
          <>
            <Button type="button" className={action} size="sm" onClick={() => respond(true)}>
              {m.board_preview_remake()}
            </Button>
            <Button type="button" className={action} size="sm" variant="secondary" onClick={() => respond(false)}>
              {m.board_preview_remix()}
            </Button>
          </>
        ) : null}
        {source ? (
          <BoardCompare board={board} postId={source.postId} author={source.author} occurrenceId={occurrenceId} />
        ) : null}
        <Button type="button" className={action} size="sm" variant="ghost" onClick={() => downloadTemplate(board)}>
          {m.board_preview_template()}
        </Button>
        <BoardExport board={board} root={root} />
      </div>
      {board.items.some((i) => i.style?.upload) ? (
        <small className="text-muted-foreground">{m.board_preview_no_media()}</small>
      ) : null}
      {error ? <p role="alert">{m.post_quote_reply_unavailable()}</p> : null}
    </div>
  );
}

function PublishedSubject({
  entry,
  placement,
}: {
  entry: SubjectPreview;
  placement: DocumentExtensionOccurrence['context'];
}) {
  const records = usePreviews([entry.subjectId]);
  return records.error(entry.subjectId) ? (
    <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => records.retry()}>
      {m.document_image_retry()}
    </Button>
  ) : (
    <Preview entry={entry} placement={placement} linked record={records.get(entry.subjectId)} />
  );
}

function PromoteMap({ source }: { source: AtlasSource }) {
  const session = useAtlasSession();
  if (!session.ready || (session.reader && !session.writable)) return null;
  const address = atlasNewHref(source);
  return (
    <a
      className={buttonVariants({ variant: 'outline', size: 'sm', className: action })}
      href={session.reader ? address : websiteSignInHref(address)}
    >
      {m.atlas_embed_promote()}
    </a>
  );
}

export function renderSubjectExtension(occurrence: DocumentExtensionOccurrence, source?: BoardSource) {
  const data = readAtlasInput(occurrence) ?? readInput(occurrence);
  if (!data) return null;
  return <PublishedExtension data={data} source={source} occurrence={occurrence} />;
}

function PublishedExtension({
  data,
  source,
  occurrence,
}: {
  data: SubjectBoard | SubjectPreview | SubjectMap | AtlasReference;
  source?: BoardSource | undefined;
  occurrence: DocumentExtensionOccurrence;
}) {
  if (!useContext(ConversationPostVisible)) return null;
  if ('id' in data)
    return (
      <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
        <AtlasEmbed view={data} />
      </Suspense>
    );
  if ('markers' in data) {
    const mapSource = source && { postId: source.postId, revisionId: source.revisionId, occurrenceId: occurrence.id };
    return (
      <div className="min-w-0 space-y-2">
        <MapReader map={data} immutable={!!source?.immutable} source={mapSource} />
        {mapSource ? <PromoteMap source={mapSource} /> : null}
      </div>
    );
  }
  return 'items' in data ? (
    <PublishedBoard board={data} source={source} occurrenceId={occurrence.id} />
  ) : (
    <PublishedSubject entry={data} placement={occurrence.context} />
  );
}
