import type { PoolClient } from 'pg';
import type {
  OwnCountedVoteMeasurement,
  OwnCountedVoteObservation,
  OwnCountedVotePreparation,
  OwnCountedVotePrepareResult,
  OwnCountedVoteReader,
  OwnCountedVoteReadResult,
  OwnCountedVoteRequest,
  OwnCountedVoteResult,
} from '../../src/rating/register.ts';

export type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
export type Assert<T extends true> = T;

export type Prepare = Assert<
  Equal<
    OwnCountedVoteReader['prepare'],
    (request: OwnCountedVoteRequest<string>, deadline: number) => Promise<OwnCountedVotePrepareResult>
  >
>;
export type Read = Assert<
  Equal<
    OwnCountedVoteReader['read'],
    (
      client: Pick<PoolClient, 'query'>,
      request: OwnCountedVoteRequest<string>,
      preparation: OwnCountedVotePreparation,
    ) => Promise<OwnCountedVoteReadResult>
  >
>;
type FinishSignature = {
  (
    request: OwnCountedVoteRequest,
    preparation: OwnCountedVotePreparation,
    result: OwnCountedVoteReadResult,
    deadline: number,
  ): Promise<OwnCountedVoteResult>;
  (
    request: OwnCountedVoteRequest<string>,
    preparation: OwnCountedVotePreparation,
    result: OwnCountedVoteReadResult,
    deadline: number,
  ): Promise<OwnCountedVoteResult<OwnCountedVoteMeasurement>>;
};
export type Finish = Assert<Equal<OwnCountedVoteReader['finish'], FinishSignature>>;
export type States = Assert<Equal<OwnCountedVoteObservation['state'], 'counted' | 'clear' | 'absent' | 'unavailable'>>;
