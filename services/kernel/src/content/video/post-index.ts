import {
  concealedForPreview,
  isVideoReference,
  type DocumentNode,
  type DocumentSnapshot,
  type VideoReference,
} from '@rezics/document';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonArrayParameter } from '../../database/json.ts';
import { routeOf } from '../../route/route.ts';
import { InvalidDocumentError } from '../document.ts';
import type { ContentCommandValue } from '../model.ts';
import insert from './insert-post-videos.sql';

/** Only canonical child nodes participate. Extension payloads, captions and
 * alternative language bodies cannot introduce another placement. */
export function postVideoNodes(snapshot: DocumentSnapshot) {
  const nodes: { node_key: string; ordinal: number; citation: VideoReference; concealed: boolean }[] = [];
  function visit(node: DocumentNode, hidden: boolean) {
    const concealed = hidden || concealedForPreview(node);
    if (node.type === 'video') {
      const { id, reference } = node.attrs ?? {};
      if (typeof id !== 'string' || !isVideoReference(reference)) throw new InvalidDocumentError();
      nodes.push({ node_key: JSON.stringify(id), ordinal: nodes.length, citation: reference, concealed });
      return;
    }
    for (const child of node.content ?? []) visit(child, concealed);
  }
  if (snapshot.profile === 'blocks') visit(snapshot.doc, false);
  return nodes;
}

/** The Post update retires the previous projection even on a change to plain text. */
export async function indexPostVideos(tx: CommandTransaction, head: ContentCommandValue, snapshot: DocumentSnapshot) {
  const nodes = postVideoNodes(snapshot);
  if (!nodes.length) return;
  await insert.run(tx, {
    route: routeOf(head.threadId)!,
    thread_id: head.threadId,
    post_id: head.itemId,
    revision_id: head.revisionId,
    nodes: jsonArrayParameter(nodes),
  });
}
