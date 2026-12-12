/**
 * BAN_PRECEDENCE_DRIVER exports createBanPrecedenceDriver() from an absolute
 * path or file URL. Each factory owns an isolated migrated database, native
 * Auth, Access, createKernel.handle and the shared personas fixture. Setup
 * failures and close release only the factory's resources.
 *
 * Use ordinary commands and original Auth bearers throughout. No raw grant SQL,
 * forged claims, simulated decisions or manufactured HTTP responses.
 */
export const BAN_PRECEDENCE_MISSING_DRIVER = 'Ban precedence outcome driver is required';

export type GrantKind = 'direct' | 'organization' | 'delegation';
export type Credential = string;
export interface Principal {
  accountId: string;
  credential: Credential;
}
export interface BanPrecedenceFixture {
  realmId: string;
  policyId: string;
  visibility: 'public' | 'protected';
  owner: Principal;
  /** An ordinary account holding the native owner role of this separate organization. */
  member: Principal;
  organizationId: string;
  /** An independent non-moderator reader and a scoped caller with no grants. */
  reader: Principal;
  outsider: Principal;
}
export interface Contribution {
  threadId: string;
  postId: string;
  text: string;
}
export interface BanPrecedenceDriver {
  /**
   * Create a Realm with its discussion policy and grant the independent reader
   * realm:read. Neither member nor delegate has membership, staff authority or
   * any independent read grant yet. Every Realm is banned and observed separately.
   */
  fixture(visibility: BanPrecedenceFixture['visibility']): Promise<BanPrecedenceFixture>;
  /** Issue the automated actor's original bearer with real consent and a delegation from member. */
  delegate(): Promise<Principal>;
  /**
   * Grant realm:read to member directly, to the organization's owner role, or to
   * the delegated actor. For delegation the caller installs the two grants in
   * separate commands so that principal authority alone can be tested.
   */
  grantRead(fixture: BanPrecedenceFixture, kind: GrantKind): Promise<Response>;
  /** Settle ordinary membership and publish the member's own discussion and opening post. */
  contribute(fixture: BanPrecedenceFixture): Promise<Contribution>;
  /** Commit the exact reason against this Realm/member. Leave removal queued. */
  ban(fixture: BanPrecedenceFixture, reason: string): Promise<Response>;
  /** Ordinary lift without rejoining, repairing grants, refreshing tokens or draining cleanup. */
  lift(fixture: BanPrecedenceFixture): Promise<Response>;
  /** Return the unmodified response to one ordinary GET. Null omits authentication. */
  request(credential: Credential | null, path: string): Promise<Response>;
  close(): Promise<void>;
}
