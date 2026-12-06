import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccessContext, Actor } from '../request/access.ts';
import { accessCheck } from './access-port.ts';
import { reportBoardPlacement } from './board-report-candidates.ts';
import type { PublicationFrequencyRow } from './publication-frequency.ts';
import {
  ContentNotFoundError,
  readBoard,
  readPostMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

type SignalReadContext = { actor: Actor; deadline: number; request: Request };

export async function requirePublicationSignalBoard(
  dependencies: ContentReadDependencies,
  boardId: string,
  context: SignalReadContext,
) {
  const board = (await readBoard(dependencies, boardId, context)).value;
  if (!board || board.visibility === 'taken_down' || board.availability !== 'available')
    throw new ProblemError('not_found');
}

export async function preparePublicationSignalInspection(
  dependencies: ContentReadDependencies,
  actor: Actor,
  resource: { route: number; id: string },
  boardId: string,
  context: AccessContext,
) {
  const check = await accessCheck(dependencies.access, actor, 'moderation:read_reports', resource, context);
  return async (client: AccessClient, time?: AuthoritativeTime) =>
    (await check(client, time)) &&
    (
      await client.query(
        `SELECT 1 FROM content.publication_policy WHERE route=$1 AND board_id=$2 AND visibility='published' AND realm_id IS NOT DISTINCT FROM NULLIF($3::uuid, $4::uuid)`,
        [resource.route, boardId, resource.id, GLOBAL_CONTEXT],
      )
    ).rows.length === 1;
}

function concealed(error: unknown): boolean {
  return error instanceof ContentNotFoundError || (error instanceof ProblemError && error.code === 'not_found');
}

/** Retain and recheck the exact revision and current Board placement without selecting the content body. */
export async function retainPublicationSignalTarget(
  dependencies: ContentReadDependencies,
  boardId: string,
  row: Pick<PublicationFrequencyRow, 'post_id' | 'thread_id' | 'revision_id'>,
  context: SignalReadContext,
) {
  let recheck: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  try {
    const post = await readPostMetadata(dependencies, row.thread_id, row.post_id, context, row.revision_id, (read) => {
      recheck = read;
    });
    if (post.value?.visibility !== 'published' || !recheck) return null;
  } catch (error) {
    if (concealed(error)) return null;
    throw error;
  }
  const current = recheck;
  return async () => {
    try {
      let expectedBoard = false;
      const retained = await current(async (client) => {
        expectedBoard = (await reportBoardPlacement(client, { kind: 'post', id: row.post_id })) === boardId;
      });
      return expectedBoard && retained.value?.visibility === 'published';
    } catch (error) {
      if (concealed(error)) return false;
      throw error;
    }
  };
}
