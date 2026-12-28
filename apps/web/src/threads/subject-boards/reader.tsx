import { ConversationPostVisible } from '../conversation-visibility';
import { lazy, Suspense, useContext, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import type { DocumentExtensionOccurrence } from '@rezics/editor/reader';
import type { SubjectBoard, SubjectPreview, SubjectMap } from '@rezics/document';
import type { AtlasReference, AtlasSource } from '@rezics/document/atlas';
import { atlasNewHref } from '../../atlas/address';
import { useAtlasSession } from '../../atlas/reader-session';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { AccountActionDialog } from '../../session/account-action-dialog';
import { websiteSignInHref } from '../../session/return-target';
import { exactRevisionHref } from '../exact-revision-href';
import type { ReplyQuoteReceiver } from '../reply-quote-blocks';
import { BoardCompare } from './compare';
import { useBoardArrival } from './board-arrival';
import { boardReturnHref, type BoardAction } from './board-source';
import { boardNames, readAtlasInput, readInput } from './editor-input';
import { downloadTemplate } from './model';
import { MapReader } from './post-map-reader';
import { BoardLayout } from './layout';
import { BoardExport } from './layout-export';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

const AtlasEmbed = lazy(() => import('../../atlas/embed').then(({ AtlasEmbed }) => ({ default: AtlasEmbed })));

export type BoardSource = {
  threadId: string;
  postId: string;
  revisionId: string;
  author?: string | undefined;
  immutable?: boolean;
  reply?: ReplyQuoteReceiver | undefined;
  guestBoardHref?: string | undefined;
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
  const { target, start, trigger } = useBoardArrival(occurrenceId);
  function add(draft: SubjectBoard) {
    if (!source?.reply) return false;
    const href = location.origin + exactRevisionHref(source, getLocale());
    return source.reply({ href, board: draft, occurrenceId, threadId: source.threadId });
  }
  function participate(kind: BoardAction) {
    if (!source || (!source.reply && !source.guestBoardHref)) return null;
    const rank = kind === 'rank';
    if (rank && (!board.items.length || (source.reply && !start))) return null;
    const label = rank ? m.board_preview_remake() : m.board_preview_remix();
    const button = (
      <Button
        type="button"
        ref={rank ? trigger : undefined}
        data-board-continue={target?.action === kind ? '' : undefined}
        aria-haspopup={rank || source.guestBoardHref ? 'dialog' : undefined}
        variant={rank ? 'default' : 'outline'}
        size="sm"
        className="ui-control-sm scroll-mt-44 sm:scroll-mt-28"
        onClick={
          source.reply
            ? () => {
                setError(false);
                if (rank) start?.(board, occurrenceId);
                else setError(!add(board));
              }
            : undefined
        }
      >
        {label}
      </Button>
    );
    return source.guestBoardHref ? (
      <AccountActionDialog
        trigger={button}
        returnTo={boardReturnHref(source.guestBoardHref, { action: kind, occurrenceId, revisionId: source.revisionId })}
        action={{
          label,
          target: board.title.trim() || boardNames()[board.kind],
          detail: rank ? m.board_rerank_private() : undefined,
        }}
      />
    ) : (
      button
    );
  }
  return (
    <div
      ref={target?.register}
      data-board-arrival={target ? '' : undefined}
      tabIndex={target ? -1 : undefined}
      className="min-w-0 scroll-mt-24 space-y-2 text-sm leading-snug"
    >
      <div ref={root}>
        <BoardLayout
          actions={
            source?.reply || source?.guestBoardHref ? (
              <>
                {participate('rank')}
                {participate('copy')}
                {error ? (
                  <p role="alert" className="basis-full">
                    {m.board_rerank_failed()}
                  </p>
                ) : null}
              </>
            ) : undefined
          }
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
