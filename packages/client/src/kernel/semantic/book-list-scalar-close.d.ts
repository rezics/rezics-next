import type { AccessClient } from '../request/access.ts';
import { type PublishedFactProof } from './book-list-fact-proof.ts';
import type { ListHome } from './list-presentation-identity.ts';
import type { ListInputHeader } from './list-input-page.ts';
export type ListAccount = {
    id: string;
    state: string;
    fenced: boolean;
    epoch: string;
};
export declare const selectedAccounts = "SELECT a.account_id::text AS id, a.state, a.authn_fenced AS fenced,\n    a.minimum_authn_epoch::text AS epoch\n  FROM unnest($1::integer[], $2::uuid[]) wanted(route,id)\n  JOIN LATERAL (SELECT account_id,state,authn_fenced,minimum_authn_epoch FROM access.account\n    WHERE route=wanted.route AND account_id=wanted.id LIMIT 1) a ON true";
/** Only on the authorized List closing snapshot for fully guarded original Books. */
export declare function readScalarBookClose(client: AccessClient, proofs: ReadonlyMap<string, PublishedFactProof>, partitions: ReadonlyMap<number, ListHome>, visible: ReadonlyMap<string, {
    header: ListInputHeader;
}>, requested: readonly {
    id: string;
    property: string;
}[], relations: readonly {
    id: string;
    property: string;
}[], accounts: string[]): Promise<{
    states: Map<string, ListAccount>;
    confirmed: Set<string>;
} | undefined>;
