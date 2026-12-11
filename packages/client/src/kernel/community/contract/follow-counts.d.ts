/** Realm owns current existence and deletion semantics. A Follow reader borrows
 * the original native client and instant; it does not reconstruct Realm policy. */
export interface CommunityFollowCountProducer<Client> {
    exists(client: Client, realmId: string, at: string): Promise<boolean>;
}
