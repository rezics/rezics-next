import { browserBinding } from './browser-binding.ts';
import { confirmPairing, reviewPairing } from './vault-review.ts';
import { passkeyRecovery } from './passkey-recovery.ts';
import { installBootstrap, type Bootstrap } from './bootstrap-passkey.ts';
import { accountMail } from './recovery-kit.ts';
import {
  type DeviceClientId,
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_NAME,
  deviceScopeCeiling,
  isDeviceClientId,
  isRecoveryResponseProjection,
  isInteractiveAuthenticationMethods,
  isSignInAuthenticationMethods,
  isDeveloperClientId,
  type AuthenticatorFloorRequest,
  recoveryAcknowledgement,
  recoveryNativeError,
  recoveryResponseByteBounds,
  CONSENT_PAGE_MAX_SCOPES,
  AUTH_MANAGEMENT_CLIENT_ID,
  AUTH_READING_PREVIEW_CLIENT_ID,
  PUBLISHER_CLIENT_ID,
  PUBLISHER_SCOPES,
  isPublisherKeyId,
  publisherKeyVersion,
  PLATFORM_ADMIN_PROFILE,
  AUTH_READING_PREVIEW_SCOPES,
  validConnectReadingPreview,
  AUTH_MANAGEMENT_SCOPES,
  isDeveloperOrganizationId,
  validDeveloperOrganization,
  type DeveloperOrganization,
  securityScopeLimit,
  securityResponseByteBudgets,
  securityResponseLimits,
  isCredentialEffectApprovalExpiry,
  isCredentialEffectApprovalReference,
  isPasswordCredentialEffectApprovalReference,
  type ReviewedConsentDecisionResponse,
  type CredentialEffectStageResponse,
  type CredentialEffectApprovalResponse,
  type CredentialEffectApplyResponse,
} from '@rezics/auth-contract';
import { platformAdminRequest } from './platform-admin.ts';
import { securityId, securityDisplay, securityPasskey } from './security-response-bounds.ts';
import { AuthRestoreAdmissionError, requireRestoredAuthAdmission } from './restore-admission.ts';
import { configureClientLabel, scrubMetadataConfigurationPage } from './metadata-scrub.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { emitAuthDiagnostic } from './diagnostics.ts';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { betterAuth } from 'better-auth';
import { runWithTransaction } from '@better-auth/core/context';
import { jwt } from 'better-auth/plugins';
import { websiteProvider } from './website-provider.ts';
import { VAULT_WEB_CLIENT_ID, WEBSITE_CLIENT_ID, websiteRoutes } from './website.ts';
import { pruneExpiredProtocolState } from './protocol-maintenance.ts';
import { createAuthWorkflowRetention } from './retention.ts';
import type { AuthRetentionInvocation } from './contract/index.ts';
import { createAuthRetentionInvocation } from './core/index.ts';
import { APIError, createAuthEndpoint } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { serializeCookie } from 'better-call';
import { InvalidKeyAssertion, verifyKeyAssertion } from './key-credentials.ts';
import {
  passkeyPlugin,
  passkeyCeremonies,
  registrationInput,
  receiveRegistrationOptions,
  receiveAuthenticationOptions,
  type PasskeyAssertion,
} from './passkeys.ts';
import { credentialEffects } from './credential-effects.ts';
import { revokeNativeSessions } from './native-session-revocation.ts';
import { betterAuthOptions, credentialOwnerSchema } from './better-auth.ts';
import { createConnect } from './connect.ts';
import { appDirectory, manageApps, reviewApp, reviewQueue } from './developer-apps.ts';
import { createSigner } from './signing.ts';
import { signSessionAccessToken } from './session-proof-capability.ts';
import { issuerOrigin, readOAuthForm } from './issuer.ts';
import { deviceAuthorization } from './device-authorization.ts';
import type { DeviceTokens } from './device-grants.ts';
import { createAuthenticatorStore, type AuthenticatorChallenge } from './authenticator.ts';
import { createSocialFlow } from './social-flow.ts';
import { isSocialProvider, type SocialIdentity, type SocialProvider } from './social-providers.ts';
import {
  actionProof,
  consumeConfirmation,
  loginRequest,
  owner as deviceOwner,
  policy,
  readAttempt,
  startLogin,
  type LoginProof,
} from './device-approval.ts';
import { distinctKey } from './installation.ts';
import { changeProtection, deviceStatus } from './device-settings.ts';
import { securityInventory, type SecurityInventoryInput } from './security-inventory.ts';
import { securityActivity, reviewSecurityActivity, securityActivityPending } from './security-activity.ts';
import { composeSecurityPage, projectNamedDevice } from './security-page.ts';
import { accountData } from './account-data.ts';
import { readNativeAccountIdentity } from './account-identity.ts';
import { normalizeConsentRequestedScopes, parseConsentRequestedScopes, projectConsentPage } from './consent-page.ts';
import { browserAccounts, chooserLabels } from './browser-accounts.ts';
import { signInPage, type SignInPageViewer } from './signin-page.ts';
import { isRecoveryPageStage, observeRecoveryViewer, recoveryPage } from './recovery-page.ts';
import {
  securityPageInput,
  securityPageQuery,
  type SecurityPageInput,
  type SecurityCursorBinding,
} from './security-cursor.ts';
import { nativeAttemptRequest } from './rate-limit.ts';
import { nativeSessionLimits, pruneExpiredSessions, trimSessionHistory, sessionUpgradePage } from './session-limits.ts';
import { nativeVerificationPlugin, pruneExpiredVerifications } from './verification-maintenance.ts';
import {
  bindErasureBarrier,
  dischargeErasureSource,
  publishErasureProofs,
  redriveErasureHistory,
} from './erasure-history.ts';
import { beginAuthReceivingClosure, createAuthReceivingClosureProducer } from './receiving-closure.ts';
import { startNativeErasure, nativeErasurePage, redriveNativeErasure } from './erasure-native.ts';
import { installNativeRoleProducer, installNativeRoleCoverage } from './erasure-coverage.ts';
import { missingPendingStage, recordRecoveryCompletion } from './erasure-consumers.ts';
import { completeCopy, eraseCopy } from './erasure-copy.ts';
import { chargeAccountAttempt, chargeTransportAttempt } from './rate-limit.ts';
import { eraseDueConsents, hasDueConsentErasure } from './consent-erasure.ts';
import { clientAuthority } from './account-workflows.ts';
import { createKindConsentParticipant } from './kind-consent.ts';
import { createBarrierProofVerifier, type BarrierProof } from './barrier-proofs.ts';
import { createRecoveryEstablishmentVerifier } from './recovery-establishment.ts';
import { recoveryDelivery } from './recovery-delivery.ts';
import { createEmailChangeStore, lockEmailChangeOwner, normalizeEmailChangeAddress } from './email-change.ts';
import { emailChangeCommand, emailChangeReply } from './email-change-command.ts';
import { withCredentialRequestDeadline } from '@rezics/auth-contract';
import type { PoolClient } from 'pg';
import {
  createProvisioningEvidenceVerifier,
  validProvisioningReceipt,
  type ProvisioningReceiptMetadata,
  type ProvisioningResult,
} from './provisioning-evidence.ts';
import type {
  AccessAccount,
  AuthService,
  AuthServiceOptions,
  CredentialFloorPurpose,
  CredentialEffectAuthorization,
  EffectAuthorization,
  CredentialFloorReceipt,
  InvalidationReceipt,
  SessionAuthorizationInput,
  SessionProof,
  WebsiteClientRegistration,
} from './index.ts';

export { WEBSITE_CLIENT_ID } from './website.ts';

function isConnectRefusal(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  );
}
class StepUpRequired extends Error {
  readonly status = 401;
  readonly code = 'step_up_required';
}

class Denied extends Error {
  constructor(readonly status = 401) {
    super('Authentication denied');
  }
}
class RecoveryProjectionError extends Error {
  constructor() {
    super('Invalid native recovery response projection');
  }
}
class AccountSuspended extends Denied {
  constructor(readonly account: AccessAccount) {
    super();
  }
}
class SuspendedSignIn extends APIError {
  constructor() {
    super('FORBIDDEN', { code: 'ACCOUNT_SUSPENDED', message: 'Account suspended' });
  }
}
class AuthenticatorDenied extends Denied {
  constructor(
    readonly error: 'platform_closed' | 'invalid_authenticator_code' | 'authentication_denied',
    status: number,
  ) {
    super(status);
  }
}
type Primary = AuthenticatorChallenge['primary'];
interface Binding {
  clientId: string;
  scopes: string[];
  publisherVersion?: string;
  method?: Primary | `${Primary} otp mfa` | 'private_key_jwt' | 'operator';
  primaryAttempt?: { connection: PoolClient; previousId: string | null; deadline: number };
  challenge?: string;
  installation?: LoginProof;
  pendingLogin?: Awaited<ReturnType<typeof startLogin>>;
  authenticatorFailure?: AuthenticatorDenied;
  subjectId?: string;
  epoch?: number;
  emailAdmission?: boolean;
  opening?: EffectAuthorization;
  authTime?: number;
  deviceEvidence?: SessionProof;
  refusal?: SuspendedSignIn;
}
interface Client {
  client_id: string;
  display_name: string | null;
  first_party: boolean;
  scopes: string[];
}
const scopePattern = /^[\x21\x23-\x5b\x5d-\x7e]+$/;
const assignmentUuid = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const assignmentReference = new RegExp(`^urn:rezics:request:(${assignmentUuid}):(${assignmentUuid})$`);
function normalizeScopes(value: unknown, limit: number): string[] {
  if (
    !Array.isArray(value) ||
    value.length > limit ||
    value.some((v) => typeof v !== 'string' || v.length > 128 || !scopePattern.test(v))
  )
    throw new Denied(400);
  return [...new Set(value as string[])].sort();
}
function sameScopeSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((scope) => right.includes(scope));
}
function text(value: unknown): string {
  if (typeof value !== 'string' || !value || value.length > 1024) throw new Denied(400);
  return value;
}
const recoveryEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emailChangeOperation = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const emailChangeProof = /^[A-Za-z0-9_-]{43}$/;
const emailChangeFields = {
  '/email-change/status': [],
  '/email-change/start': ['new_email', 'operation_id'],
  '/email-change/prove': ['operation_id', 'purpose', 'proof'],
  '/email-change/apply': ['operation_id'],
} as const;

const securityFreshAuthenticationSeconds = 600;
const authenticatorSettings = {
  '/authenticator/status': [],
  '/authenticator/setup': ['reviewed_account_id', 'factor_id', 'code'],
  '/authenticator/confirm': ['reviewed_account_id', 'factor_id', 'setup_id', 'code'],
  '/authenticator/rotate': ['reviewed_account_id', 'factor_id', 'code'],
  '/authenticator/disable': ['reviewed_account_id', 'factor_id', 'code'],
} as const;
type AuthenticatorSettingsPath = keyof typeof authenticatorSettings;
function isAuthenticatorSettingsPath(path: string): path is AuthenticatorSettingsPath {
  return Object.hasOwn(authenticatorSettings, path);
}

function isEmailChangePath(value: string): value is keyof typeof emailChangeFields {
  return Object.hasOwn(emailChangeFields, value);
}

function recoveryStartRequest(body: Record<string, unknown>): { email: string; continuation?: 'website' } {
  fields(body, ['email', 'continuation']);
  const email = text(body.email).toLowerCase();
  if (email.length > 254 || !recoveryEmail.test(email)) throw new Denied(400);
  const { continuation } = body;
  if (continuation !== undefined && continuation !== 'website') throw new Denied(400);
  return continuation ? { email, continuation } : { email };
}
function fields(body: Record<string, unknown>, names: string[]): void {
  if (Object.keys(body).some((key) => !names.includes(key))) throw new Denied(400);
}
function json(data: unknown, status = 200, cookies: string[] = []): Response {
  return jsonText(JSON.stringify(data), status, cookies);
}
function jsonText(body: string, status: number, cookies: string[] = []): Response {
  const headers = new Headers({
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(body, { status, headers });
}
function authenticatorRefusal(error: AuthenticatorDenied): Response {
  const response = json({ error: error.error }, error.status);
  if (error.status === 429) response.headers.set('retry-after', '300');
  return response;
}
function recoveryJson(data: unknown, status = 200): Response {
  const body = JSON.stringify(data);
  const maxBytes = status === 200 ? recoveryResponseByteBounds.acknowledgement : recoveryResponseByteBounds.nativeError;
  if (
    body === undefined ||
    !isRecoveryResponseProjection(data, status) ||
    new TextEncoder().encode(body).byteLength > maxBytes
  )
    throw new RecoveryProjectionError();
  return jsonText(body, status);
}
async function bodyOf(
  request: {
    headers: { get(name: string): string | null };
    body: { getReader(): ReadableStreamDefaultReader<Uint8Array> } | null;
  },
  limit = 16384,
): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json') throw new Denied(415);
  if (Number(request.headers.get('content-length') ?? 0) > limit) throw new Denied(413);
  // Bound the streamed body too; Content-Length is not evidence of its size.
  const reader = request.body?.getReader();
  if (!reader) throw new Denied(400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Denied(413);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Denied(400);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Denied(400);
  return parsed as Record<string, unknown>;
}

export async function createAuthService(options: AuthServiceOptions): Promise<AuthService> {
  return buildAuthService(
    options.restoredGeneration
      ? {
          ...options,
          restoredGeneration: { ...options.restoredGeneration, receiving: options.trustedAccess },
        }
      : options,
  );
}

export async function buildAuthService(options: AuthServiceOptions): Promise<AuthService> {
  const kindConsentReceiver = options.kindConsentReceiver ?? options.restoredGeneration?.kindConsentReceiver;
  const kindConsent = createKindConsentParticipant({
    database: options.database,
    ...(kindConsentReceiver ? { receiver: kindConsentReceiver } : {}),
  });
  if (options.restoredGeneration) {
    const fenced = await kindConsent.writer.fenceAll({
      transitionKey: `kind-consent:restore:${options.restoredGeneration.generation}`,
      operation: 'restore-admission',
      identity: options.restoredGeneration.generation,
    });
    if (fenced.status !== 'applied') throw new AuthRestoreAdmissionError('source-consumer-pending');
  }
  await requireRestoredAuthAdmission(options.database, options.restoredGeneration, options.emailChangeDelivery);
  installNativeRoleProducer(options.database);
  await installNativeRoleCoverage(options.database);
  const { trustedAccess } = options;
  const trustedNowSeconds = () => {
    let now: Date;
    try {
      now = options.clock === undefined ? new Date() : options.clock();
    } catch {
      throw new APIError('SERVICE_UNAVAILABLE', { message: 'Authentication temporarily unavailable' });
    }
    const milliseconds = now instanceof Date ? now.getTime() : Number.NaN;
    if (!Number.isFinite(milliseconds))
      throw new APIError('SERVICE_UNAVAILABLE', { message: 'Authentication temporarily unavailable' });
    return Math.floor(milliseconds / 1000);
  };
  const scopeLimit = securityScopeLimit(options.siteActions?.keys());
  securityResponseByteBudgets(scopeLimit);
  const scopes = (value: unknown) => normalizeScopes(value, scopeLimit);
  const authority = clientAuthority(
    options.database,
    trustedAccess,
    () => {
      throw new Denied();
    },
    scopes,
    kindConsent.writer,
  );
  const { database, withIssuance, withConsent, afterIssuance, materialize } = authority;
  const bindingCookies = browserBinding(database, options.issuer);
  const inventory = securityInventory(database, options.secret, options.issuer, trustedNowSeconds, scopeLimit);
  const authIssuer = issuerOrigin(options.issuer);
  const audience = new URL(options.audience);
  if (audience.protocol !== 'https:') throw new Error('The API audience must be an HTTPS URL');
  if (!options.secret || options.secret.length < 32)
    throw new Error('Configure a persistent Better Auth secret of at least 32 characters');
  const signer = await createSigner(database, options.signing);
  const retireWorkflowCopy = async (id: string, invocation = createAuthRetentionInvocation()) => {
    await completeCopy(database, id, undefined, invocation);
    return eraseCopy(database, id, invocation);
  };
  const workflowRetention = createAuthWorkflowRetention(database, retireWorkflowCopy);
  // Object identity, source and scope belong to this instance. No caller can
  // install a brand, and inherited async contexts lose authority on callback exit.
  const proofSources = new WeakMap<SessionProof, { id: string; expiresAt: number }>();
  const proofScope = new AsyncLocalStorage<{ proof: SessionProof; live: boolean }>();
  const binding = new AsyncLocalStorage<Binding>();
  const emailChanges = createEmailChangeStore(database, options.secret);
  const authenticator = createAuthenticatorStore(options.secret, trustedNowSeconds);
  const social = options.social
    ? createSocialFlow({ providers: options.social, issuer: options.issuer, secret: options.secret, database })
    : undefined;
  const authenticatorFloor = new AsyncLocalStorage<{ input: AuthenticatorFloorRequest; live: boolean }>();
  const emailChange =
    trustedAccess.authorizeEmailChange && trustedAccess.confirmEmailChange && trustedAccess.completeEmailChange
      ? emailChangeCommand(
          emailChanges,
          {
            authorizeEmailChange: trustedAccess.authorizeEmailChange.bind(trustedAccess),
            confirmEmailChange: trustedAccess.confirmEmailChange.bind(trustedAccess),
            completeEmailChange: trustedAccess.completeEmailChange.bind(trustedAccess),
          },
          options.emailChangeDelivery,
          options.issuer,
        )
      : undefined;
  let emailChangeAfterAccountId = '';
  const recoveryBinding = recoveryDelivery(
    database,
    options.recoveryDelivery,
    options.issuer,
    async (connection, reset) => {
      const owner = await lockEmailChangeOwner(connection, reset.accountId);
      if (!owner || owner.email !== reset.email || owner.emailChangeApplying) throw new Denied();
      await requireStandardRecovery(connection, reset.accountId);
      const current = await recoveryAccount(reset.accountId);
      if (current.authnEpoch !== reset.epoch) throw new Denied();
    },
  );
  // Native router admission runs before this private alias dispatch hook. A
  // request cannot install it through a header, body or native endpoint name.
  const attemptDispatch = new AsyncLocalStorage<() => Promise<Response>>();
  const proofHash = (token: string) => createHash('sha256').update(token).digest('hex');
  async function fenceKindConsentErasure(
    obligationId: string,
    _restoreGeneration?: string,
    receivingDeadline = Date.now() + 5000,
  ) {
    // Receiving availability cannot hold already-authorized source cleanup.
    // No binding means no current closure, even when ordinary erasure completes.
    await beginAuthReceivingClosure(database, trustedAccess, obligationId, receivingDeadline).catch(() => false);
    const changed = await kindConsent.writer.fenceAll({
      transitionKey: `kind-consent:erasure:${digestOf(obligationId)}`,
      operation: 'erasure-drain',
      identity: obligationId,
    });
    if (changed.status !== 'applied') throw new Denied(503);
  }

  const credentials = credentialEffects(database, options.secret);
  const barrierProofs = createBarrierProofVerifier({ database });
  const recoveryEstablishment = createRecoveryEstablishmentVerifier({ database });
  const digestOf = (value: unknown) => proofHash(JSON.stringify(value));
  // This private writer is reachable only after native session/consent validation
  // or exact native recovery consumption. No HTTP evidence can call it directly.
  async function publishBarrier(
    connection: PoolClient,
    purpose: BarrierProof['purpose'],
    accountId: string,
    previousEpoch: number,
    operationKey: string,
    evidence: unknown[],
    sourceExpiry: Date,
    existingOnly = false,
  ) {
    const digest = digestOf(evidence);
    const reference = digestOf(['auth-barrier-reference-v1', operationKey, digest]);
    if (!existingOnly)
      await connection.query(
        `INSERT INTO auth_barrier_proof(reference,account_id,purpose,previous_epoch,operation_key,digest,evidence,expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,LEAST($8,statement_timestamp()+interval '5 minutes'))
         ON CONFLICT (account_id,purpose,operation_key) DO NOTHING`,
        [reference, accountId, purpose, previousEpoch, operationKey, digest, JSON.stringify(evidence), sourceExpiry],
      );
    const row = (
      await connection.query(
        `SELECT reference FROM auth_barrier_proof WHERE account_id=$1 AND purpose=$2 AND operation_key=$3
       AND previous_epoch=$4 AND digest=$5 AND reference=$6 AND applied_at IS NULL AND expires_at>statement_timestamp()`,
        [accountId, purpose, operationKey, previousEpoch, digest, reference],
      )
    ).rows[0];
    if (!row) throw new Denied();
    return { reference, accountId, purpose, previousEpoch, operationKey };
  }
  async function applyBarrier(
    connection: PoolClient,
    reference: string,
    receipt: InvalidationReceipt,
    purpose: BarrierProof['purpose'],
  ) {
    if (
      !(
        await connection.query(
          `UPDATE auth_barrier_proof SET applied_at=statement_timestamp() WHERE reference=$1
       AND applied_at IS NULL AND expires_at>statement_timestamp() RETURNING reference`,
          [reference],
        )
      ).rowCount
    )
      throw new Denied();
    await connection.query(
      'INSERT INTO auth_effect_receipt (receipt_id,account_id,purpose,minimum_authn_epoch) VALUES ($1,$2,$3,$4)',
      [receipt.receiptId, receipt.accountId, purpose, receipt.minimumAuthnEpoch],
    );
  }

  // A barrier fences its account, so only the steps that finish a committed barrier may read it fenced.
  async function activeActor(accountId: string, barrier = false, signIn = false): Promise<AccessAccount> {
    const account =
      (await trustedAccess.readAccount(accountId, signIn ? 'signin' : undefined)) ??
      (barrier ? await trustedAccess.readFencedAccount(accountId) : null);
    if (
      !account ||
      account.accountId !== accountId ||
      account.kind !== 'actor' ||
      !Number.isSafeInteger(account.authnEpoch) ||
      account.authnEpoch < 0
    )
      throw new Denied();
    if (account.state === 'suspended') throw new AccountSuspended(account);
    if (account.state !== 'active' || (account.fenced === true && !barrier)) throw new Denied();
    return account;
  }
  // A suspended human may still prove a credential, but only the session hook can disclose the refusal.
  async function credentialActor(accountId: string): Promise<AccessAccount> {
    try {
      return await activeActor(accountId, false, true);
    } catch (error) {
      if (error instanceof AccountSuspended && !error.account.automated) return error.account;
      throw error;
    }
  }
  async function sessionBinding<T>(selected: Binding, callback: () => Promise<T>): Promise<T> {
    const context = { ...selected };
    // Better Auth serializes APIError into its response; retain the typed refusal for our public aliases.
    const result = await binding.run(context, callback);
    if (context.refusal) throw context.refusal;
    return result;
  }
  async function nativeAuthenticatorTransaction<T>(clientId: string, work: (connection: PoolClient) => Promise<T>) {
    const { adapter } = await getContext();
    return withIssuance(clientId, () =>
      runWithTransaction(adapter, async () => {
        // The issuance proxy puts native adapter work and factor SQL on one
        // connection. Better Auth's nested operations join this transaction.
        const connection = await database.connect();
        try {
          await connection.query("SET LOCAL lock_timeout = '2s'");
          return await work(connection);
        } finally {
          connection.release();
        }
      }),
    );
  }
  async function requireAuthenticatorGrant(accountId: string, epoch: number, deadline: number) {
    if (!(await trustedAccess.authenticator?.admit(accountId, epoch, deadline)))
      throw new AuthenticatorDenied('platform_closed', 403);
  }
  async function chargeAuthenticatorProof(accountId: string) {
    const key = createHmac('sha256', options.secret)
      .update(JSON.stringify(['authenticator-proof-v1', options.issuer, accountId]))
      .digest('hex');
    const result = await chargeAccountAttempt(database, accountId, key, 300, 5);
    if (result.rows[0]?.allowed !== true) throw new AuthenticatorDenied('authentication_denied', 429);
  }
  async function interactiveSignIn(
    selected: Binding,
    native: () => Promise<Response>,
    project = established,
  ): Promise<Response> {
    const attempt = { ...selected };
    const response = await binding.run(attempt, native);
    // Commit the provider's primary challenge consumption on an ordinary refusal.
    if (attempt.refusal) return json({ error: 'account_suspended', code: attempt.refusal.body?.code }, 403);
    if (attempt.authenticatorFailure) return authenticatorRefusal(attempt.authenticatorFailure);
    if (attempt.pendingLogin) return json(attempt.pendingLogin, 202);
    if (attempt.challenge) return json({ status: 'second_factor_required', challenge_id: attempt.challenge }, 202);
    return project(response);
  }
  async function provisioningAccount(
    accountId: string,
    commandReference: string,
  ): Promise<AccessAccount & { registrationId?: string; expiresAt?: string }> {
    const reader = trustedAccess.readProvisioningAccount;
    // Only isolated trusted-port fixtures may omit the dedicated production reader.
    const account: (AccessAccount & { registrationId?: string; expiresAt?: string }) | null = reader
      ? await reader.call(trustedAccess, accountId, commandReference)
      : await trustedAccess.readAccount(accountId);
    if (
      !account ||
      account.accountId !== accountId ||
      account.kind !== 'actor' ||
      account.state !== 'pending' ||
      account.fenced ||
      typeof account.automated !== 'boolean' ||
      !Number.isSafeInteger(account.authnEpoch) ||
      account.authnEpoch <= 0 ||
      ((reader || account.registrationId !== undefined) &&
        (typeof account.registrationId !== 'string' || account.registrationId.length === 0)) ||
      ((reader || account.expiresAt !== undefined) &&
        (typeof account.expiresAt !== 'string' ||
          !Number.isFinite(Date.parse(account.expiresAt)) ||
          Date.parse(account.expiresAt) <= Date.now()))
    )
      throw new Denied();
    return account;
  }
  async function clientFor(clientId: string, status = 401): Promise<Client> {
    // Cookie, actor-key and operator issuance cannot authenticate a confidential
    // OAuth client. Their registry identities are reserved for bootstrap.
    if (
      clientId === WEBSITE_CLIENT_ID ||
      clientId === VAULT_WEB_CLIENT_ID ||
      (clientId === AUTH_READING_PREVIEW_CLIENT_ID && !trustedAccess.readConnectReadingPreview) ||
      (clientId === 'rezics-vault-grantor' && options.installedWebClients?.vault === false) ||
      isDeveloperClientId(clientId)
    )
      throw new Denied(status);
    const result = await database.query<Client>(
      `SELECT client_id, CASE WHEN display_name_writer=1 THEN display_name END AS display_name, first_party, scopes
       FROM auth_client WHERE client_id=$1 AND disabled=false AND NOT erasure_fenced
        AND EXISTS (SELECT 1 FROM auth_client_coverage v WHERE v.client_id=auth_client.client_id AND v.ready)
        AND NOT EXISTS (SELECT 1 FROM auth_client_reduction r WHERE r.client_id=auth_client.client_id)`,
      [clientId],
    );
    if (!result.rows[0]) throw new Denied(status);
    return result.rows[0];
  }
  async function allowed(accountId: string, selected: Binding): Promise<Client> {
    if (
      selected.scopes.includes('media:complete') ||
      (selected.clientId === PUBLISHER_CLIENT_ID &&
        (selected.opening ||
          (selected.method !== undefined && selected.method !== 'private_key_jwt') ||
          !sameScopeSet(selected.scopes, PUBLISHER_SCOPES))) ||
      (selected.clientId === PLATFORM_ADMIN_PROFILE.client_id &&
        (!trustedAccess.platformAdmin ||
          selected.opening ||
          (selected.method !== undefined && selected.method !== 'pop' && selected.method !== 'pop otp mfa') ||
          !sameScopeSet(selected.scopes, PLATFORM_ADMIN_PROFILE.scope))) ||
      (selected.clientId === AUTH_READING_PREVIEW_CLIENT_ID &&
        (selected.opening ||
          selected.method === 'private_key_jwt' ||
          selected.method === 'operator' ||
          !sameScopeSet(selected.scopes, [...AUTH_READING_PREVIEW_SCOPES]))) ||
      (isDeviceClientId(selected.clientId) && !selected.deviceEvidence)
    )
      throw new Denied();
    const client = await clientFor(selected.clientId);
    if (selected.scopes.some((scope) => !client.scopes.includes(scope))) throw new Denied();
    const result = await database.query<{ scopes: string[]; pending_scopes: string[] | null }>(
      'SELECT scopes,pending_scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2',
      [accountId, selected.clientId],
    );
    const consent = result.rows[0];
    // An approved operator opening is the managing person's consent act, so it needs no stored consent;
    // issuance records it. Only a reduction in progress still bounds it.
    const consentRequired = selected.opening
      ? consent?.pending_scopes != null
      : !client.first_party || consent?.pending_scopes != null;
    if (
      (consentRequired && (!consent || selected.scopes.some((scope) => !consent.scopes.includes(scope)))) ||
      (consent?.pending_scopes && selected.scopes.some((scope) => !consent.pending_scopes!.includes(scope)))
    )
      throw new Denied();
    if (binding.getStore()) await materialize(accountId, selected.clientId, client.scopes, client.first_party);
    return client;
  }
  // Consent via issuance: the consumed opening is the managing person's consent act for its client and
  // scopes. It adds to the stored consent and never narrows it; only the reduction barrier does that.
  async function recordOpeningConsent(accountId: string, selected: Binding) {
    if ((await clientFor(selected.clientId)).first_party) return;
    const previous = await withConsent(
      accountId,
      selected.clientId,
      async (connection) =>
        (
          await connection.query<{ scopes: string[]; revision: string; pending_reference: string | null }>(
            'SELECT scopes,revision::text,pending_reference FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
            [accountId, selected.clientId],
          )
        ).rows[0] ?? null,
    );
    const previousScopes = previous?.scopes ?? [];
    const granted = [...new Set([...previousScopes, ...selected.scopes])].sort();
    const expectedRevision = previous?.revision ?? '0';
    const sameScopes = (left: readonly string[], right: readonly string[]) =>
      JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
    const transitionKey = `kind-consent:opening:${createHash('sha256')
      .update(JSON.stringify([accountId, selected.clientId, expectedRevision, granted]))
      .digest('hex')}`;
    await afterIssuance(async () => {
      const changed = await kindConsent.writer.change({
        transitionKey,
        kind: 'consent',
        accountId,
        clientId: selected.clientId,
        target: { operation: 'consent-upsert', scopes: granted, pendingScopes: null, pendingReference: null },
        async apply(connection) {
          const current =
            (
              await connection.query<{ scopes: string[]; revision: string; pending_reference: string | null }>(
                'SELECT scopes,revision::text,pending_reference FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
                [accountId, selected.clientId],
              )
            ).rows[0] ?? null;
          if (
            (current?.revision ?? '0') !== expectedRevision ||
            !sameScopes(current?.scopes ?? [], previousScopes) ||
            current?.pending_reference !== (previous?.pending_reference ?? null)
          )
            return;
          await connection.query(
            `INSERT INTO auth_consent (account_id,client_id,scopes) VALUES ($1,$2,$3)
             ON CONFLICT (account_id,client_id) DO UPDATE SET scopes=EXCLUDED.scopes
             WHERE auth_consent.pending_reference IS NULL`,
            [accountId, selected.clientId, granted],
          );
        },
      });
      if (changed.status !== 'applied') throw new Denied(503);
    });
  }
  async function readDeviceClient(clientId: DeviceClientId) {
    const client = (
      await database.query<{ scopes: string[]; display_name: string | null }>(
        `SELECT c.scopes,CASE WHEN c.display_name_writer=1 THEN c.display_name END AS display_name
         FROM auth_client c JOIN auth_client_coverage v USING (client_id)
         WHERE c.client_id=$1 AND c.first_party AND NOT c.disabled AND NOT c.erasure_fenced AND v.ready
           AND NOT EXISTS (SELECT 1 FROM auth_client_reduction r WHERE r.client_id=c.client_id)`,
        [clientId],
      )
    ).rows[0];
    if (!client || !sameScopeSet(client.scopes, deviceScopeCeiling(clientId))) return null;
    if (clientId === PERSONAL_AGENT_CLIENT_ID && client.display_name !== PERSONAL_AGENT_NAME) return null;
    return {
      displayName: securityDisplay(client.display_name, securityResponseLimits.displayName) ?? 'REZICS Library',
    };
  }

  const device = deviceAuthorization({
    issuer: options.issuer,
    audience: options.audience,
    secret: options.secret,
    database,
    access: trustedAccess,
    readForm: readOAuthForm,
    readJson: bodyOf,
    readClient: readDeviceClient,
    async browserEvidence(headers) {
      const proof = await humanProof(headers);
      if (!isInteractiveDeviceSource(proof)) throw new Denied(403);
      return { id: proofSources.get(proof)!.id, proof };
    },
    async browserLabel({ proof }) {
      const identity = await readNativeAccountIdentity(database, proof.account_id);
      return identity.email ?? identity.account_id;
    },
    sourceEvidence: deviceSourceEvidence,
    mint: mintDeviceSession,
    withIssuance,
    withConsent,
    signDeviceToken: (claims) => signer.signProtocol(claims, { typ: 'at+jwt' }),
    getJwks: signer.getJwks,
  });
  const website = websiteRoutes({
    options,
    scopeLimit,
    database,
    materialize,
    native: getAuth,
    withIssuance,
    sessionProof,
    getJwks: signer.getJwks,
    device,
  });
  function nativeAuth() {
    return betterAuth({
      // Producer installation belongs to the original pool. Lazy native init
      // may run inside issuance, where the proxy's connect is a held lease;
      // capturing it would make subsequent requests share that same socket.
      ...betterAuthOptions(database, options.issuer, options.secret, options.database),
      emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        resetPasswordTokenExpiresIn: 300,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: recoveryBinding.send,
      },
      plugins: [
        credentialOwnerSchema,
        passkeyPlugin(options.issuer),
        nativeVerificationPlugin,
        nativeSessionLimits(database),
        jwt({
          disableSettingJwtHeader: true,
          jwks: { remoteUrl: `${options.issuer}/.well-known/jwks.json`, keyPairConfig: { alg: 'ES256' } },
          jwt: {
            issuer: options.issuer,
            sign: async (payload, header) =>
              signer.signProtocol(
                header?.typ === 'at+jwt' ? await website.accessClaims(payload) : await website.idClaims(payload),
                header,
              ),
          },
        }),
        website.plugin,
        // Authorization validates against the registered client's scopes on every
        // request, so the provider list holds protocol scopes only.
        websiteProvider(authIssuer, ['openid', 'offline_access'], website.claims),
        {
          id: 'trusted-establishment',
          async onRequest() {
            const dispatch = attemptDispatch.getStore();
            if (dispatch) return { response: await dispatch() };
          },
          endpoints: {
            establish: createAuthEndpoint('/trusted-establishment', { method: 'POST' }, async (ctx) => {
              const selected = binding.getStore();
              if (!selected?.subjectId) throw new APIError('UNAUTHORIZED');
              const user = await ctx.context.internalAdapter.findUserById(selected.subjectId);
              if (!user) throw new APIError('UNAUTHORIZED');
              // Session establishment joins an active ceremony transaction.
              // A standalone operator opening owns its transaction here.
              await runWithTransaction(ctx.context.adapter, async () => {
                const session = await ctx.context.internalAdapter.createSession(user.id);
                if (!session) throw new APIError('UNAUTHORIZED');
                if (selected.installation) {
                  await database.query(
                    'INSERT INTO auth_installation_session(session_id,installation_id,temporary,vault_handoff,vault_deadline) VALUES($1,$2,$3,$4,$5)',
                    [
                      session.id,
                      selected.installation.id,
                      selected.installation.temporary,
                      selected.installation.handoff ?? null,
                      selected.installation.deadline ?? null,
                    ],
                  );
                }
                if (selected.opening) {
                  await database.query(
                    'INSERT INTO auth_session_opening (session_id, subject_account_id, acting_human_id, operator_account_id, receipt_id) VALUES ($1,$2,$3,$4,$5)',
                    [
                      session.id,
                      user.id,
                      selected.opening.actingHumanId,
                      selected.opening.operatorAccountId,
                      selected.opening.receiptId,
                    ],
                  );
                  await recordOpeningConsent(user.id, selected);
                }
                await setSessionCookie(ctx, { session, user }, selected.installation?.temporary);
              });
              return ctx.json({ success: true });
            }),
          },
        },
      ],
      databaseHooks: {
        verification: recoveryBinding.hooks,
        session: {
          delete: { before: website.beforeDeleteSession },
          create: {
            before: async (session) => {
              // Only verified credentials or a consumed Access opening install this context.
              const selected = binding.getStore();
              if (!selected) throw new APIError('UNAUTHORIZED', { message: 'Trusted session establishment required' });
              try {
                const account = await activeActor(session.userId, false, !selected.opening);
                if (
                  (selected.emailAdmission && (!selected.subjectId || selected.epoch === undefined)) ||
                  (selected.subjectId && selected.subjectId !== session.userId) ||
                  (selected.epoch !== undefined && selected.epoch !== account.authnEpoch)
                )
                  throw new Denied();
                const method = selected.method ?? 'pwd';
                const federated = method === 'federated' || method === 'federated otp mfa';
                if (federated && (account.automated || selected.clientId !== 'login' || selected.scopes.length))
                  throw new Denied();
                if (
                  selected.clientId === PUBLISHER_CLIENT_ID &&
                  (!account.automated ||
                    method !== 'private_key_jwt' ||
                    selected.opening ||
                    !selected.publisherVersion ||
                    selected.publisherVersion !== account.operatorVersion)
                )
                  throw new Denied();
                if (
                  selected.clientId === PLATFORM_ADMIN_PROFILE.client_id &&
                  method !== 'pop' &&
                  method !== 'pop otp mfa'
                )
                  throw new Denied();
                // A device exchange carries a verified source session, rather than a new primary ceremony.
                if (!selected.deviceEvidence && !selected.installation && !selected.opening) {
                  const attempt = selected.primaryAttempt;
                  if (attempt) {
                    const owner = await lockEmailChangeOwner(attempt.connection, account.accountId);
                    if (!owner || owner.emailChangeApplying) throw new Denied();
                  }
                  const current = await policy(database, account.accountId);
                  if (current) {
                    if (method !== 'pop' || !attempt) throw new Denied();
                    selected.pendingLogin = await startLogin(
                      attempt.connection,
                      options.issuer,
                      {
                        accountId: account.accountId,
                        clientId: selected.clientId,
                        scopes: selected.scopes,
                        epoch: account.authnEpoch,
                        sessionId: attempt.previousId,
                      },
                      current,
                      securityDisplay(session.userAgent, securityResponseLimits.userAgent) || 'Browser',
                    );
                    throw new APIError('UNAUTHORIZED');
                  }
                }
                const client = await allowed(account.accountId, selected);
                if (federated && !client.first_party) throw new Denied();
                if (
                  !selected.deviceEvidence &&
                  !selected.installation &&
                  (method === 'pwd' || method === 'pop' || method === 'federated')
                ) {
                  const attempt = selected.primaryAttempt;
                  const factor = await authenticator.status(database, account.accountId);
                  if (factor) {
                    if (!attempt) throw new Denied();
                    await requireAuthenticatorGrant(account.accountId, account.authnEpoch, attempt.deadline);
                    const handle = await authenticator.issueChallenge(attempt.connection, {
                      accountId: account.accountId,
                      factorId: factor.factorId,
                      epoch: account.authnEpoch,
                      clientId: selected.clientId,
                      scopes: selected.scopes,
                      primary: method,
                      sessionId: attempt.previousId,
                    });
                    if (!handle) throw new AuthenticatorDenied('authentication_denied', 429);
                    selected.challenge = handle;
                    // The installed provider has verified the primary credential.
                    // Refuse INSERT before Better Auth can write or send a session.
                    throw new APIError('UNAUTHORIZED');
                  }
                }
                if (selected.opening) {
                  if (!account.automated || Date.parse(selected.opening.expiresAt) <= Date.now()) throw new Denied();
                  const human = await activeActor(selected.opening.actingHumanId);
                  if (human.automated || human.authnEpoch > selected.opening.humanEpoch) throw new Denied();
                }
                return {
                  data: {
                    ...session,
                    ...(selected.installation?.temporary ? { expiresAt: new Date(Date.now() + 600000) } : {}),
                    userAgent: securityDisplay(session.userAgent, securityResponseLimits.userAgent),
                    clientId: selected.clientId,
                    grantedScope: selected.scopes.join(' '),
                    authnEpoch: account.authnEpoch,
                    authTime: selected.authTime ?? trustedNowSeconds(),
                    authMethods: selected.deviceEvidence?.amr.join(' ') ?? selected.method ?? 'pwd',
                  },
                };
              } catch (error) {
                if (error instanceof AccountSuspended && !error.account.automated && !selected.opening) {
                  selected.refusal = new SuspendedSignIn();
                  throw selected.refusal;
                }
                if (error instanceof APIError) throw error;
                if (error instanceof AuthenticatorDenied) {
                  selected.authenticatorFailure = error;
                  throw new APIError('FORBIDDEN');
                }
                if (error instanceof Denied) throw new APIError('UNAUTHORIZED', { message: 'Authentication denied' });
                throw new APIError('SERVICE_UNAVAILABLE', { message: 'Authentication temporarily unavailable' });
              }
            },
          },
        },
      },
    });
  }
  // Public JWKS needs only the signer. Defer the provider's background schema
  // introspection until a native credential/session operation actually needs it.
  let native: ReturnType<typeof nativeAuth> | undefined;
  function getAuth() {
    return (native ??= nativeAuth());
  }
  async function getContext() {
    return getAuth().$context;
  }

  async function sessionProof(headers: Headers): Promise<SessionProof> {
    const result = await getAuth().api.getSession({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
    if (!result || !(await bindingCookies.permits(result.session.id, headers))) throw new Denied();
    return nativeSessionProof(result.session);
  }

  type NativeSessionEvidence = {
    id: string;
    userId: string;
    clientId: string;
    grantedScope: string;
    authnEpoch: number;
    authTime: number;
    authMethods: string;
    expiresAt: Date;
  };

  async function nativeSessionProof(session: NativeSessionEvidence): Promise<SessionProof> {
    const account = await activeActor(session.userId);
    // Never replace a session epoch with the current floor. Only verified establishment installs it.
    if (
      session.expiresAt.getTime() <= Date.now() ||
      !Number.isSafeInteger(session.authnEpoch) ||
      session.authnEpoch < account.authnEpoch ||
      (session.clientId === PUBLISHER_CLIENT_ID && (!account.automated || session.authMethods !== 'private_key_jwt')) ||
      !Number.isSafeInteger(session.authTime) ||
      session.authTime > trustedNowSeconds() ||
      (!isSignInAuthenticationMethods(session.authMethods.split(' ')) &&
        session.authMethods !== 'private_key_jwt' &&
        session.authMethods !== 'operator')
    )
      throw new Denied();
    const granted = session.grantedScope ? scopes(session.grantedScope.split(' ')) : [];
    await allowed(account.accountId, { clientId: session.clientId, scopes: granted });
    const proof: SessionProof = {
      account_id: securityId(account.accountId),
      client_id: securityId(session.clientId),
      scope: granted,
      authn_epoch: session.authnEpoch,
      auth_time: session.authTime,
      amr: session.authMethods.split(' '),
    };
    Object.freeze(proof.scope);
    Object.freeze(proof.amr);
    Object.freeze(proof);
    proofSources.set(proof, { id: session.id, expiresAt: session.expiresAt.getTime() });
    return proof;
  }

  function isBrowserSession(proof: SessionProof) {
    return !isDeviceClientId(proof.client_id) && isSignInAuthenticationMethods(proof.amr);
  }
  function isInteractiveDeviceSource(proof: SessionProof) {
    return (
      !isDeviceClientId(proof.client_id) &&
      proof.amr.some((method) => method === 'pwd' || method === 'pop' || method === 'hwk')
    );
  }
  async function deviceSourceEvidence(id: string) {
    const session = (
      await database.query<NativeSessionEvidence>(
        `SELECT id,"userId","clientId","grantedScope","authnEpoch","authTime","authMethods","expiresAt"
         FROM session WHERE id=$1`,
        [id],
      )
    ).rows[0];
    if (!session) throw new Denied();
    const proof = await nativeSessionProof(session);
    if (!isInteractiveDeviceSource(proof)) throw new Denied();
    return { id, proof };
  }
  async function mintDeviceSession(
    clientId: DeviceClientId,
    source: { id: string; proof: SessionProof },
    recheckPlatform: () => Promise<void>,
    consume: () => Promise<void>,
    scope: string[],
    lifetime: number,
    establish: (id: string) => Promise<DeviceTokens>,
  ) {
    const ctx = await getContext();
    const accountId = source.proof.account_id;
    const epoch = source.proof.authn_epoch;
    const authTime = source.proof.auth_time;
    const methods = source.proof.amr.join(' ');
    // The empty device consent marker enrolls this owner in the shared client reduction barrier.
    await withIssuance(clientId, async () => {
      if (!(await readDeviceClient(clientId))) throw new Denied();
      await materialize(accountId, clientId, [...deviceScopeCeiling(clientId)], true);
    });
    await recheckPlatform();
    return withIssuance(clientId, () =>
      runWithTransaction(ctx.adapter, async () => {
        if (!(await readDeviceClient(clientId))) throw new Denied();
        const consent = await database.query(
          `SELECT 1 FROM auth_consent WHERE account_id=$1 AND client_id=$2
           AND cardinality(scopes)=0 AND pending_scopes IS NULL AND pending_reference IS NULL`,
          [accountId, clientId],
        );
        if (!consent.rowCount) throw new Denied();
        // Native owner locking orders creation and revocation before locking the
        // single reviewed source session. It also bounds the Security inventory.
        await database.query('SELECT auth_assert_session_capacity($1,true)', [accountId]);
        const current = await database.query(
          `SELECT id FROM session WHERE id=$1 AND "userId"=$2 AND "authnEpoch"=$3
           AND "authTime"=$4 AND "authMethods"=$5 AND "clientId"=$6
           AND "grantedScope"=$7 AND "expiresAt">clock_timestamp() FOR SHARE`,
          [source.id, accountId, epoch, authTime, methods, source.proof.client_id, source.proof.scope.join(' ')],
        );
        if (!current.rowCount) throw new Denied();
        const installation = (
          await database.query<{ installation_id: string; temporary: boolean }>(
            'SELECT installation_id,temporary FROM auth_installation_session WHERE session_id=$1',
            [source.id],
          )
        ).rows[0];
        if (installation?.temporary || (!installation && (await policy(database, accountId)))) throw new Denied();
        await consume();
        const expiresAt = new Date((Math.floor(Date.now() / 1000) + lifetime) * 1000);
        const session = await sessionBinding(
          { clientId, scopes: scope, subjectId: accountId, epoch, authTime, deviceEvidence: source.proof },
          () =>
            ctx.internalAdapter.createSession(
              accountId,
              false,
              { expiresAt, userAgent: clientId === PERSONAL_AGENT_CLIENT_ID ? PERSONAL_AGENT_NAME : 'REZICS Library' },
              true,
            ),
        );
        if (!session) throw new Denied();
        if (installation)
          await database.query(
            'INSERT INTO auth_installation_session(session_id,installation_id,temporary) VALUES($1,$2,false)',
            [session.id, installation.installation_id],
          );
        return establish(session.id);
      }),
    );
  }

  async function owner(accountId: string): Promise<void> {
    // Existing owners need no lock. Taking the only pool connection and then reading
    // through the pool deadlocks a single-connection Auth host.
    if (await (await getContext()).internalAdapter.findUserById(accountId)) return;
    // Advisory locking makes concurrent first establishment use one native owner.
    const connection = await database.connect();
    try {
      await connection.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [`auth-owner:${accountId}`]);
      if (await (await getContext()).internalAdapter.findUserById(accountId)) return;
      await (
        await getContext()
      ).adapter.transaction(async (transaction) => {
        const now = new Date();
        await transaction.create({
          model: 'user',
          forceAllowId: true,
          data: {
            id: accountId,
            name: '',
            email: null,
            emailVerified: false,
            image: null,
            createdAt: now,
            updatedAt: now,
          },
        });
        await transaction.create({
          model: 'account',
          data: {
            userId: accountId,
            accountId,
            providerId: 'credential',
            password: null,
            createdAt: now,
            updatedAt: now,
          },
        });
      });
    } finally {
      await connection.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [`auth-owner:${accountId}`]);
      connection.release();
    }
  }
  async function humanProof(headers: Headers): Promise<SessionProof> {
    const human = await sessionProof(headers);
    if ((await activeActor(human.account_id)).automated || human.amr.includes('operator')) throw new Denied();
    return human;
  }
  async function readAccountIdentity(headers: Headers, includeActivity = false, deadline = Date.now() + 3000) {
    const initial = await humanProof(headers);
    const currentClient = async () => {
      const admitted = await database.query<{ first_party: boolean }>(
        'SELECT first_party FROM auth_client WHERE client_id=$1 AND disabled=false AND NOT erasure_fenced',
        [initial.client_id],
      );
      if (!admitted.rowCount) throw new Denied();
      return admitted.rows[0]!.first_party;
    };
    const same = (previous: SessionProof, current: SessionProof) => {
      if (
        previous.account_id !== current.account_id ||
        proofSources.get(previous)!.id !== proofSources.get(current)!.id ||
        previous.client_id !== current.client_id ||
        previous.authn_epoch !== current.authn_epoch ||
        previous.auth_time !== current.auth_time ||
        JSON.stringify(previous.scope) !== JSON.stringify(current.scope) ||
        JSON.stringify(previous.amr) !== JSON.stringify(current.amr)
      )
        throw new Denied();
    };
    // Preserve native client/consent issuance admission around the exact-self I/O.
    return withIssuance(initial.client_id, async () => {
      const human = await humanProof(headers);
      same(initial, human);
      const firstParty = await currentClient();
      const identity = await readNativeAccountIdentity(database, human.account_id);
      const unreviewed =
        includeActivity &&
        firstParty &&
        !isDeviceClientId(human.client_id) &&
        isInteractiveAuthenticationMethods(human.amr)
          ? await securityActivityPending(database, human.account_id)
          : null;
      // Private navigation hint for this human only. No admin session or token is created.
      const governor =
        unreviewed !== null &&
        !!trustedAccess.platformAdmin &&
        (await trustedAccess
          .platformAdmin({
            human,
            deadline,
            request: { operation: 'discover', viewerId: human.account_id },
          })
          .then(
            (result) => result.operation === 'discover' && result.viewerId === human.account_id,
            () => false,
          ));
      if ((await currentClient()) !== firstParty) throw new Denied();
      same(human, await humanProof(headers));
      return {
        identity: includeActivity ? { ...identity, unreviewed, ...(governor && { governor: true }) } : identity,
        federated: human.amr[0] === 'federated',
      };
    });
  }
  async function readSecurityInventory<T>(
    input: SecurityInventoryInput,
    read: (binding: SecurityCursorBinding, page: SecurityPageInput) => Promise<T>,
  ): Promise<T> {
    if (!input || typeof input !== 'object' || !(input.headers instanceof Headers)) throw new Denied(400);
    fields(input, ['headers', 'cursor', 'limit']);
    const { headers, ...query } = input;
    const page = securityPageInput(query);
    if (headers.get('origin') !== options.issuer || headers.get('sec-fetch-site') === 'cross-site')
      throw new Denied(403);
    const initial = await humanProof(headers);
    return withIssuance(initial.client_id, async () => {
      const human = await humanProof(headers);
      const binding: SecurityCursorBinding = {
        accountId: human.account_id,
        sessionId: proofSources.get(human)!.id,
        clientId: human.client_id,
        epoch: human.authn_epoch,
        scopes: human.scope,
      };
      const result = await read(binding, page);
      const current = await humanProof(headers);
      if (
        current.account_id !== binding.accountId ||
        current.authn_epoch !== binding.epoch ||
        proofSources.get(current)!.id !== binding.sessionId ||
        current.client_id !== binding.clientId ||
        JSON.stringify(current.scope) !== JSON.stringify(binding.scopes)
      )
        throw new Denied();
      return result;
    });
  }
  async function operatorOpening(session: { id: string; userId: string; authMethods: string }) {
    if (session.authMethods !== 'operator') throw new Denied();
    const opening = (
      await database.query<{ acting_human_id: string; receipt_id: string }>(
        'SELECT acting_human_id,receipt_id FROM auth_session_opening WHERE session_id=$1 AND subject_account_id=$2',
        [session.id, session.userId],
      )
    ).rows[0];
    if (!opening || (await activeActor(opening.acting_human_id)).automated) throw new Denied();
    return opening.receipt_id;
  }
  function freshAuthentication(human: SessionProof) {
    if (human.amr[0] === 'federated' || trustedNowSeconds() - human.auth_time > securityFreshAuthenticationSeconds)
      throw new StepUpRequired();
  }
  function interactiveSecuritySession(human: SessionProof) {
    return (
      (human.amr[0] === 'pwd' || human.amr[0] === 'pop') && human.scope.includes(AUTH_MANAGEMENT_SCOPES.security[0])
    );
  }
  async function revokeAllSessions(headers: Headers, reviewedSessionId: string) {
    const human = await humanProof(headers);
    if (proofSources.get(human)!.id !== reviewedSessionId) throw new Denied(409);
    if (!interactiveSecuritySession(human)) throw new StepUpRequired();
    freshAuthentication(human);
    // The Access floor retires live tokens first. A login established at a newer
    // epoch during cleanup belongs to a different sign-in and must survive.
    await website.invalidateReviewedSession(reviewedSessionId, human.account_id, human.authn_epoch);
    await withIssuance(human.client_id, () =>
      withConsent(human.account_id, human.client_id, async (connection) => {
        await connection.query('SELECT auth_assert_session_capacity($1,true)', [human.account_id]);
        await connection.query('DELETE FROM session WHERE "userId"=$1 AND "authnEpoch"<=$2', [
          human.account_id,
          human.authn_epoch,
        ]);
      }),
    );
    const { authCookies } = await getContext();
    return json(
      {},
      200,
      [authCookies.sessionToken, authCookies.sessionData, authCookies.dontRememberToken].map((cookie) =>
        serializeCookie(cookie.name, '', { ...cookie.attributes, maxAge: 0 }),
      ),
    );
  }

  async function revokeOtherSessions(headers: Headers, reviewedSessionId: string): Promise<number> {
    const initial = await humanProof(headers);
    if (proofSources.get(initial)!.id !== reviewedSessionId) throw new Denied(409);
    if (!interactiveSecuritySession(initial)) throw new StepUpRequired();
    freshAuthentication(initial);
    return withIssuance(initial.client_id, () =>
      withConsent(initial.account_id, initial.client_id, async (connection) => {
        // Session establishment takes this same owner lock. Use a subsequent
        // statement snapshot to include any establishment that won the lock.
        await connection.query('SELECT auth_assert_session_capacity($1,true)', [initial.account_id]);
        const current = await connection.query(
          `SELECT id FROM session
           WHERE id=$1 AND "userId"=$2 AND "expiresAt">clock_timestamp() FOR SHARE`,
          [reviewedSessionId, initial.account_id],
        );
        if (!current.rowCount) throw new Denied(409);
        const human = await humanProof(headers);
        if (
          proofSources.get(human)!.id !== reviewedSessionId ||
          human.account_id !== initial.account_id ||
          human.client_id !== initial.client_id
        )
          throw new Denied(409);
        if (!interactiveSecuritySession(human)) throw new StepUpRequired();
        freshAuthentication(human);
        // Do not advance the account epoch. The current session and its
        // Website families retain authority. Deleted sessions cannot refresh.
        const result = await connection.query<{ revoked: number }>(
          `WITH removed AS (
             DELETE FROM session
             WHERE id=ANY(ARRAY(
               SELECT id FROM session WHERE "userId"=$1 AND id<>$2 ORDER BY id LIMIT 63
             )) AND "userId"=$1 AND id<>$2
             RETURNING "expiresAt"
           )
           SELECT count(*)::int AS revoked FROM removed WHERE "expiresAt">statement_timestamp()`,
          [human.account_id, reviewedSessionId],
        );
        return result.rows[0]!.revoked;
      }),
    );
  }
  function freshCredentialProof(human: SessionProof, subjectId: string) {
    if (human.amr[0] === 'federated') throw new StepUpRequired();
    if (human.account_id === subjectId) freshAuthentication(human);
  }
  async function withEmailChangeReview<T>(
    headers: Headers,
    reviewed: { accountId: string; sessionId: string },
    action: (human: SessionProof, connection: PoolClient) => Promise<T>,
  ): Promise<T> {
    const initial = await humanProof(headers);
    if (initial.account_id !== reviewed.accountId || proofSources.get(initial)?.id !== reviewed.sessionId)
      throw new Denied(409);
    if (!interactiveSecuritySession(initial)) throw new StepUpRequired();
    freshAuthentication(initial);
    return withIssuance(initial.client_id, () =>
      withConsent(initial.account_id, initial.client_id, async (connection) => {
        const owner = await lockEmailChangeOwner(connection, initial.account_id);
        if (!owner?.email) throw new Denied(403);
        const held = await connection.query(
          `SELECT id FROM session
           WHERE id=$1 AND "userId"=$2 AND "expiresAt">clock_timestamp() FOR SHARE`,
          [reviewed.sessionId, reviewed.accountId],
        );
        const current = await humanProof(headers);
        if (
          !held.rowCount ||
          current.account_id !== reviewed.accountId ||
          proofSources.get(current)?.id !== reviewed.sessionId ||
          current.client_id !== initial.client_id ||
          current.authn_epoch !== initial.authn_epoch
        )
          throw new Denied(409);
        if (!interactiveSecuritySession(current)) throw new StepUpRequired();
        freshAuthentication(current);
        return action(current, connection);
      }),
    );
  }

  async function handleEmailChange(
    path: keyof typeof emailChangeFields,
    headers: Headers,
    body: Record<string, unknown>,
  ): Promise<Response> {
    if (headers.has('authorization')) throw new Denied(403);
    if (!emailChange) throw new Denied(503);
    fields(body, ['reviewed_account_id', 'reviewed_session_id', ...emailChangeFields[path]]);
    const accountId = text(body.reviewed_account_id);
    const sessionId = text(body.reviewed_session_id);
    const reviewed = { accountId, sessionId };
    const operationId = body.operation_id === undefined ? undefined : text(body.operation_id);
    if (operationId !== undefined && !emailChangeOperation.test(operationId)) throw new Denied(400);
    const cookie = await presentedSession(headers);
    if (!cookie) throw new Denied();
    if (cookie.session.id !== sessionId || cookie.session.userId !== accountId) throw new Denied(409);

    // The original signed session can resume its exact committed admission after
    // the epoch moves, without gaining authority to start or approve a new change.
    const selectedOperation = operationId === undefined ? { accountId } : { accountId, operationId };
    const exact = await emailChanges.read(selectedOperation);
    const continuation =
      exact?.sourceSessionId === sessionId &&
      exact.fromEpoch === cookie.session.authnEpoch &&
      (exact.state === 'applying' || exact.state === 'applied' || exact.state === 'complete')
        ? exact
        : null;
    if (path === '/email-change/status') {
      if (continuation) return json(emailChangeReply(continuation));
      if (!options.emailChangeDelivery) throw new Denied(503);
      return withEmailChangeReview(headers, reviewed, async (_human, connection) =>
        json(emailChangeReply(await emailChanges.read({ accountId }, connection))),
      );
    }
    if (path === '/email-change/start') {
      if (!options.emailChangeDelivery) throw new Denied(503);
      const newEmail = normalizeEmailChangeAddress(text(body.new_email).trim());
      if (!newEmail) throw new Denied(400);
      const started = await withEmailChangeReview(headers, reviewed, async (human, connection) => {
        await consumeConfirmation(connection, sessionId, accountId, 'email-start', body.new_email, headers);
        return emailChanges.start({ ...selectedOperation, fromEpoch: human.authn_epoch, newEmail }, connection);
      });
      if (!started) throw new Denied(409);
      if (!(await emailChange.sendChallenges(started.attempt, started.challenges))) throw new Denied(503);
      return json(emailChangeReply(started.attempt));
    }
    if (!operationId) throw new Denied(400);
    if (path === '/email-change/prove') {
      if (!options.emailChangeDelivery) throw new Denied(503);
      const { purpose } = body;
      const token = text(body.proof);
      if ((purpose !== 'current' && purpose !== 'new') || !emailChangeProof.test(token)) throw new Denied(400);
      const confirmed = await withEmailChangeReview(headers, reviewed, (human, connection) =>
        emailChanges.confirm({ accountId, operationId, fromEpoch: human.authn_epoch, purpose, token }, connection),
      );
      if (!confirmed) throw new Denied(400);
      return json(emailChangeReply(confirmed));
    }

    if (!options.emailChangeDelivery && !continuation && exact?.state !== 'complete') throw new Denied(503);
    const prepared =
      continuation ??
      (await withEmailChangeReview(headers, reviewed, async (human, connection) => {
        await consumeConfirmation(connection, sessionId, accountId, 'email-apply', operationId, headers);
        return exact?.state === 'complete' && exact.appliedEpoch === human.authn_epoch
          ? Promise.resolve(exact)
          : emailChanges.prepareApply(
              {
                accountId,
                operationId,
                fromEpoch: human.authn_epoch,
                sourceSessionId: sessionId,
                admissionExpiresAt: new Date(
                  Math.min(
                    proofSources.get(human)!.expiresAt,
                    (human.auth_time + securityFreshAuthenticationSeconds) * 1000,
                  ),
                ),
                principal: {
                  accountId: human.account_id,
                  clientId: human.client_id,
                  scopes: human.scope,
                  requestedBy: null,
                  authnEpoch: human.authn_epoch,
                },
              },
              connection,
            );
      }));
    if (!prepared) throw new Denied(409);
    const finished = await emailChange.finish(prepared);
    if (!finished) throw new Denied(409);
    const cookies: string[] = [];
    if (prepared.sourceSessionId === sessionId) {
      const { authCookies } = await getContext();
      for (const cookie of [authCookies.sessionToken, authCookies.sessionData, authCookies.dontRememberToken])
        cookies.push(serializeCookie(cookie.name, '', { ...cookie.attributes, maxAge: 0 }));
    }
    return json(emailChangeReply(finished), 200, cookies);
  }

  async function withCredentialProof<T>(
    human: SessionProof,
    callback: () => Promise<T>,
    deadline?: number,
  ): Promise<T> {
    const scope = { proof: human, live: true };
    const work = () =>
      proofScope.run(scope, async () => {
        try {
          return await callback();
        } finally {
          scope.live = false;
        }
      });
    return deadline === undefined ? work() : withCredentialRequestDeadline(human, deadline, work);
  }
  async function credentialStage(
    input: { key: string; effectRef: string; subjectAccountId: string },
    human: SessionProof,
  ) {
    const stage = await credentials.read(text(input.effectRef));
    const b = stage.binding;
    if (
      b.operationKey !== text(input.key) ||
      b.subjectAccountId !== text(input.subjectAccountId) ||
      b.actingHumanId !== human.account_id ||
      b.clientId !== human.client_id ||
      JSON.stringify(b.scopes) !== JSON.stringify(human.scope)
    )
      throw new Denied();
    return stage;
  }
  function invalidation(receipt: InvalidationReceipt, accountId: string, previousEpoch: number): void {
    if (
      !receipt?.receiptId ||
      receipt.accountId !== accountId ||
      !Number.isSafeInteger(receipt.minimumAuthnEpoch) ||
      receipt.minimumAuthnEpoch <= previousEpoch
    )
      throw new Denied();
  }
  // Nothing is applied for a receipt Access does not confirm for this account, purpose, operation and floor.
  async function confirmReceipt(receipt: InvalidationReceipt, purpose: BarrierProof['purpose'], operationKey: string) {
    const confirmed = await trustedAccess.confirmBarrier({
      accountId: receipt.accountId,
      purpose,
      operationKey,
      receiptId: receipt.receiptId,
      minimumAuthnEpoch: receipt.minimumAuthnEpoch,
    });
    if (confirmed !== true) throw new Denied();
  }
  async function consume(
    input: { authorization: string; subjectAccountId: string; headers: Headers },
    purpose: 'session',
  ) {
    if (!trustedAccess.consumeAuthorization) throw new Denied();
    const human = await humanProof(input.headers);
    const before = await activeActor(input.subjectAccountId);
    const previousEpoch = before.authnEpoch;
    const scope = { proof: human, live: true };
    const receipt = await proofScope.run(scope, async () => {
      try {
        const authorization: SessionAuthorizationInput = {
          authorization: text(input.authorization),
          subjectAccountId: input.subjectAccountId,
          purpose,
          human,
        };
        return await trustedAccess.consumeAuthorization!(authorization);
      } finally {
        scope.live = false;
      }
    });
    if (
      !receipt?.receiptId ||
      receipt.subjectAccountId !== input.subjectAccountId ||
      receipt.purpose !== purpose ||
      receipt.actingHumanId !== human.account_id ||
      receipt.humanEpoch !== human.authn_epoch ||
      receipt.clientId !== human.client_id ||
      JSON.stringify(scopes(receipt.scopes)) !== JSON.stringify(human.scope) ||
      !Number.isFinite(Date.parse(receipt.expiresAt)) ||
      Date.parse(receipt.expiresAt) <= Date.now() ||
      (before.automated
        ? !receipt.operatorAccountId
        : receipt.operatorAccountId !== null || human.account_id !== before.accountId)
    )
      throw new Denied();
    const subject = await activeActor(input.subjectAccountId);
    // Access may have raised the floor as part of a destructive credential command.
    if (receipt.subjectEpoch !== subject.authnEpoch) throw new Denied();
    if (purpose !== 'session') {
      const currentHuman = await activeActor(human.account_id);
      if (currentHuman.authnEpoch > human.authn_epoch && human.account_id !== subject.accountId) throw new Denied();
    } else await humanProof(input.headers);
    await database.query(
      'INSERT INTO auth_effect_receipt (receipt_id, account_id, purpose, minimum_authn_epoch) VALUES ($1,$2,$3,$4)',
      [receipt.receiptId, subject.accountId, purpose, subject.authnEpoch],
    );
    return { receipt, subject, previousEpoch, human };
  }
  async function established(response: Response): Promise<Response> {
    if (response.status >= 500) throw new APIError('SERVICE_UNAVAILABLE');
    if (!response.ok) throw new Denied();
    const setCookies = response.headers.getSetCookie();
    const headers = new Headers({ cookie: setCookies.map((cookie) => cookie.split(';')[0]).join('; ') });
    try {
      const proof = await sessionProof(headers);
      const response = json(proof, 200, setCookies);
      return isBrowserSession(proof) ? await bindingCookies.offer(proofSources.get(proof)!.id, response) : response;
    } catch (error) {
      const created = await getAuth().api.getSession({ headers });
      if (created) await (await getContext()).internalAdapter.deleteSession(created.session.token);
      throw error;
    }
  }
  function nativeEstablish(headers: Headers) {
    return getAuth().api.establish({
      headers: new Headers({
        origin: options.issuer,
        'content-type': 'application/json',
        'user-agent': headers.get('user-agent') ?? '',
      }),
      asResponse: true,
    });
  }
  async function establish(selected: Binding, headers: Headers): Promise<Response> {
    return await withIssuance(selected.clientId, async () =>
      established(await sessionBinding(selected, () => nativeEstablish(headers))),
    );
  }
  async function recoveryAccount(accountId: string): Promise<AccessAccount> {
    if (!trustedAccess.readRecoveryAccount || !trustedAccess.authorizeRecovery || !options.recoveryDelivery)
      throw new Denied();
    const account = await trustedAccess.readRecoveryAccount(accountId);
    if (
      !account ||
      account.accountId !== accountId ||
      account.kind !== 'actor' ||
      account.automated ||
      account.state !== 'active' ||
      !Number.isSafeInteger(account.authnEpoch) ||
      account.authnEpoch < 0 ||
      account.authnEpoch > 2147483647
    )
      throw new Denied();
    return account;
  }
  function recoverableHuman(account: AccessAccount | null, accountId: string): account is AccessAccount {
    return (
      !!account &&
      account.accountId === accountId &&
      account.kind === 'actor' &&
      !account.automated &&
      account.state === 'active' &&
      Number.isSafeInteger(account.authnEpoch) &&
      account.authnEpoch >= 0 &&
      account.authnEpoch <= 2147483647
    );
  }
  const recovery = passkeyRecovery(options, {
    human: humanProof,
    recoveryAccount,
    publish: publishBarrier,
    apply: applyBarrier,
    async authorize(id, epoch, reference, key) {
      if (!trustedAccess.authorizeRecovery || !trustedAccess.completeRecovery) throw new Denied();
      if (
        !(await barrierProofs.verify(reference, {
          accountId: id,
          purpose: 'recovery',
          previousEpoch: epoch,
          operationKey: key,
        }))
      )
        throw new Denied();
      const receipt = await trustedAccess.authorizeRecovery({
        accountId: id,
        proofEpoch: epoch,
        proofReference: reference,
        operationKey: key,
      });
      invalidation(receipt, id, epoch);
      await confirmReceipt(receipt, 'recovery', key);
      const current = await recoveryAccount(id);
      if (!current.fenced || current.authnEpoch !== receipt.minimumAuthnEpoch || current.authnEpoch !== epoch + 1)
        throw new Denied();
      return receipt;
    },
  });
  async function requireStandardRecovery(connection: Pick<PoolClient, 'query'>, id: string) {
    if ((await connection.query('SELECT 1 FROM auth_device_policy WHERE account_id=$1', [id])).rowCount)
      throw new Denied();
  }
  async function deliverRecovery({ email, continuation }: ReturnType<typeof recoveryStartRequest>) {
    const found = await database.query<{ id: string }>('SELECT id FROM "user" WHERE email=$1', [email]);
    const accountId = found.rows[0]?.id;
    if (
      !accountId ||
      !trustedAccess.readRecoveryAccount ||
      !trustedAccess.authorizeRecovery ||
      !options.recoveryDelivery
    )
      return;
    const account = await trustedAccess.readRecoveryAccount(accountId);
    if (!recoverableHuman(account, accountId)) return;
    await requireStandardRecovery(database, accountId);
    // Admit the account before minting a proof, so a cooled-down start stores nothing.
    const key = createHmac('sha256', options.secret)
      .update(JSON.stringify(['auth-recovery-mail-v1', accountId]))
      .digest('hex');
    const consumed = await chargeAccountAttempt(database, accountId, key, 60, 1);
    if (!consumed.rows[0]?.allowed) return;
    // requestPasswordReset resolves after a failed send; Better Auth only logs it.
    const outcome = { failed: false };
    try {
      await recoveryBinding.run(
        { accountId, epoch: account.authnEpoch, email, ...(continuation ? { continuation } : {}) },
        () => getAuth().api.requestPasswordReset({ body: { email } }),
        outcome,
      );
      if (outcome.failed) throw new Error('Recovery delivery failed');
    } catch (error) {
      await database.query('DELETE FROM auth_attempt_counter WHERE key=$1', [key]).catch(() => {});
      throw error;
    }
  }
  async function signInEmail(
    email: string,
    password: string,
    selected: Binding,
    headers: Headers,
    previousId: string | null,
    deadline: number,
  ) {
    await clientFor(selected.clientId);
    try {
      return await nativeAuthenticatorTransaction(selected.clientId, async (connection) => {
        // Keep the native owner lock through password validation, the factor
        // decision and session insertion. An old address cannot evict a session.
        const address = email.toLowerCase();
        const identified = (await connection.query<{ id: string }>('SELECT id FROM "user" WHERE email=$1', [address]))
          .rows[0];
        const known = identified ? await trustedAccess.readAccount(identified.id, 'signin') : null;
        const owner =
          known && known.accountId === identified?.id ? await lockEmailChangeOwner(connection, known.accountId) : null;
        const account = owner?.email === address && !owner.emailChangeApplying ? known : null;
        return interactiveSignIn(
          {
            ...selected,
            emailAdmission: true,
            primaryAttempt: { connection, previousId, deadline },
            ...(account ? { subjectId: account.accountId, epoch: account.authnEpoch } : {}),
          },
          () => getAuth().api.signInEmail({ headers, body: { email, password }, asResponse: true }),
          (signed) =>
            signed.ok
              ? established(signed)
              : Promise.resolve(json({ error: 'authentication_denied' }, signed.status >= 400 ? signed.status : 401)),
        );
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '55000' && error.message === 'Auth erasure fence')
        throw new Denied();
      throw error;
    }
  }

  async function presentedSession(headers: Headers) {
    const current = await getAuth().api.getSession({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
    return current && (await bindingCookies.permits(current.session.id, headers)) ? current : null;
  }
  const accounts = browserAccounts(options.issuer, options.secret);

  async function chooseAccount(headers: Headers, body: Record<string, unknown>) {
    fields(body, ['action', 'current', 'target']);
    if (headers.has('authorization')) throw new Denied(403);
    const { authCookies } = await getContext();
    const token = authCookies.sessionToken;
    const session = await presentedSession(headers);
    const current = session?.session.id ?? null;
    const saved = await accounts.read(headers);
    const active = async (entry: (typeof saved)[number]) => {
      const selected = bindingCookies.savedHeaders(headers, entry.cookie);
      try {
        const proof = await humanProof(selected);
        if (
          proofSources.get(proof)?.id !== entry.id ||
          !isBrowserSession(proof) ||
          !(await clientFor(proof.client_id)).first_party
        )
          return;
        return { id: entry.id, ...(await readNativeAccountIdentity(database, proof.account_id)) };
      } catch (error) {
        if (error instanceof Denied && (error.status === 401 || error.status === 403)) return;
        throw error;
      }
    };
    if (body.action === 'list') {
      if (session) {
        const proof = await humanProof(headers);
        if (
          !isBrowserSession(proof) ||
          proofSources.get(proof)?.id !== current ||
          !(await clientFor(proof.client_id)).first_party
        )
          throw new Denied(403);
      }
      const others = [];
      for (const entry of saved) {
        if (entry.id === current) continue;
        const item = await active(entry);
        if (item && item.account_id !== session?.session.userId) others.push(item);
      }
      // Only the identities admitted above may receive display labels. Commands never use them.
      const account = session?.session.userId ?? null;
      const labels = await chooserLabels(trustedAccess, account, others);
      return json({
        current,
        account,
        profile: account ? labels.get(account) : undefined,
        others: others.map((item) => ({ ...item, profile: labels.get(item.account_id) })),
      });
    }
    if (body.current !== current) throw new Denied(409);
    const remaining = saved.filter((item) => item.id !== current && item.id !== body.target);
    if (body.action === 'forget') {
      const entry = saved.find((item) => item.id === body.target && item.id !== current);
      if (!entry) throw new Denied(409);
      const identity = await active(entry);
      if (identity)
        await database.query('DELETE FROM session WHERE id=$1 AND "userId"=$2', [entry.id, identity.account_id]);
      return json({}, 200, [await accounts.write(saved.filter((item) => item.id !== entry.id))]);
    }
    if (session) {
      const cookie = accounts.pair(headers, token.name);
      const proof = await humanProof(headers);
      if (
        !cookie ||
        !isBrowserSession(proof) ||
        proofSources.get(proof)?.id !== current ||
        !(await clientFor(proof.client_id)).first_party
      )
        throw new Denied(403);
      remaining.unshift({ id: session.session.id, cookie });
    }
    if (body.action === 'add' && session && body.target === undefined) {
      // Move the login, leaving no active session for a later credential submission to replace.
      const retained = [];
      for (const entry of remaining) {
        if (entry.id === current || (await active(entry))) retained.push(entry);
      }
      if (retained.length > accounts.capacity) throw new Denied(409);
      return json({}, 200, [
        await accounts.write(retained),
        serializeCookie(token.name, '', { ...token.attributes, maxAge: 0 }),
        serializeCookie(authCookies.sessionData.name, '', { ...authCookies.sessionData.attributes, maxAge: 0 }),
      ]);
    }
    const selected = saved.find((entry) => entry.id === body.target && entry.id !== current);
    if (body.action !== 'select' || !selected || !(await active(selected))) throw new Denied(409);
    const value = selected.cookie.slice(token.name.length + 1);
    if (!selected.cookie.startsWith(token.name + '=') || !value) throw new Denied(409);
    return json({}, 200, [
      await accounts.write(remaining),
      serializeCookie(token.name, decodeURIComponent(value), token.attributes),
      serializeCookie(authCookies.sessionData.name, '', { ...authCookies.sessionData.attributes, maxAge: 0 }),
    ]);
  }

  async function replacePreviousSession(previous: Awaited<ReturnType<typeof presentedSession>>, response: Response) {
    if (!previous || response.status !== 200) return response;
    const headers = new Headers({
      cookie: response.headers
        .getSetCookie()
        .map((cookie) => cookie.split(';')[0])
        .join('; '),
    });
    const created = await getAuth().api.getSession({
      headers,
      query: { disableCookieCache: true, disableRefresh: true },
    });
    // Issuance has released its connection. Delete only the session this request presented.
    if (created && created.session.id !== previous.session.id)
      await (await getContext()).internalAdapter.deleteSession(previous.session.token);
    return response;
  }

  async function socialViewer(headers: Headers, reviewedAccountId?: string) {
    const proof = await humanProof(headers);
    if (!isBrowserSession(proof) || !(await clientFor(proof.client_id)).first_party) throw new Denied(403);
    if (reviewedAccountId !== undefined) {
      if (reviewedAccountId !== proof.account_id) throw new Denied(409);
      freshAuthentication(proof);
      if (await policy(database, proof.account_id)) throw new Denied(403);
    }
    return { proof, id: proofSources.get(proof)!.id };
  }

  async function socialLinks(headers: Headers) {
    const origin = headers.get('origin');
    const site = headers.get('sec-fetch-site');
    if (site === 'cross-site' || (origin === null ? site !== 'same-origin' : origin !== options.issuer))
      throw new Denied(403);
    const { proof, id } = await socialViewer(headers);
    const links = await database.query<{ provider: SocialProvider }>(
      `SELECT "providerId" AS provider FROM account WHERE "userId"=$1 AND "providerId"<>'credential' ORDER BY "providerId"`,
      [proof.account_id],
    );
    if ((await socialViewer(headers)).id !== id) throw new Denied(409);
    return json({
      account_id: proof.account_id,
      providers: options.social?.enabled ?? [],
      linked: links.rows.map((link) => link.provider),
    });
  }

  async function changeSocialLink(
    headers: Headers,
    accountId: string,
    provider: SocialProvider,
    link?: { subject: string; sessionId: string },
  ) {
    const viewer = await socialViewer(headers, accountId);
    if (link && viewer.id !== link.sessionId) throw new Denied(409);
    return nativeAuthenticatorTransaction(viewer.proof.client_id, async (connection) => {
      const owner = await lockEmailChangeOwner(connection, accountId);
      if (!owner || owner.emailChangeApplying || !(await lockAuthenticatorSession(connection, viewer.id)))
        throw new Denied(409);
      const current = await socialViewer(headers, accountId);
      if (current.id !== viewer.id || current.proof.authn_epoch !== viewer.proof.authn_epoch) throw new Denied(409);
      if (link) {
        // Both the provider subject and the owner's slot for this provider must be free.
        const inserted = await connection.query(
          `INSERT INTO account (id,"userId","providerId","accountId","updatedAt")
           VALUES ($1,$2,$3,$4,statement_timestamp()) ON CONFLICT DO NOTHING`,
          [randomUUID(), accountId, provider, link.subject],
        );
        if (!inserted.rowCount) throw new Denied(409);
        return json({ linked: provider });
      }
      const removed = await connection.query('DELETE FROM account WHERE "userId"=$1 AND "providerId"=$2', [
        accountId,
        provider,
      ]);
      if (!removed.rowCount) throw new Denied(409);
      // The method deliberately carries no provider identity. Retire all pending and
      // established social logins while preserving the native session authorizing removal.
      await connection.query(
        "DELETE FROM auth_authenticator_challenge WHERE account_id=$1 AND primary_method='federated'",
        [accountId],
      );
      await connection.query('SELECT auth_assert_session_capacity($1,true)', [accountId]);
      await connection.query(
        `DELETE FROM session WHERE "userId"=$1 AND "authMethods" IN ('federated','federated otp mfa')`,
        [accountId],
      );
      return json({ unlinked: provider });
    });
  }

  async function socialSignIn(
    headers: Headers,
    identity: SocialIdentity,
    previous: Awaited<ReturnType<typeof presentedSession>>,
    deadline: number,
  ) {
    const { provider, subject, email } = identity;
    const response = await nativeAuthenticatorTransaction('login', async (connection) => {
      // Find by provider+subject only. A verified address can suggest a login, never identify an owner.
      const link = (
        await connection.query<{ id: string; userId: string }>(
          'SELECT id,"userId" FROM account WHERE "providerId"=$1 AND "accountId"=$2',
          [provider, subject],
        )
      ).rows[0];
      if (!link) return json({ error: 'not_linked', provider, email }, 404);
      const owner = await lockEmailChangeOwner(connection, link.userId);
      if (!owner || owner.emailChangeApplying) throw new Denied();
      // An unlink or replacement can win the owner lock after the first lookup.
      const current = await connection.query(
        'SELECT 1 FROM account WHERE id=$1 AND "userId"=$2 AND "providerId"=$3 AND "accountId"=$4 FOR SHARE',
        [link.id, link.userId, provider, subject],
      );
      if (!current.rowCount) throw new Denied();
      const account = await credentialActor(link.userId);
      if (account.automated || (await policy(connection, link.userId))) throw new Denied(403);
      if (previous && !(await lockAuthenticatorSession(connection, previous.session.id))) throw new Denied(409);
      return interactiveSignIn(
        {
          clientId: 'login',
          scopes: [],
          method: 'federated',
          subjectId: link.userId,
          epoch: account.authnEpoch,
          primaryAttempt: { connection, previousId: previous?.session.id ?? null, deadline },
        },
        () => nativeEstablish(headers),
      );
    });
    return replacePreviousSession(previous, response);
  }

  async function socialCommand(request: Request, path: string, body: Record<string, unknown>, deadline: number) {
    const { headers } = request;
    if (path === '/signin/social/unlink') {
      fields(body, ['reviewed_account_id', 'provider']);
      if (!isSocialProvider(body.provider)) throw new Denied(400);
      return changeSocialLink(headers, text(body.reviewed_account_id), body.provider);
    }
    if (!social) throw new Denied(404);
    const flow = text(body.flow);
    if (!/^[A-Za-z0-9_-]{43}$/.test(flow)) throw new Denied(400);
    if (path === '/signin/social/start') {
      const { provider, action } = body;
      if (!isSocialProvider(provider) || !options.social?.enabled.includes(provider)) throw new Denied(400);
      if (action === 'link') {
        fields(body, ['provider', 'action', 'flow', 'reviewed_account_id']);
        const viewer = await socialViewer(headers, text(body.reviewed_account_id));
        return social.start(provider, flow, viewer.id, viewer.proof.account_id);
      }
      fields(body, ['provider', 'action', 'flow']);
      if (action !== 'signin') throw new Denied(400);
      return social.start(provider, flow, (await presentedSession(headers))?.session.id ?? null);
    }
    fields(body, ['flow']);
    const proof = await social.finish(request, flow);
    if (!proof || !options.social?.enabled.includes(proof.identity.provider)) throw new Denied();
    const { identity, sessionId, linkAccountId } = proof;
    if (linkAccountId !== undefined) {
      if (!sessionId) throw new Denied();
      return changeSocialLink(headers, linkAccountId, identity.provider, { subject: identity.subject, sessionId });
    }
    const previous = await presentedSession(headers);
    if ((previous?.session.id ?? null) !== sessionId) throw new Denied(409);
    return socialSignIn(headers, identity, previous, deadline);
  }

  async function installationRequest(headers: Headers, body: Record<string, unknown>, deadline: number) {
    if (headers.has('authorization')) throw new Denied(403);
    const issuer = options.issuer;
    const op = text(body.op);
    if (['review', 'decide', 'prove', 'request', 'finish', 'cancel'].includes(op)) {
      const previous = await presentedSession(headers);
      const pending = await readAttempt(database, body, issuer);
      return nativeAuthenticatorTransaction(pending.client_id, async (connection) => {
        const held = await lockEmailChangeOwner(connection, pending.account_id);
        if (!held || held.emailChangeApplying) throw new Denied();
        const row = await readAttempt(connection, body, issuer, true);
        if (row.account_id !== pending.account_id || (await activeActor(row.account_id)).authnEpoch !== row.authn_epoch)
          throw new Denied();
        return loginRequest(
          connection,
          issuer,
          body,
          row,
          previous?.session.id ?? null,
          json,
          async (challenge, installation) => {
            if (previous && !(await lockAuthenticatorSession(connection, previous.session.id))) throw new Denied();
            const result = await establish(
              {
                clientId: challenge.client_id,
                scopes: challenge.scopes,
                subjectId: challenge.account_id,
                epoch: challenge.authn_epoch,
                method: 'pop',
                installation,
              },
              headers,
            );
            if (previous) await (await getContext()).internalAdapter.deleteSession(previous.session.token);
            return result;
          },
        );
      });
    }
    const initial = await humanProof(headers);
    const sessionId = proofSources.get(initial)!.id;
    if (initial.account_id !== text(body.account_id) || !isSignInAuthenticationMethods(initial.amr)) throw new Denied();
    if (initial.amr[0] === 'federated' && op !== 'status') throw new StepUpRequired();
    return nativeAuthenticatorTransaction(initial.client_id, async (connection) => {
      const held = await lockEmailChangeOwner(connection, initial.account_id);
      if (!held || held.emailChangeApplying || !(await lockAuthenticatorSession(connection, sessionId)))
        throw new Denied();
      const human = await humanProof(headers);
      if (proofSources.get(human)?.id !== sessionId || human.account_id !== initial.account_id) throw new Denied();
      const source = { human, sessionId };
      if (op === 'confirm-options' || op === 'confirm') {
        freshAuthentication(human);
        return json(await actionProof(connection, issuer, source, body));
      }
      const canManage =
        interactiveSecuritySession(human) &&
        human.amr[0] === 'pop' &&
        trustedNowSeconds() - human.auth_time <= securityFreshAuthenticationSeconds &&
        !!(await trustedAccess.authenticator?.manage(human, deadline));
      if (op === 'status') return json(await deviceStatus(connection, source, canManage));
      if (!canManage) throw new StepUpRequired();
      if (op === 'promotion-options') {
        const current = await policy(connection, human.account_id);
        if (!current) throw new Denied();
        return json(
          await startLogin(
            connection,
            issuer,
            deviceOwner(source),
            current,
            securityDisplay(headers.get('user-agent'), securityResponseLimits.userAgent) || 'Browser',
            true,
          ),
        );
      }
      return json(
        await changeProtection(connection, issuer, headers, source, body, async () => {
          await website.invalidateReviewedSession(sessionId, human.account_id, human.authn_epoch);
          if ((await activeActor(human.account_id)).authnEpoch !== human.authn_epoch + 1) throw new Denied();
        }),
      );
    });
  }

  async function completeAuthenticatorSignIn(headers: Headers, body: Record<string, unknown>, deadline: number) {
    fields(body, ['challenge_id', 'method', 'code']);
    const challengeId = text(body.challenge_id);
    const code = text(body.code);
    const method = body.method === 'totp' ? 'totp' : body.method === 'backup_code' ? 'backup' : null;
    if (headers.has('authorization') || !method || code.length > 64) throw new Denied(400);
    const previous = await presentedSession(headers);
    const previousId = previous?.session.id ?? null;
    const initial = await authenticator.readChallenge(database, challengeId, previousId);
    if (!initial) throw new Denied();
    await requireAuthenticatorGrant(initial.accountId, initial.epoch, deadline);
    await chargeAuthenticatorProof(initial.accountId);
    return nativeAuthenticatorTransaction(initial.clientId, async (connection) => {
      const owner = await lockEmailChangeOwner(connection, initial.accountId);
      if (!owner || owner.emailChangeApplying) throw new Denied();
      const challenge = await authenticator.readChallenge(connection, challengeId, previousId);
      if (!challenge) throw new Denied();
      if (previousId && !(await lockAuthenticatorSession(connection, previousId))) throw new Denied();
      if (!(await authenticator.verify(connection, challenge.accountId, challenge.factorId, { method, code })))
        throw new AuthenticatorDenied('invalid_authenticator_code', 401);
      if (!(await authenticator.consumeChallenge(connection, challengeId))) throw new Denied();
      const response = await establish(
        {
          clientId: challenge.clientId,
          scopes: [...challenge.scopes],
          subjectId: challenge.accountId,
          epoch: challenge.epoch,
          method: `${challenge.primary} otp mfa`,
        },
        headers,
      );
      if (previous) await (await getContext()).internalAdapter.deleteSession(previous.session.token);
      await requireAuthenticatorGrant(challenge.accountId, challenge.epoch, deadline);
      return response;
    });
  }

  async function lockAuthenticatorSession(connection: PoolClient, sessionId: string): Promise<boolean> {
    const locked = await connection.query(
      'SELECT id FROM session WHERE id=$1 AND "expiresAt">statement_timestamp() FOR UPDATE',
      [sessionId],
    );
    return locked.rowCount === 1;
  }

  async function advanceAuthenticatorFloor(proof: SessionProof, deadline: number) {
    const port = trustedAccess.authenticator;
    if (!port) throw new Denied(503);
    const input = Object.freeze({ proof, operationId: randomUUID(), deadline });
    const scope = { input, live: true };
    const receipt = await withCredentialProof(
      proof,
      () =>
        authenticatorFloor.run(scope, async () => {
          try {
            return await port.advance(input);
          } finally {
            scope.live = false;
          }
        }),
      deadline,
    );
    const current = await activeActor(proof.account_id);
    if (
      receipt.accountId !== proof.account_id ||
      !receipt.receiptId ||
      receipt.minimumAuthnEpoch !== proof.authn_epoch + 1 ||
      current.authnEpoch !== receipt.minimumAuthnEpoch
    )
      throw new Denied();
  }

  async function handleAuthenticatorSettings(
    path: AuthenticatorSettingsPath,
    headers: Headers,
    body: Record<string, unknown>,
    deadline: number,
  ) {
    if (headers.has('authorization')) throw new Denied(403);
    fields(body, [...authenticatorSettings[path]]);
    const initial = await sessionProof(headers);
    const hasSecurityScope = interactiveSecuritySession(initial);
    if (!isSignInAuthenticationMethods(initial.amr) || (!hasSecurityScope && path !== '/authenticator/status'))
      throw new Denied(403);
    const accountId = initial.account_id;
    const sessionId = proofSources.get(initial)!.id;
    const epoch = initial.authn_epoch;
    if (await policy(database, accountId)) throw new Denied(403);
    await requireAuthenticatorGrant(accountId, epoch, deadline);
    if (!hasSecurityScope) return json({ account_id: accountId, session_id: sessionId, step_up_required: true });
    if (!(await trustedAccess.authenticator?.manage(initial, deadline))) throw new Denied(403);
    if (path === '/authenticator/status') {
      const factor = await authenticator.status(database, accountId);
      return json({
        account_id: accountId,
        session_id: sessionId,
        enabled: factor !== null,
        factor_id: factor?.factorId ?? null,
        step_up_required:
          trustedNowSeconds() - initial.auth_time > securityFreshAuthenticationSeconds ||
          (factor !== null && !initial.amr.includes('mfa')),
      });
    }
    if (text(body.reviewed_account_id) !== accountId) throw new Denied(409);
    freshAuthentication(initial);
    const expectedFactorId = body.factor_id === null ? null : text(body.factor_id);
    const code = path !== '/authenticator/setup' || expectedFactorId !== null ? text(body.code) : null;
    if ((code && code.length > 64) || (!code && body.code !== undefined)) throw new Denied(400);
    if (code) await chargeAuthenticatorProof(accountId);
    return nativeAuthenticatorTransaction(initial.client_id, async (connection) => {
      const owner = await lockEmailChangeOwner(connection, accountId);
      if (!owner || owner.emailChangeApplying || !(await lockAuthenticatorSession(connection, sessionId)))
        throw new Denied();
      const current = await sessionProof(headers);
      if (
        proofSources.get(current)!.id !== sessionId ||
        current.authn_epoch !== epoch ||
        !interactiveSecuritySession(current)
      )
        throw new Denied();
      await requireAuthenticatorGrant(accountId, epoch, deadline);
      if (!(await trustedAccess.authenticator?.manage(current, deadline))) throw new Denied(403);
      freshAuthentication(current);
      const active = await authenticator.status(connection, accountId);
      if ((active?.factorId ?? null) !== expectedFactorId) throw new Denied(409);
      if (active && !current.amr.includes('mfa')) throw new StepUpRequired();
      if (code && expectedFactorId && path !== '/authenticator/confirm') {
        if (!(await authenticator.verify(connection, accountId, expectedFactorId, { method: 'totp', code })))
          throw new AuthenticatorDenied('invalid_authenticator_code', 401);
      }
      if (path === '/authenticator/setup') {
        const setup = await authenticator.start(connection, {
          accountId,
          sessionId,
          epoch,
          mode: expectedFactorId === null ? 'enable' : 'replace',
          expectedFactorId,
          label: owner.email ?? accountId,
        });
        if (!setup) throw new Denied(409);
        await requireAuthenticatorGrant(accountId, epoch, deadline);
        if (!(await trustedAccess.authenticator?.manage(current, deadline))) throw new Denied(403);
        return json({ setup_id: setup.enrollmentId, uri: setup.uri, secret: setup.secret });
      }
      if (path === '/authenticator/confirm' && code) {
        const checked = await authenticator.confirm(connection, {
          accountId,
          sessionId,
          epoch,
          enrollmentId: text(body.setup_id),
          code,
        });
        if (checked.status === 'stale') throw new Denied(409);
        if (checked.status === 'invalid') throw new AuthenticatorDenied('invalid_authenticator_code', 401);
        await advanceAuthenticatorFloor(current, deadline);
        await connection.query('SELECT auth_revoke_sessions($1)', [accountId]);
        return json({ backup_codes: checked.backupCodes, reauthenticate: true });
      }
      if (!expectedFactorId || !code) throw new Denied(409);
      if (path === '/authenticator/rotate') {
        const rotated = await authenticator.rotateBackupCodes(connection, accountId, expectedFactorId);
        if (!rotated) throw new Denied(409);
        await requireAuthenticatorGrant(accountId, epoch, deadline);
        if (!(await trustedAccess.authenticator?.manage(current, deadline))) throw new Denied(403);
        return json({ backup_codes: rotated.backupCodes });
      }
      if (!(await authenticator.disable(connection, accountId, expectedFactorId))) throw new Denied(409);
      await advanceAuthenticatorFloor(current, deadline);
      await connection.query('SELECT auth_revoke_sessions($1)', [accountId]);
      return json({ success: true });
    });
  }

  const provisioningEvidence = createProvisioningEvidenceVerifier({ database });
  async function pendingProvisioning(authorization: string) {
    if (typeof authorization !== 'string' || !authorization || authorization.length > 4096) throw new Denied();
    const approval = await trustedAccess.authorizeProvisioning(authorization);
    const account = { ...(await provisioningAccount(approval.accountId, authorization)) };
    if (
      !account ||
      account.accountId !== approval.accountId ||
      account.kind !== 'actor' ||
      account.state !== 'pending' ||
      account.fenced
    )
      throw new Denied();
    const receipt =
      approval.receipt === undefined
        ? undefined
        : {
            registrationId: approval.receipt?.registrationId,
            reservationId: approval.receipt?.reservationId,
            authnEpoch: approval.receipt?.authnEpoch,
            expiresAt: approval.receipt?.expiresAt,
          };
    if (
      receipt !== undefined &&
      (!validProvisioningReceipt(receipt) ||
        Date.parse(receipt.expiresAt) <= Date.now() ||
        receipt.authnEpoch !== account.authnEpoch ||
        (account.registrationId !== undefined && receipt.registrationId !== account.registrationId) ||
        (account.expiresAt !== undefined && Date.parse(receipt.expiresAt) !== Date.parse(account.expiresAt)))
    )
      throw new Denied();
    return { account, receipt };
  }
  function receiptBinding(receipt: ProvisioningReceiptMetadata | undefined) {
    return receipt ? [receipt.registrationId, receipt.reservationId, receipt.authnEpoch, receipt.expiresAt] : null;
  }
  async function commitProvisioning(input: {
    authorization: string;
    receiptKey: string;
    sourceRegistrationId: string | undefined;
    account: AccessAccount;
    receipt: ProvisioningReceiptMetadata | undefined;
    email: string | null;
    hash: string | null;
    bootstrap?: Bootstrap;
    digest: Buffer;
  }): Promise<ProvisioningResult> {
    const { account, receipt, receiptKey } = input;
    text(receiptKey);
    async function recheck() {
      const current = await pendingProvisioning(input.authorization);
      if (
        current.account.accountId !== account.accountId ||
        current.account.automated !== account.automated ||
        JSON.stringify(receiptBinding(current.receipt)) !== JSON.stringify(receiptBinding(receipt))
      )
        throw new Denied();
    }
    const connection = await database.connect();
    try {
      await connection.query('BEGIN');
      await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `auth-owner:${account.accountId}`,
      ]);
      await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`auth-provision:${receiptKey}`]);
      // Lock the exact source before touching credential models. The receipt's
      // party INSERT below reads this same locked row in this transaction.
      const creationStage = (
        await connection.query<{
          registration_id: string;
          reservation_id: string | null;
          expires_at: Date | null;
          creation_context_version: number;
          creation_scope_digest: Buffer | null;
        }>(
          `SELECT registration_id,reservation_id,expires_at,creation_context_version,creation_scope_digest
           FROM auth_registration_stage WHERE account_id=$1
             AND ($2::text IS NULL OR registration_id=$2) FOR UPDATE`,
          [account.accountId, input.sourceRegistrationId ?? null],
        )
      ).rows[0];
      if (input.sourceRegistrationId !== undefined && !creationStage) throw new Denied();
      if (
        creationStage &&
        (creationStage.creation_context_version !== 1 ||
          !creationStage.creation_scope_digest ||
          !creationStage.reservation_id ||
          !creationStage.expires_at ||
          (receipt &&
            (creationStage.reservation_id !== receipt.reservationId ||
              receipt.registrationId !== creationStage.reservation_id ||
              creationStage.expires_at.getTime() !== Date.parse(receipt.expiresAt))))
      )
        throw new Denied();
      const digest = creationStage
        ? createHmac('sha256', options.secret)
            .update(input.digest)
            .update(creationStage.creation_scope_digest!)
            .update(creationStage.registration_id)
            .digest()
        : input.digest;
      const previous = (
        await connection.query<{
          account_id: string;
          digest: Buffer;
          creation_context_version: number;
          erasure_stage_id: string | null;
          creation_scope_digest: Buffer | null;
        }>(
          'SELECT account_id,digest,creation_context_version,erasure_stage_id,creation_scope_digest FROM auth_provisioning_receipt WHERE idempotency_key=$1',
          [receiptKey],
        )
      ).rows[0];
      if (previous) {
        if (
          previous.account_id !== account.accountId ||
          !previous.digest.equals(digest) ||
          (previous.creation_context_version === 1 &&
            (!creationStage ||
              previous.erasure_stage_id !== creationStage.registration_id ||
              !previous.creation_scope_digest?.equals(creationStage.creation_scope_digest!)))
        )
          throw new Denied();
      } else {
        // These are the installed Better Auth owner and credential models, not a
        // second credential registry. Their receipt commits in this same transaction.
        await connection.query('INSERT INTO "user" (id,name,email,"emailVerified",image) VALUES ($1,\'\',$2,$3,NULL)', [
          account.accountId,
          input.email,
          !!input.bootstrap,
        ]);
        const credentialId = randomUUID();
        await connection.query(
          'INSERT INTO account (id,"accountId","providerId","userId",password,"updatedAt") VALUES ($1,$2,\'credential\',$2,$3,CURRENT_TIMESTAMP)',
          [credentialId, account.accountId, input.hash],
        );
        if (input.bootstrap) await installBootstrap(connection, account.accountId, input.bootstrap, 'registration');
        if (creationStage) {
          // The party guard binds receipt registration/reservation/expiry to the locked stage reservation.
          // A stub or Access approval without a receipt still copies that identity; nulls are refused.
          const reservationId = receipt?.reservationId ?? creationStage.reservation_id;
          const copied = await connection.query(
            `INSERT INTO auth_provisioning_receipt
             (idempotency_key,account_id,digest,registration_id,reservation_id,authn_epoch,expires_at,
              owner_id,credential_id,provisioning_kind,erasure_stage_id,
              erasure_creator_id,erasure_operator_id,erasure_initiator_id,erasure_delegate_id,erasure_actor_version,
              creation_context_version,creation_scope_digest,creation_context,creation_approval_reference,
              erasure_actor_id,erasure_human_id,erasure_principal_id,erasure_native_operator_id,
              erasure_client_id,erasure_source_client_id,erasure_client_owner_id,erasure_source_client_owner_id)
             SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,registration_id,
              erasure_creator_id,erasure_operator_id,erasure_initiator_id,erasure_delegate_id,erasure_actor_version,
              creation_context_version,creation_scope_digest,creation_context,creation_approval_reference,
              erasure_actor_id,erasure_human_id,erasure_principal_id,erasure_native_operator_id,
              erasure_client_id,erasure_source_client_id,erasure_client_owner_id,erasure_source_client_owner_id
             FROM auth_registration_stage WHERE registration_id=$11 AND account_id=$2
               AND creation_context_version=1 AND creation_scope_digest=$12`,
            [
              receiptKey,
              account.accountId,
              digest,
              receipt?.registrationId ?? reservationId,
              reservationId,
              receipt?.authnEpoch ?? account.authnEpoch,
              receipt?.expiresAt ?? creationStage.expires_at,
              account.accountId,
              credentialId,
              input.bootstrap ? 'passkey' : input.hash === null ? 'credentialless' : 'password',
              creationStage.registration_id,
              creationStage.creation_scope_digest,
            ],
          );
          if (copied.rowCount !== 1) throw new Denied();
        } else
          await connection.query(
            `INSERT INTO auth_provisioning_receipt
            (idempotency_key,account_id,digest,registration_id,reservation_id,authn_epoch,expires_at,owner_id,credential_id,provisioning_kind,erasure_stage_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              receiptKey,
              account.accountId,
              digest,
              receipt?.registrationId ?? null,
              receipt?.reservationId ?? null,
              receipt?.authnEpoch ?? null,
              receipt?.expiresAt ?? null,
              receipt ? account.accountId : null,
              receipt ? credentialId : null,
              receipt ? (input.hash === null ? 'credentialless' : 'password') : null,
              input.sourceRegistrationId ?? null,
            ],
          );
      }
      if (receipt) await recheck();
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      throw error;
    } finally {
      connection.release();
    }
    if (!receipt) return { accountId: account.accountId };
    // A pending change during the native commit cannot publish an activation
    // proof. A retry must still authorize the original registration, never adopt
    // a later epoch/reservation. The immutable receipt is not upgraded on replay.
    await recheck();
    const reference = await provisioningEvidence.createReference({
      receiptKey,
      accountId: account.accountId,
      ...receipt,
    });
    if (!reference) throw new Denied();
    return { accountId: account.accountId, provisioningEvidence: reference };
  }

  async function publisher(owner: string, team: boolean, memberAccountId?: string, deadline = Date.now() + 3000) {
    if (!team) {
      if ((await activeActor(owner)).automated) throw new Denied(403);
      return null;
    }
    if (!trustedAccess.readDeveloperOrganization) throw new Denied(503);
    const label = await trustedAccess.readDeveloperOrganization({
      organizationId: owner,
      ...(memberAccountId === undefined ? {} : { memberAccountId }),
      deadline,
    });
    if (!validDeveloperOrganization(label) || label.organization_id !== owner) throw new Denied(403);
    return label;
  }

  const connectIssuer = `${options.issuer}/connect`;
  const connect = createConnect({
    publisher,
    database,
    issuer: connectIssuer,
    secret: options.secret,
    signer,
    writer: kindConsent.writer,
    withIssuance,
    withConsent,
    async readReading(human, subjectId, deadline) {
      if (!trustedAccess.readConnectReadingPreview) return { step_up: false, value: null };
      if (
        human.client_id !== AUTH_READING_PREVIEW_CLIENT_ID ||
        !sameScopeSet(human.scope, [...AUTH_READING_PREVIEW_SCOPES]) ||
        trustedNowSeconds() - human.auth_time > securityFreshAuthenticationSeconds
      )
        return { step_up: true, value: null };
      // This exact live first-party proof stays inside the native composition.
      // No Auth checkout is held while the point read is prepared.
      const value = await withCredentialProof(
        human,
        () => trustedAccess.readConnectReadingPreview!({ human, subjectId, deadline }),
        deadline,
      );
      return {
        step_up: false,
        value: validConnectReadingPreview(value) && value.subject_id === subjectId ? value : null,
      };
    },
    async readProfile(id) {
      return trustedAccess.readConnectProfile?.(id) ?? null;
    },
    async current(accountId, epoch) {
      const active = await activeActor(accountId);
      if (active.automated || (epoch !== undefined && active.authnEpoch > epoch)) throw new Denied();
    },
  });
  async function interactiveViewer(headers: Headers) {
    const proof = await humanProof(headers);
    if (!isInteractiveAuthenticationMethods(proof.amr) || isDeviceClientId(proof.client_id)) throw new Denied(403);
    const client = await clientFor(proof.client_id);
    if (!client.first_party) throw new Denied(403);
    return { proof, id: proofSources.get(proof)!.id };
  }

  // A follow-up read must still belong to the session that supplied the original page.
  // The tag can only narrow an independently authenticated read. It carries no authority.
  function privateReadViewer(
    page: 'activity' | 'sharing' | 'rename',
    { id, proof }: Awaited<ReturnType<typeof interactiveViewer>>,
    expected: unknown,
  ) {
    const tag = createHmac('sha256', options.secret)
      .update(
        JSON.stringify([
          'private-read-viewer-v1',
          options.issuer,
          page,
          id,
          proof.account_id,
          proof.authn_epoch,
          proof.client_id,
          proof.scope,
        ]),
      )
      .digest('base64url');
    if (expected !== undefined && expected !== tag) throw new Denied(409);
    return tag;
  }

  async function registerWebClient(
    clientId: typeof WEBSITE_CLIENT_ID | typeof VAULT_WEB_CLIENT_ID,
    registration: WebsiteClientRegistration,
  ) {
    // Reject deployment input before opening a durable authority transition.
    const prepared = await website.prepareRegistration(clientId, registration);
    const granted = prepared.scopes;
    const previous = (
      await database.query<{ scopes: string[]; first_party: boolean }>(
        'SELECT scopes,first_party FROM auth_client WHERE client_id=$1',
        [clientId],
      )
    ).rows[0];
    if (previous?.scopes.some((scope) => !granted.includes(scope))) throw new Denied(400);
    if (previous && previous.first_party && JSON.stringify(previous.scopes) === JSON.stringify(granted)) {
      await website.register(prepared);
      return;
    }
    const desired = { operation: 'client-config', scopes: granted, firstParty: true };
    const open = (
      await database.query<{ transition_key: string; target: unknown }>(
        `SELECT transition_key,target FROM auth_kind_consent_transition
         WHERE client_id=$1 AND account_id IS NULL AND state<>'applied'
         ORDER BY created_at DESC LIMIT 1`,
        [clientId],
      )
    ).rows[0];
    const sameTarget = (target: unknown) => {
      if (!target || typeof target !== 'object') return false;
      const value = target as Record<string, unknown>;
      return (
        value.operation === desired.operation &&
        value.firstParty === desired.firstParty &&
        JSON.stringify(value.scopes) === JSON.stringify(desired.scopes)
      );
    };
    const previousTransition =
      (
        await database.query<{ transition_id: string }>(
          `SELECT transition_id::text FROM auth_kind_consent_transition
         WHERE client_id=$1 ORDER BY created_at DESC,transition_id DESC LIMIT 1`,
          [clientId],
        )
      ).rows[0]?.transition_id ?? null;
    const transitionKey =
      open && sameTarget(open.target)
        ? open.transition_key
        : `kind-consent:website-client:${digestOf([
            clientId,
            previous?.scopes ?? null,
            previous?.first_party ?? null,
            granted,
            previousTransition,
            registration,
          ])}`;
    const changed = await kindConsent.writer.change({
      transitionKey,
      kind: 'client',
      clientId,
      target: desired,
      apply: (connection) => website.register(prepared, connection),
    });
    if (changed.status !== 'applied') throw new Denied(503);
  }

  const service: AuthService = {
    verifier: {
      issuer: options.issuer,
      audience: options.audience,
      jwksUrl: `${options.issuer}/.well-known/jwks.json`,
      algorithms: ['ES256'],
      accessTokenLifetimeSeconds: 300,
    },
    async registrationPasswordLimits() {
      const config = (await getContext()).password.config;
      return { minLength: config.minPasswordLength, maxLength: config.maxPasswordLength };
    },
    internal: {
      receivingClosure: createAuthReceivingClosureProducer(
        options.database,
        trustedAccess,
        fenceKindConsentErasure,
        options.emailChangeDelivery,
      ),
      kindConsentParticipant: kindConsent.participant,
      continueKindConsentInvalidations: () => kindConsent.writer.continuePending(),
      resolveRecoveryEstablishment: recoveryEstablishment.resolve,
      async accessTokenForProof(proof) {
        const scope = proofScope.getStore();
        const source = proofSources.get(proof);
        const live = () => {
          if (!source || !scope?.live || scope.proof !== proof || source.expiresAt <= Date.now()) throw new Denied();
        };
        // Copies, foreign instances and non-live proofs fail before any I/O.
        live();
        const issued = await withIssuance(proof.client_id, async () => {
          live();
          const current = (
            await database.query<{
              userId: string;
              clientId: string;
              grantedScope: string;
              authnEpoch: number;
              authTime: number;
              authMethods: string;
              expiresAt: Date;
            }>(
              'SELECT "userId","clientId","grantedScope","authnEpoch","authTime","authMethods","expiresAt" FROM session WHERE id=$1',
              [source!.id],
            )
          ).rows[0];
          if (
            !current ||
            current.userId !== proof.account_id ||
            current.clientId !== proof.client_id ||
            current.grantedScope !== proof.scope.join(' ') ||
            current.authnEpoch !== proof.authn_epoch ||
            current.authTime !== proof.auth_time ||
            current.authMethods !== proof.amr.join(' ') ||
            current.expiresAt.getTime() <= Date.now() ||
            proof.amr.includes('operator')
          )
            throw new Denied();
          const account = await activeActor(proof.account_id);
          if (account.automated || account.authnEpoch > proof.authn_epoch) throw new Denied();
          const client = await allowed(proof.account_id, { clientId: proof.client_id, scopes: proof.scope });
          await materialize(proof.account_id, proof.client_id, client.scopes, client.first_party);
          live();
          const expiresAt = Math.min(source!.expiresAt, current.expiresAt.getTime());
          const token = await signSessionAccessToken(signer, options, proof, expiresAt);
          live();
          if (expiresAt <= Date.now()) throw new Denied();
          return { token, expiresAt };
        });
        // Releasing the native issuance barrier is asynchronous too.
        live();
        if (issued.expiresAt <= Date.now()) throw new Denied();
        return issued.token;
      },
      async hasCurrentAuthSession(headers) {
        return (await presentedSession(headers)) !== null;
      },
      renamePageVisit(proof) {
        const source = proofSources.get(proof);
        const scope = proofScope.getStore();
        if (!source || !scope?.live || scope.proof !== proof || source.expiresAt <= Date.now()) throw new Denied();
        return privateReadViewer('rename', { proof, id: source.id }, undefined);
      },
      async isProofSessionCurrent(proof) {
        const scope = proofScope.getStore();
        const source = proofSources.get(proof);
        if (!source || !scope?.live || scope.proof !== proof || source.expiresAt <= Date.now()) return false;
        const current = (
          await database.query<{
            userId: string;
            clientId: string;
            grantedScope: string;
            authnEpoch: number;
            authTime: number;
            authMethods: string;
            expiresAt: Date;
          }>(
            'SELECT "userId","clientId","grantedScope","authnEpoch","authTime","authMethods","expiresAt" FROM session WHERE id=$1',
            [source.id],
          )
        ).rows[0];
        return Boolean(
          current &&
          current.userId === proof.account_id &&
          current.clientId === proof.client_id &&
          current.grantedScope === proof.scope.join(' ') &&
          current.authnEpoch === proof.authn_epoch &&
          current.authTime === proof.auth_time &&
          current.authMethods === proof.amr.join(' ') &&
          current.expiresAt.getTime() > Date.now(),
        );
      },
      async verifyAuthenticatorFloor(input) {
        const scope = authenticatorFloor.getStore();
        return (
          scope?.live === true && scope.input === input && service.internal.isProofSessionCurrent(scope.input.proof)
        );
      },
      pruneExpiredAuthenticatorArtifacts: () => authenticator.pruneExpiredArtifacts(database),
      redrivePasskeyRecovery: recovery.maintain,
      pruneExpiredVerifications: () => pruneExpiredVerifications(database),
      ...(emailChange
        ? {
            async redriveEmailChanges() {
              const page = await emailChanges.pendingPage(emailChangeAfterAccountId);
              emailChangeAfterAccountId = page.at(-1)?.accountId ?? '';
              let progressed = 0;
              for (const key of page) {
                const current = await emailChanges.read(key);
                if (!current) continue;
                try {
                  const result = await emailChange.finish(current);
                  if (!result || result.state !== current.state || result.noticeStatus !== current.noticeStatus)
                    progressed++;
                } catch {
                  // The native stage retains the original effect for exact redrive.
                }
              }
              return progressed;
            },
          }
        : {}),
      pruneExpiredSessions: (batch) => pruneExpiredSessions(database, batch),
      async eraseDueConsents(batch) {
        await fenceKindConsentErasure('consent-erasure-maintenance');
        return eraseDueConsents(database, batch);
      },
      hasDueConsentErasure: () => hasDueConsentErasure(database),
      pruneExpiredProtocolState: (batch) => pruneExpiredProtocolState(database, batch),
      trimSessionHistory: (accountId, batch) => trimSessionHistory(database, accountId, batch),
      sessionUpgradePage: (after, limit) => sessionUpgradePage(database, after, limit),
      signing: signer.control,
      sendAccountMail: (input) => accountMail(options, input),
      async provisionPasskey(input) {
        const { account, receipt } = await pendingProvisioning(input.authorization);
        if (account.automated || !input.sourceRegistrationId) throw new Denied();
        const digest = createHmac('sha256', options.secret)
          .update(
            JSON.stringify([
              'auth-passkey-provisioning-v1',
              account.accountId,
              input.email,
              input.bootstrap,
              receiptBinding(receipt),
            ]),
          )
          .digest();
        return commitProvisioning({
          authorization: input.authorization,
          receiptKey: `registration:${input.sourceRegistrationId}`,
          sourceRegistrationId: input.sourceRegistrationId,
          account,
          receipt,
          email: input.email,
          hash: null,
          bootstrap: input.bootstrap,
          digest,
        });
      },
      async provisionPassword(input) {
        const { account, receipt } = await pendingProvisioning(input.authorization);
        if (
          typeof input.email !== 'string' ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email) ||
          input.email.length > 254 ||
          typeof input.password !== 'string' ||
          input.password.length < (await getContext()).password.config.minPasswordLength ||
          input.password.length > (await getContext()).password.config.maxPasswordLength
        )
          throw new Denied(400);
        const hash = await (await getContext()).password.hash(input.password);
        if (input.idempotencyKey !== undefined || receipt) {
          const digest = createHmac('sha256', options.secret)
            .update(
              JSON.stringify(
                receipt
                  ? [
                      'auth-provisioning-v2',
                      account.accountId,
                      input.email.toLowerCase(),
                      input.password,
                      receiptBinding(receipt),
                    ]
                  : ['auth-provisioning-v1', account.accountId, input.email.toLowerCase(), input.password],
              ),
            )
            .digest();
          return commitProvisioning({
            authorization: input.authorization,
            receiptKey: input.idempotencyKey ?? `password:${account.accountId}`,
            sourceRegistrationId: input.sourceRegistrationId,
            account,
            receipt,
            email: input.email.toLowerCase(),
            hash,
            digest,
          });
        }
        // Use the official PostgreSQL adapter and its explicit external-ID facility.
        await (
          await getContext()
        ).adapter.transaction(async (transaction) => {
          const now = new Date();
          await transaction.create({
            model: 'user',
            forceAllowId: true,
            data: {
              id: account.accountId,
              name: '',
              email: input.email.toLowerCase(),
              emailVerified: false,
              image: null,
              createdAt: now,
              updatedAt: now,
            },
          });
          await transaction.create({
            model: 'account',
            data: {
              userId: account.accountId,
              accountId: account.accountId,
              providerId: 'credential',
              password: hash,
              createdAt: now,
              updatedAt: now,
            },
          });
        });
        return { accountId: account.accountId };
      },
      async openAutomatedSession(input) {
        const subject = await activeActor(input.subjectAccountId);
        if (!subject.automated) throw new Denied();
        const { receipt, subject: current, human } = await consume(input, 'session');
        await owner(current.accountId);
        const selected: Binding = {
          clientId: receipt.clientId,
          scopes: scopes(receipt.scopes),
          method: 'operator',
          subjectId: current.accountId,
          epoch: current.authnEpoch,
          opening: receipt,
          authTime: human.auth_time,
        };
        return establish(selected, input.headers);
      },
      async provisionCredentialless(input) {
        const { account, receipt } = await pendingProvisioning(input.authorization);
        if (!account.automated) throw new Denied();
        const digest = createHmac('sha256', options.secret)
          .update(JSON.stringify(['auth-credentialless-v1', account.accountId, receiptBinding(receipt)]))
          .digest();
        return commitProvisioning({
          authorization: input.authorization,
          receiptKey: input.idempotencyKey ?? `credentialless:${account.accountId}`,
          sourceRegistrationId: input.sourceRegistrationId,
          account,
          receipt,
          email: null,
          hash: null,
          digest,
        });
      },
      async startAccountErasure(accountId) {
        const account = trustedAccess.readErasureAccount
          ? await trustedAccess.readErasureAccount(accountId)
          : await trustedAccess.readAccount(accountId);
        if (!account || account.accountId !== accountId || account.state !== 'deleted' || !account.fenced)
          throw new Denied();
        const identity = await trustedAccess.readAuthErasureBarrier?.(accountId);
        if (!identity) {
          // Pending registration expiry has no active-account erasure barrier.
          // Access already fenced the account; an incomplete stage is the native
          // proof. Do not wait for Auth expiry markers the consumer never writes.
          const expiry = await database.query(
            'SELECT 1 FROM auth_registration_stage WHERE account_id=$1 AND completed_at IS NULL LIMIT 1',
            [accountId],
          );
          if (!expiry.rowCount) throw Object.assign(new Denied(503), { [missingPendingStage]: account.authnEpoch });
        }
        const id = await startNativeErasure(database, accountId, account.authnEpoch, identity ?? undefined);
        if (identity) await bindErasureBarrier(database, id, identity);
        return id;
      },
      async consumeAccountErasure(accountId, receiptId, workflowId) {
        if (DBOS.workflowID !== workflowId) throw new Denied();
        if (!trustedAccess.readAuthErasureSource) throw new Denied(503);
        const source = await trustedAccess.readAuthErasureSource({ accountId, receiptId });
        if (!source || source.accountId !== accountId || source.receiptId !== receiptId) throw new Denied();
        const account = trustedAccess.readErasureAccount
          ? await trustedAccess.readErasureAccount(accountId)
          : await trustedAccess.readAccount(accountId);
        if (!account || account.accountId !== accountId || account.state !== 'deleted' || !account.fenced)
          throw new Denied();
        const id = await startNativeErasure(database, accountId, account.authnEpoch, source, {
          identity: source,
          workflowId,
        });
        // No consumer resumes against Kernel evidence after this transfer. The
        // local obligation has everything required by its fixed native pages.
        const verified = await trustedAccess.readAuthErasureSource({ accountId, receiptId });
        if (!verified || JSON.stringify(verified) !== JSON.stringify(source)) throw new Denied();
        await dischargeErasureSource(database, id, source);
        try {
          await publishErasureProofs(database, trustedAccess, id);
        } catch {
          // Publication is independently redriven from the committed native
          // transfer. A lost reply must not strand other authorized releases.
          await database.query("UPDATE auth_erasure SET pending_code='source-submission' WHERE id=$1", [id]);
        }
        return id;
      },
      redriveErasureHistory: () => redriveErasureHistory(database, trustedAccess),
      retainWorkflowHistory: (retentionDays: number, invocation?: AuthRetentionInvocation) =>
        workflowRetention.batch(retentionDays, invocation),
      retireWorkflowCopy,
      fenceKindConsentErasure,
      nativeErasurePage: (id) =>
        nativeErasurePage(
          options.database,
          id,
          undefined,
          undefined,
          fenceKindConsentErasure,
          options.emailChangeDelivery,
        ),
      redriveNativeErasure: (runtime) =>
        redriveNativeErasure(options.database, runtime, fenceKindConsentErasure, options.emailChangeDelivery),
      async eraseAccount(accountId) {
        const account = trustedAccess.readErasureAccount
          ? await trustedAccess.readErasureAccount(accountId)
          : await trustedAccess.readAccount(accountId);
        if (!account || account.accountId !== accountId || account.state !== 'deleted' || !account.fenced)
          throw new Denied();
        const id = await service.internal.startAccountErasure(accountId);
        // Direct native callers share the exact obligation with host recovery.
        // Every page commits/releases before continuing; no owner/client list is retained.
        for (;;) {
          const page = await nativeErasurePage(
            options.database,
            id,
            undefined,
            undefined,
            fenceKindConsentErasure,
            options.emailChangeDelivery,
          );
          // Pending work and the user-deletion checkpoint both leave cleanup to native redrive.
          if (page.state !== 'more') return;
        }
      },
      verifyWebsiteSessionInvalidation(input) {
        return website.verifySessionInvalidation(input);
      },
      async stageCredentialEffect(input) {
        const human = await humanProof(input.headers);
        freshCredentialProof(human, input.subjectAccountId);
        const subject = await activeActor(text(input.subjectAccountId));
        if ((input.credential as { kind?: string })?.kind === 'passkey') throw new Denied(400);
        if (await policy(database, input.subjectAccountId)) throw new Denied(403);
        const { credential } = await credentials.normalize(input.credential);
        if (
          credential.kind === 'key' &&
          isPublisherKeyId(credential.kid) &&
          (!subject.automated ||
            (!('remove' in credential) && publisherKeyVersion(credential.kid) !== subject.operatorVersion))
        )
          throw new Denied();
        if (credential.kind === 'password' && credential.password !== null) {
          const config = (await getContext()).password.config;
          if (
            credential.password.length < config.minPasswordLength ||
            credential.password.length > config.maxPasswordLength
          )
            throw new Denied(400);
        }
        await owner(input.subjectAccountId);
        const stage = await credentials.stage({
          ...input,
          credential,
          human,
          sourceSessionId: proofSources.get(human)?.id,
        });
        if (stage.purpose === 'add-passkey' || stage.purpose === 'remove-passkey') throw new Denied(400);
        return {
          effectRef: stage.effectReference,
          key: stage.operationKey,
          subjectId: stage.subjectAccountId,
          purpose: stage.purpose,
          digest: stage.effectDigest,
        } satisfies CredentialEffectStageResponse;
      },
      async stagePasskeyEffect(input) {
        const human = await humanProof(input.headers);
        freshCredentialProof(human, input.subjectAccountId);
        const subject = await activeActor(text(input.subjectAccountId));
        if (subject.automated || human.account_id !== input.subjectAccountId) throw new Denied();
        if (input.credential?.kind !== 'passkey' || input.credential.remove !== true) throw new Denied(400);
        const { credential } = await credentials.normalize(input.credential);
        await owner(input.subjectAccountId);
        const stage = await credentials.stage({
          ...input,
          credential,
          human,
          sourceSessionId: proofSources.get(human)?.id,
        });
        if (stage.purpose !== 'remove-passkey') throw new Denied();
        return {
          effectRef: stage.effectReference,
          key: stage.operationKey,
          subjectId: stage.subjectAccountId,
          purpose: stage.purpose,
          digest: stage.effectDigest,
        };
      },
      async withFreshHuman(input, work) {
        const human = await humanProof(input.headers);
        if (input.fresh !== false) freshAuthentication(human);
        return withCredentialProof(human, () => work(human));
      },
      async approveCredentialEffect(input) {
        // Direct internal callers also receive one boundary deadline here;
        // Auth hosts pass the one created when their request arrived.
        const deadline = input.deadline ?? Date.now() + 3000;
        if (!trustedAccess.approveCredentialEffect) throw new Denied(503);
        const human = await humanProof(input.headers);
        freshCredentialProof(human, input.subjectAccountId);
        await activeActor(input.subjectAccountId);
        const stage = await credentialStage(input, human);
        if (!stage.row.committed_at) await credentials.current(database, stage);
        const approval = await withCredentialProof(
          human,
          () => {
            if (trustedAccess.passkeys)
              return trustedAccess.approveCredentialEffect!({ stage: stage.binding, human, deadline });
            const purpose = stage.binding.purpose;
            if (purpose === 'add-passkey' || purpose === 'remove-passkey') throw new Denied(503);
            return trustedAccess.approveCredentialEffect!({ stage: { ...stage.binding, purpose }, human, deadline });
          },
          deadline,
        );
        const expires = Date.parse(approval?.expiresAt);
        const source = proofSources.get(human);
        const approvalReferenceValid =
          stage.binding.purpose === 'set-password'
            ? isPasswordCredentialEffectApprovalReference(approval?.reference)
            : isCredentialEffectApprovalReference(approval?.reference);
        if (
          !approvalReferenceValid ||
          !isCredentialEffectApprovalExpiry(approval?.expiresAt) ||
          !Number.isFinite(expires) ||
          expires <= Date.now() ||
          expires > Date.now() + 60000 ||
          !source ||
          expires > source.expiresAt
        )
          throw new Denied();
        const live = await database.query(
          "SELECT 1 WHERE $1::timestamptz > statement_timestamp() AND $1::timestamptz <= statement_timestamp()+interval '60 seconds'",
          [approval.expiresAt],
        );
        if (live.rowCount !== 1) throw new Denied();
        return {
          reference: approval.reference,
          expiresAt: approval.expiresAt,
        } satisfies CredentialEffectApprovalResponse;
      },
      async applyCredentialEffect(input) {
        // Direct internal callers also receive one boundary deadline here;
        // Auth hosts pass the one created when their request arrived.
        const deadline = input.deadline ?? Date.now() + 3000;
        if (!trustedAccess.revalidateCredentialEffect) throw new Denied(503);
        const human = await humanProof(input.headers);
        freshCredentialProof(human, input.subjectAccountId);
        const subject = await activeActor(input.subjectAccountId);
        const stage = await credentialStage(input, human);
        const authorization = input.authorization;
        const revalidate = async (
          replay: boolean,
          consumedOpening?: CredentialEffectAuthorization<CredentialFloorPurpose>,
          floorReceipt?: CredentialFloorReceipt,
          committedOpeningReceiptId?: string,
        ) => {
          // This receipt identity comes only from Auth's atomically committed row.
          // It is never accepted from the public credential command's input.
          const validation = {
            stage: stage.binding,
            human,
            authorization,
            replay,
            deadline,
            ...(consumedOpening ? { consumedOpening } : {}),
            ...(floorReceipt ? { floorReceipt } : {}),
            ...(committedOpeningReceiptId ? { committedOpeningReceiptId } : {}),
          };
          await withCredentialProof(
            human,
            () => {
              if (trustedAccess.passkeys) return trustedAccess.revalidateCredentialEffect!(validation);
              const purpose = validation.stage.purpose;
              if (purpose === 'add-passkey' || purpose === 'remove-passkey') throw new Denied(503);
              const { consumedOpening: opening, ...pendingValidation } = validation;
              return trustedAccess.revalidateCredentialEffect!({
                ...pendingValidation,
                stage: { ...validation.stage, purpose },
                ...(opening ? { consumedOpening: { ...opening, purpose } } : {}),
              });
            },
            deadline,
          );
        };
        if (stage.row.committed_at) {
          const result = credentials.replayResult(stage, authorization);
          await revalidate(true, undefined, undefined, stage.row.opening_receipt_id ?? undefined);
          await humanProof(input.headers);
          return result;
        }
        await credentials.current(database, stage);
        const consumeInput = {
          authorization,
          subjectAccountId: input.subjectAccountId,
          operationKey: stage.binding.operationKey,
          effectReference: stage.binding.effectReference,
          human,
          deadline,
        };
        const purpose = stage.binding.purpose;
        const receipt = await withCredentialProof<
          EffectAuthorization | CredentialEffectAuthorization<CredentialFloorPurpose>
        >(
          human,
          () => {
            if (purpose === 'add-passkey' || purpose === 'remove-passkey') {
              if (subject.automated || human.account_id !== subject.accountId) throw new Denied();
              if (!trustedAccess.consumePasskeyAuthorization) throw new Denied(503);
              return trustedAccess.consumePasskeyAuthorization({ ...consumeInput, purpose });
            }
            if (!trustedAccess.consumeAuthorization) throw new Denied(503);
            return trustedAccess.consumeAuthorization({ ...consumeInput, purpose });
          },
          deadline,
        );
        const b = stage.binding;
        if (
          !receipt?.receiptId ||
          receipt.operationKey !== b.operationKey ||
          receipt.effectReference !== b.effectReference ||
          receipt.effectDigest !== b.effectDigest ||
          receipt.purpose !== b.purpose ||
          receipt.subjectAccountId !== b.subjectAccountId ||
          receipt.actingHumanId !== human.account_id ||
          receipt.clientId !== human.client_id ||
          JSON.stringify(receipt.scopes) !== JSON.stringify(human.scope) ||
          receipt.humanEpoch !== human.authn_epoch ||
          receipt.subjectEpoch !== subject.authnEpoch ||
          !Number.isFinite(Date.parse(receipt.expiresAt)) ||
          Date.parse(receipt.expiresAt) <= Date.now() ||
          Date.parse(receipt.expiresAt) > Date.now() + 60000 ||
          Date.parse(receipt.expiresAt) > (proofSources.get(human)?.expiresAt ?? 0) ||
          (subject.automated
            ? !receipt.operatorAccountId
            : receipt.operatorAccountId !== null || human.account_id !== subject.accountId)
        )
          throw new Denied();
        const consumed = receipt as CredentialEffectAuthorization<CredentialFloorPurpose>;
        const destructive =
          b.purpose === 'remove-password' ||
          b.purpose === 'remove-key' ||
          b.purpose === 'remove-passkey' ||
          (b.purpose === 'set-password' && b.credentialRowId !== null);
        let hash: string | null = null;
        if (stage.credential.kind === 'password' && stage.credential.password !== null)
          hash = await (await getContext()).password.hash(stage.credential.password);
        const connection = await database.connect();
        try {
          await connection.query('BEGIN');
          // Match native erasure's client-before-source-row order. Admission is
          // repeated by the existing write guard at the atomic credential CAS.
          await connection.query(
            'SELECT auth_erasure_admit_client($1),auth_erasure_admit($2),auth_erasure_admit($3),auth_erasure_admit($4)',
            [b.clientId, b.subjectAccountId, b.actingHumanId, consumed.operatorAccountId],
          );
          // Same native owner lock as session issuance/revocation. Credential-row
          // CAS still arbitrates recovery and legacy writers that use other locks.
          await connection.query('SELECT auth_assert_session_capacity($1,true)', [subject.accountId]);
          const locked = await credentials.read(input.effectRef, b, connection, true);
          if (locked.row.committed_at) {
            const result = credentials.replayResult(locked, authorization);
            await revalidate(true, undefined, undefined, locked.row.opening_receipt_id ?? undefined);
            await humanProof(input.headers);
            await connection.query('COMMIT');
            return result;
          }
          await credentials.current(connection, locked);
          if (locked.credential.kind === 'passkey' && !locked.credential.remove)
            await distinctKey(connection, {
              id: locked.credential.credentialID,
              publicKey: locked.credential.publicKey,
              counter: locked.credential.counter,
            });
          if (!subject.automated && (await policy(connection, subject.accountId))) {
            const credential = locked.credential;
            if (credential.kind !== 'passkey') throw new Denied(403);
            await consumeConfirmation(
              connection,
              proofSources.get(human)!.id,
              subject.accountId,
              b.purpose,
              credential.remove ? credential.id : credential.registrationDigest,
              input.headers,
            );
          }
          if (
            !subject.automated &&
            (b.purpose === 'remove-password' || b.purpose === 'remove-key' || b.purpose === 'remove-passkey')
          ) {
            const remaining = (
              await connection.query(
                `SELECT
              EXISTS(SELECT 1 FROM account WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL AND $2 <> 'remove-password')
              OR EXISTS(SELECT 1 FROM passkey WHERE "userId"=$1 AND ($2 <> 'remove-passkey' OR id<>$3) LIMIT 1) AS allowed`,
                [subject.accountId, b.purpose, stage.credential.kind === 'passkey' ? stage.credential.id : ''],
              )
            ).rows[0];
            if (!remaining.allowed) throw new Denied(409);
          }
          await revalidate(false, consumed);
          await humanProof(input.headers);
          const before = await activeActor(subject.accountId);
          if (before.authnEpoch !== subject.authnEpoch) throw new Denied();
          let floor: CredentialFloorReceipt | undefined;
          if (destructive) {
            if (!trustedAccess.advanceCredentialFloor) throw new Denied(503);
            floor = await withCredentialProof(
              human,
              () => {
                const input = {
                  stage: b,
                  consumedOpening: consumed,
                  expectedPreviousFloor: subject.authnEpoch,
                  key: b.operationKey,
                  purpose: b.purpose,
                  deadline,
                };
                if (trustedAccess.passkeys) return trustedAccess.advanceCredentialFloor!(input);
                const purpose = b.purpose;
                if (purpose === 'add-passkey' || purpose === 'remove-passkey') throw new Denied(503);
                return trustedAccess.advanceCredentialFloor!({
                  ...input,
                  stage: { ...b, purpose },
                  consumedOpening: { ...consumed, purpose },
                  purpose,
                });
              },
              deadline,
            );
            if (
              !floor?.receiptId ||
              floor.accountId !== b.subjectAccountId ||
              floor.operationKey !== b.operationKey ||
              floor.effectReference !== b.effectReference ||
              floor.effectDigest !== b.effectDigest ||
              floor.purpose !== b.purpose ||
              floor.openingReceiptId !== consumed.receiptId ||
              floor.previousFloor !== subject.authnEpoch ||
              floor.minimumAuthnEpoch !== subject.authnEpoch + 1 ||
              floor.fenced !== !!before.fenced
            )
              throw new Denied();
          }
          const current = await activeActor(subject.accountId);
          if (
            current.authnEpoch !== (floor?.minimumAuthnEpoch ?? subject.authnEpoch) ||
            !!current.fenced !== !!before.fenced
          )
            throw new Denied();
          // A destructive own operation invalidates its source proof. Only the
          // exact committed barrier can finish this in-flight operation; native
          // revalidation must enforce that exception, never authorize a retry.
          if (human.account_id !== subject.accountId || !floor) await humanProof(input.headers);
          await credentials.mutate(connection, locked, hash);
          if (destructive) await connection.query('SELECT auth_revoke_sessions($1)', [subject.accountId]);
          await revalidate(false, consumed, floor);
          if (human.account_id !== subject.accountId || !floor) await humanProof(input.headers);
          if ((await activeActor(subject.accountId)).authnEpoch !== current.authnEpoch) throw new Denied();
          await connection
            .query('SELECT 1 WHERE $1::timestamptz > statement_timestamp()', [consumed.expiresAt])
            .then((result) => {
              if (result.rowCount !== 1) throw new Denied();
            });
          const result: CredentialEffectApplyResponse = { receiptId: locked.row.receipt_id, replayed: false };
          const committed = await connection.query(
            `UPDATE auth_effect_receipt SET opening_receipt_id=$2,minimum_authn_epoch=$3,committed_result=$4,opening_reference=$5,committed_at=statement_timestamp()
            WHERE receipt_id=$1 AND committed_at IS NULL`,
            [locked.row.receipt_id, consumed.receiptId, current.authnEpoch, result, authorization],
          );
          if (committed.rowCount !== 1) throw new Denied();
          await connection.query('COMMIT');
          return result;
        } catch (error) {
          await connection.query('ROLLBACK');
          throw error;
        } finally {
          connection.release();
        }
      },
      verifyCredentialEffect: credentials.verify,
      async reduceConsent(input) {
        const granted = scopes(input.scopes);
        const client = await clientFor(text(input.clientId));
        if (client.first_party || granted.some((scope) => !client.scopes.includes(scope))) throw new Denied();
        const current = trustedAccess.readRecoveryAccount
          ? await trustedAccess.readRecoveryAccount(input.accountId)
          : await trustedAccess.readAccount(input.accountId);
        if (
          !current ||
          current.accountId !== input.accountId ||
          !current.fenced ||
          !input.barrier.receiptId ||
          input.barrier.accountId !== input.accountId ||
          !Number.isSafeInteger(input.barrier.minimumAuthnEpoch) ||
          input.barrier.minimumAuthnEpoch <= 0 ||
          current.authnEpoch < input.barrier.minimumAuthnEpoch
        )
          throw new Denied();
        const changed = await kindConsent.writer.change({
          transitionKey: `kind-consent:barrier-reduction:${digestOf([
            input.accountId,
            client.client_id,
            input.barrier.receiptId,
            input.barrier.minimumAuthnEpoch,
          ])}`,
          kind: 'consent',
          accountId: input.accountId,
          clientId: client.client_id,
          target: { operation: 'consent-upsert', scopes: granted },
          async apply(connection) {
            const prior = (
              await connection.query<{ scopes: string[] }>(
                'SELECT scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
                [input.accountId, client.client_id],
              )
            ).rows[0];
            if (!prior || granted.some((scope) => !prior.scopes.includes(scope))) throw new Denied();
            const receipt = (
              await connection.query<{ account_id: string; purpose: string; minimum_authn_epoch: number }>(
                'INSERT INTO auth_effect_receipt (receipt_id,account_id,purpose,minimum_authn_epoch) VALUES ($1,$2,$3,$4) ON CONFLICT (receipt_id) DO UPDATE SET receipt_id=EXCLUDED.receipt_id RETURNING account_id,purpose,minimum_authn_epoch',
                [input.barrier.receiptId, input.accountId, 'consent-reduction', input.barrier.minimumAuthnEpoch],
              )
            ).rows[0]!;
            if (
              receipt.account_id !== input.accountId ||
              receipt.purpose !== 'consent-reduction' ||
              receipt.minimum_authn_epoch !== input.barrier.minimumAuthnEpoch
            )
              throw new Denied();
            await connection.query('UPDATE auth_consent SET scopes=$3 WHERE account_id=$1 AND client_id=$2', [
              input.accountId,
              client.client_id,
              granted,
            ]);
          },
        });
        if (changed.status !== 'applied') throw new Denied(503);
        await (await getContext()).internalAdapter.deleteUserSessions(input.accountId);
      },
      ...authority.internal,
      async revokeSessions(accountId, cleanup) {
        if (cleanup && 'original' in cleanup) {
          if (cleanup.original.accountId !== accountId) throw new Denied();
          return revokeNativeSessions(database, cleanup.original, cleanup.deadline);
        }
        if (cleanup?.boundedCleanup) return authority.cleanupFencedSessions(accountId, cleanup.barrier);
        await (await getContext()).internalAdapter.deleteUserSessions(accountId);
      },
      registerWebsiteClient: (registration) => registerWebClient(WEBSITE_CLIENT_ID, registration),
      registerVaultClient: ({ origin, publicJwks }) =>
        registerWebClient(VAULT_WEB_CLIENT_ID, {
          publicJwks,
          redirectUris: [`${issuerOrigin(origin).origin}/auth/callback`],
          postLogoutRedirectUris: [],
          scopes: ['openid'],
        }),
      scrubMetadataConfiguration: (store) => scrubMetadataConfigurationPage(database, store),
      developerReviewQueue: (after) => reviewQueue(database, after),
      async reviewDeveloperApp(input) {
        if (input.decision === 'publish') await publisher(input.owner, input.owner_kind === 'organization');
        return reviewApp(database, input);
      },
      async registerClient(input) {
        if (input.mode !== undefined && input.mode !== 'create-or-match') throw new Denied(400);
        const id = text(input.clientId);
        let displayName: string | null = null;
        if (input.displayName !== undefined) {
          if (typeof input.displayName !== 'string') throw new Denied(400);
          displayName = input.displayName.trim();
          if (!displayName || displayName.length > 100) throw new Denied(400);
        }
        if (typeof input.firstParty !== 'boolean') throw new Denied(400);
        // A small mounted Website catalogue can have fewer actions than a reserved
        // device client. Only that exact device registration uses its independent bound.
        const ceiling = isDeviceClientId(id) ? deviceScopeCeiling(id) : undefined;
        const granted = ceiling ? normalizeScopes(input.scopes, ceiling.length) : scopes(input.scopes);
        if (
          id === WEBSITE_CLIENT_ID ||
          id === VAULT_WEB_CLIENT_ID ||
          (ceiling && (!input.firstParty || !sameScopeSet(granted, ceiling))) ||
          (id === PERSONAL_AGENT_CLIENT_ID && displayName !== PERSONAL_AGENT_NAME) ||
          isDeveloperClientId(id) ||
          granted.includes('media:complete')
        )
          throw new Denied(400);
        const observed =
          input.mode === 'create-or-match'
            ? null
            : ((
                await database.query<{ scopes: string[]; first_party: boolean }>(
                  'SELECT scopes,first_party FROM auth_client WHERE client_id=$1',
                  [id],
                )
              ).rows[0] ?? null);
        const sameAuthority =
          !!observed &&
          observed.first_party === input.firstParty &&
          JSON.stringify(observed.scopes) === JSON.stringify(granted);
        const applyRegistration = async (connection: PoolClient, expected: typeof observed) => {
          if ((await connection.query('SELECT client_id FROM auth_client_reduction WHERE client_id=$1', [id])).rowCount)
            throw new Denied();
          const previous =
            (await connection.query<Client>('SELECT * FROM auth_client WHERE client_id=$1 FOR UPDATE', [id])).rows[0] ??
            null;
          // Startup must decide against the writer that committed while it waited
          // for this lock. A match never changes authority or enters a transition.
          if (previous && input.mode === 'create-or-match') {
            if (
              previous.first_party !== input.firstParty ||
              (id === PERSONAL_AGENT_CLIENT_ID && previous.display_name !== PERSONAL_AGENT_NAME) ||
              new Set(previous.scopes).size !== granted.length ||
              previous.scopes.some((scope) => !granted.includes(scope))
            )
              throw new Denied();
            return true;
          }
          if (
            expected &&
            (!previous ||
              previous.first_party !== expected.first_party ||
              JSON.stringify(previous.scopes) !== JSON.stringify(expected.scopes))
          )
            return false;
          if (!expected && previous) return false;
          // Shrink requires the existing durable multi-account coordinator.
          if (
            previous &&
            (previous.scopes.some((scope) => !granted.includes(scope)) || (previous.first_party && !input.firstParty))
          )
            throw new Denied();
          await configureClientLabel(connection, id, displayName);
          await connection.query(
            'INSERT INTO auth_client (client_id, first_party, scopes, display_name) VALUES ($1,$2,$3,$4) ON CONFLICT (client_id) DO UPDATE SET first_party=EXCLUDED.first_party, scopes=EXCLUDED.scopes, display_name=EXCLUDED.display_name',
            [id, input.firstParty, granted, displayName],
          );
          if (!previous)
            await connection.query(
              'INSERT INTO auth_client_coverage (client_id,ready,ready_after) VALUES ($1,true,CURRENT_TIMESTAMP)',
              [id],
            );
          return true;
        };
        if (!observed || sameAuthority) {
          const connection = await database.connect();
          try {
            await connection.query('BEGIN');
            await connection.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auth-client:${id}`]);
            if (!(await applyRegistration(connection, observed))) throw new Denied(503);
            await connection.query('COMMIT');
          } catch (error) {
            await connection.query('ROLLBACK');
            throw error;
          } finally {
            connection.release();
          }
          return;
        }
        const desired = { operation: 'client-config', scopes: granted, firstParty: input.firstParty };
        const open = (
          await database.query<{ transition_key: string; target: unknown }>(
            `SELECT transition_key,target FROM auth_kind_consent_transition
             WHERE client_id=$1 AND account_id IS NULL AND state<>'applied'
             ORDER BY created_at DESC LIMIT 1`,
            [id],
          )
        ).rows[0];
        const matchesTarget = (target: unknown) => {
          if (!target || typeof target !== 'object') return false;
          const value = target as Record<string, unknown>;
          return (
            value.operation === desired.operation &&
            value.firstParty === desired.firstParty &&
            JSON.stringify(value.scopes) === JSON.stringify(desired.scopes)
          );
        };
        const lastTransition =
          (
            await database.query<{ transition_id: string }>(
              `SELECT transition_id::text FROM auth_kind_consent_transition
             WHERE client_id=$1 ORDER BY created_at DESC,transition_id DESC LIMIT 1`,
              [id],
            )
          ).rows[0]?.transition_id ?? null;
        const transitionKey =
          open && matchesTarget(open.target)
            ? open.transition_key
            : `kind-consent:client:${digestOf([id, observed.scopes, observed.first_party, desired, lastTransition])}`;
        const changed = await kindConsent.writer.change({
          transitionKey,
          kind: 'client',
          clientId: id,
          target: desired,
          async apply(connection) {
            await applyRegistration(connection, observed);
          },
        });
        if (changed.status !== 'applied') throw new Denied(503);
        const committed = (
          await database.query<{ scopes: string[]; first_party: boolean }>(
            'SELECT scopes,first_party FROM auth_client WHERE client_id=$1',
            [id],
          )
        ).rows[0];
        if (
          !committed ||
          committed.first_party !== input.firstParty ||
          JSON.stringify(committed.scopes) !== JSON.stringify(granted)
        )
          throw new Denied(503);
      },
    },
    security: {
      listClients: (input) => readSecurityInventory(input, inventory.clients),
      listConsents: (input) => readSecurityInventory(input, inventory.consents),
    },
    async handler(request) {
      const url = new URL(request.url);
      const inventoryRead = request.method === 'GET' && (url.pathname === '/clients' || url.pathname === '/consents');
      const consentRead = request.method === 'GET' && /^\/consent\/[^/]+$/.test(url.pathname);
      const activityReview = url.pathname === '/security-activity/review';
      const activityRead = url.pathname === '/security-activity';
      const identityRead = url.pathname === '/account-identity';
      const exportRead = url.pathname === '/account-data';
      const signInPageRead = url.pathname === '/signin/page';
      const recoveryPageRead = url.pathname === '/recovery/page';
      const securityRead = url.pathname === '/security-page';
      const respond = (data: unknown, status = 200) => {
        const response = json(data, status);
        if (
          inventoryRead ||
          consentRead ||
          identityRead ||
          exportRead ||
          activityRead ||
          activityReview ||
          signInPageRead ||
          recoveryPageRead ||
          securityRead ||
          url.pathname === '/developer/apps' ||
          url.pathname.startsWith('/connect/')
        )
          response.headers.set('cache-control', 'private, no-store');
        return response;
      };
      const deadline = Date.now() + 3000;
      try {
        const browserResponse = await bindingCookies.route(
          request,
          async () => (await presentedSession(request.headers))?.session.id,
        );
        if (browserResponse) return browserResponse;
        if (url.pathname.startsWith('/api/auth/callback/')) {
          if (
            !social ||
            request.method !== 'GET' ||
            url.origin !== options.issuer ||
            request.headers.has('authorization')
          )
            throw new Denied(404);
          return await social.callback(request);
        }
        if (url.pathname.startsWith('/signin/social/')) {
          if (url.origin !== options.issuer || url.search || request.headers.has('authorization'))
            throw new Denied(400);
          if (request.method === 'GET' && url.pathname === '/signin/social/links')
            return await socialLinks(request.headers);
        }
        if (url.pathname.startsWith('/recovery/passkey/')) {
          if (
            request.method !== 'POST' ||
            url.search ||
            request.headers.has('authorization') ||
            request.headers.get('origin') !== options.issuer ||
            request.headers.get('sec-fetch-site') === 'cross-site'
          )
            throw new Denied(403);
          const body = await bodyOf(request, 65536);
          try {
            return respond(await recovery.handle(url.pathname, request.headers, body));
          } catch {
            return respond({ error: 'recovery_unavailable' }, 400);
          }
        }
        if (url.pathname === '/platform-admin')
          return platformAdminRequest(service, trustedAccess.platformAdmin, request, deadline);
        if (url.pathname.startsWith('/connect/') || url.pathname === '/developer/apps') {
          const path = url.pathname;
          const directory = path === '/connect/apps' && request.method === 'GET';
          if (url.origin !== options.issuer || (url.search && !directory)) throw new Denied(400);
          if (request.method === 'GET' && path === '/connect/.well-known/openid-configuration') {
            return json({
              issuer: connectIssuer,
              authorization_endpoint: `${connectIssuer}/authorize`,
              token_endpoint: `${connectIssuer}/token`,
              userinfo_endpoint: `${connectIssuer}/userinfo`,
              jwks_uri: `${options.issuer}/.well-known/jwks.json`,
              response_types_supported: ['code'],
              grant_types_supported: ['authorization_code'],
              code_challenge_methods_supported: ['S256'],
              subject_types_supported: ['pairwise'],
              scopes_supported: [
                'openid',
                'profile',
                'email',
                ...(trustedAccess.readConnectReadingPreview ? ['reading_status'] : []),
              ],
              token_endpoint_auth_methods_supported: ['none'],
              id_token_signing_alg_values_supported: ['ES256'],
              authorization_response_iss_parameter_supported: true,
              claims_supported: [
                'iss',
                'sub',
                'aud',
                'iat',
                'exp',
                'nonce',
                'auth_time',
                'name',
                'preferred_username',
                'email',
                'email_verified',
                ...(trustedAccess.readConnectReadingPreview ? ['reading_status'] : []),
              ],
            });
          }
          if (
            [
              '/connect/apps',
              '/connect/token',
              '/connect/userinfo',
              '/connect/review',
              '/connect/decision',
              '/connect/sharing',
              '/developer/apps',
            ].includes(path) &&
            !(await chargeTransportAttempt(database, options.secret, options.issuer, path, 60, 120, 6000))
          ) {
            const response = json({ error: 'temporarily_unavailable' }, 429);
            response.headers.set('retry-after', '60');
            return response;
          }
          if (directory) {
            const after = url.searchParams.get('after');
            const keys = url.searchParams.getAll('app_id');
            if (url.searchParams.size !== keys.length + (after === null ? 0 : 1)) throw new Denied(400);
            return json(
              await appDirectory(
                database,
                after,
                async (owner, team) => {
                  if (Date.now() >= deadline || request.signal.aborted) throw new Denied(503);
                  try {
                    return await publisher(owner, team, undefined, deadline);
                  } catch (error) {
                    if (error instanceof Denied && (error.status === 401 || error.status === 403)) return false;
                    throw error;
                  }
                },
                keys.length ? keys : undefined,
              ),
            );
          }
          if (path === '/connect/token') {
            if (request.method !== 'POST' || request.headers.has('authorization'))
              return json({ error: 'invalid_request' }, 400);
            try {
              return json(await connect.exchange(request));
            } catch (error) {
              if (!isConnectRefusal(error)) return json({ error: 'temporarily_unavailable' }, 503);
              return json({ error: 'invalid_grant' }, 400);
            }
          }
          if (path === '/connect/userinfo' && request.method === 'GET') {
            try {
              return json(await connect.userInfo(request.headers.get('authorization') ?? ''));
            } catch (error) {
              if (!isConnectRefusal(error)) return json({ error: 'temporarily_unavailable' }, 503);
              const response = json({ error: 'invalid_token' }, 401);
              response.headers.set('WWW-Authenticate', 'Bearer error="invalid_token"');
              return response;
            }
          }
          if (!['/connect/review', '/connect/decision', '/connect/sharing', '/developer/apps'].includes(path))
            throw new Denied(404);
          if (
            request.method !== 'POST' ||
            request.headers.get('origin') !== options.issuer ||
            request.headers.get('sec-fetch-site') === 'cross-site' ||
            request.headers.has('authorization')
          )
            throw new Denied(403);
          const body = await bodyOf(request);
          const viewer = await interactiveViewer(request.headers);
          const recheck = async () => {
            const next = await interactiveViewer(request.headers);
            if (
              viewer.id !== next.id ||
              viewer.proof.account_id !== next.proof.account_id ||
              viewer.proof.authn_epoch !== next.proof.authn_epoch
            )
              throw new Denied(409);
          };
          if (path === '/developer/apps') {
            const manage = (organization?: DeveloperOrganization, checkOwner?: () => Promise<void>) =>
              authority.withCheckout(async () => {
                const current = async () => {
                  await recheck();
                  if (checkOwner) {
                    await checkOwner();
                    // A post-commit refusal must not claim the write was never applied.
                    if (trustedNowSeconds() - viewer.proof.auth_time > securityFreshAuthenticationSeconds)
                      throw new Denied(401);
                  }
                };
                const result = await manageApps(database, viewer.proof.account_id, body, current, organization);
                await current();
                return result;
              });
            if (!Object.hasOwn(body, 'organization_id')) return respond(await manage());
            const organizationId = body.organization_id;
            if (!isDeveloperOrganizationId(organizationId)) throw new Denied(400);
            const human = viewer.proof;
            if (
              human.client_id !== AUTH_MANAGEMENT_CLIENT_ID ||
              !interactiveSecuritySession(human) ||
              human.scope.length !== 1
            )
              throw new StepUpRequired();
            freshAuthentication(human);
            if (!trustedAccess.withDeveloperOrganization) throw new Denied(503);
            // Establish the live native actor before taking the Auth writer lease.
            return respond(
              await withCredentialProof(
                human,
                () =>
                  trustedAccess.withDeveloperOrganization!(
                    {
                      human,
                      organizationId,
                      deadline,
                    },
                    (organization, checkOwner) => {
                      if (!validDeveloperOrganization(organization) || organization.organization_id !== organizationId)
                        throw new Denied(403);
                      return manage(organization, checkOwner);
                    },
                  ),
                deadline,
              ),
            );
          }
          if (path === '/connect/sharing') {
            fields(
              body,
              body.action === 'list'
                ? ['action', 'after', 'viewer']
                : body.action === 'check'
                  ? ['action', 'account_id', 'client_id', 'viewer']
                  : ['action', 'account_id', 'client_id', 'revision', 'retain'],
            );
            const tag =
              body.action === 'list' || body.action === 'check'
                ? privateReadViewer('sharing', viewer, body.viewer)
                : null;
            const result = await connect.sharing(viewer, body);
            await recheck();
            return respond(tag ? { ...result, viewer: tag } : result);
          }
          const decision = path === '/connect/decision';
          fields(body, decision ? ['query', 'review', 'until', 'allow', 'claims'] : ['query']);
          const result = await connect.authorize(viewer, body, decision, deadline);
          await recheck();
          return respond(result);
        }
        const deviceResponse = await device.handler(request, url, deadline);
        if (deviceResponse) return deviceResponse;
        const protocol = await website.handler(request, deadline);
        if (protocol) return protocol;
        if (url.origin !== options.issuer || (url.search && !inventoryRead && !consentRead)) throw new Denied(400);
        if (url.pathname === '/vault-pair' && request.method === 'POST') {
          if (
            request.headers.get('origin') !== options.issuer ||
            request.headers.has('authorization') ||
            request.headers.get('sec-fetch-site') === 'cross-site'
          )
            throw new Denied(403);
          const human = await sessionProof(request.headers);
          const session = proofSources.get(human)!.id;
          if (!(await website.vaultSession(human.account_id, session))) throw new Denied(403);
          return await confirmPairing(database, human.account_id, session, await bodyOf(request));
        }
        if (url.pathname === '/internal/vault/session') {
          const key = options.vaultSessionSecret;
          if (request.method !== 'POST' || !key || !options.installedWebClients?.vault) throw new Denied(404);
          const expected = Buffer.from('Bearer ' + key);
          const supplied = Buffer.from(request.headers.get('authorization') ?? '');
          if (
            !/^[a-zA-Z0-9_-]{43}$/.test(key) ||
            supplied.length !== expected.length ||
            !timingSafeEqual(supplied, expected) ||
            request.headers.has('cookie')
          )
            throw new Denied(401);
          const body = await bodyOf(request);
          fields(body, ['account', 'session', 'code', 'generation', 'review', 'callback']);
          const account = text(body.account),
            session = text(body.session);
          if (!(await website.vaultSession(account, session))) throw new Denied(403);
          if (body.code !== undefined) return await reviewPairing(database, account, session, body);
          return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
        }
        if (identityRead || activityRead || activityReview || exportRead) {
          if (
            request.method !== 'POST' ||
            request.headers.get('origin') !== options.issuer ||
            request.headers.get('sec-fetch-site') === 'cross-site' ||
            request.headers.has('authorization')
          )
            throw new Denied(403);
          const body = await bodyOf(request);
          if (identityRead) {
            const home = body.activity === true;
            fields(body, home ? ['activity'] : []);
            return respond((await readAccountIdentity(request.headers, home, deadline)).identity);
          }
          fields(
            body,
            exportRead
              ? ['account_id', 'category', 'cursor']
              : activityReview
                ? ['account_id', 'revision']
                : ['viewer'],
          );
          return respond(
            await readSecurityInventory<Record<string, unknown>>({ headers: request.headers }, async (binding) => {
              const viewer = await interactiveViewer(request.headers);
              if (viewer.id !== binding.sessionId || viewer.proof.account_id !== binding.accountId) throw new Denied();
              if (exportRead) return accountData(database, inventory, scopeLimit, binding, body, trustedNowSeconds);
              if (!activityReview) {
                const tag = privateReadViewer('activity', viewer, body.viewer);
                return { ...(await securityActivity(database, binding.accountId)), viewer: tag };
              }
              if (body.account_id !== binding.accountId) throw new Denied(409);
              if (
                typeof body.revision !== 'string' ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.revision)
              )
                throw new Denied(400);
              return reviewSecurityActivity(database, binding, body.revision);
            }),
          );
        }
        if (signInPageRead || recoveryPageRead) {
          if (
            request.method !== 'POST' ||
            request.headers.get('origin') !== options.issuer ||
            request.headers.get('sec-fetch-site') === 'cross-site' ||
            request.headers.has('authorization')
          )
            throw new Denied(403);
          const body = await bodyOf(request);
          fields(body, recoveryPageRead ? ['stage'] : ['query']);
          if (recoveryPageRead ? !isRecoveryPageStage(body.stage) : typeof body.query !== 'string')
            throw new Denied(400);
          const stage = body.stage;
          if (recoveryPageRead && isRecoveryPageStage(stage) && stage !== 'step-up')
            return respond(recoveryPage(stage, (await getContext()).password.config));
          let viewer: SignInPageViewer;
          let federated = false;
          try {
            const observed = await (recoveryPageRead
              ? observeRecoveryViewer(() => readAccountIdentity(request.headers))
              : readAccountIdentity(request.headers));
            const { identity } = observed;
            federated = observed.federated;
            viewer = { kind: 'signed-in', account_id: identity.account_id, email: identity.email };
          } catch (error) {
            if (!(error instanceof Denied) || error.status !== 401) throw error;
            viewer = { kind: 'signed-out' };
          }
          const page =
            recoveryPageRead && isRecoveryPageStage(stage)
              ? recoveryPage(stage, (await getContext()).password.config, viewer)
              : signInPage(body.query as string, options.issuer, viewer);
          if (!page) throw new Denied(400);
          // Only ordinary browser destinations accept provider evidence. A saved
          // social session must authenticate natively before device or account actions.
          const offerSocial =
            signInPageRead &&
            typeof page.continuation === 'object' &&
            (page.continuation.href === '/security' || page.continuation.href.startsWith('/authorize?'));
          if (!offerSocial && federated && typeof page.continuation === 'object')
            page.continuation.requires_sign_in = true;
          const response = respond(page);
          if (signInPageRead && (viewer.kind === 'signed-in' || accounts.present(request.headers)))
            response.headers.set('X-Rezics-Account-Chooser', '1');
          if (offerSocial && options.social?.enabled.length)
            response.headers.set('X-Rezics-Social-Providers', options.social.enabled.join(','));
          return response;
        }
        if (securityRead) {
          if (request.method !== 'GET' || request.headers.has('authorization')) throw new Denied(403);
          return respond(
            await readSecurityInventory({ headers: request.headers }, async (binding) => {
              const human = await humanProof(request.headers);
              if (human.account_id !== binding.accountId || proofSources.get(human)!.id !== binding.sessionId)
                throw new Denied();
              const admitted = await database.query(
                'SELECT client_id FROM auth_client WHERE client_id=$1 AND disabled=false AND NOT erasure_fenced',
                [binding.clientId],
              );
              if (!admitted.rowCount) throw new Denied();
              return composeSecurityPage(database, {
                account_id: binding.accountId,
                session_id: binding.sessionId,
                client_id: binding.clientId,
                now: trustedNowSeconds(),
                fresh:
                  human.amr[0] !== 'federated' &&
                  trustedNowSeconds() - human.auth_time <= securityFreshAuthenticationSeconds,
                credentialScope: human.scope.includes(AUTH_MANAGEMENT_SCOPES.security[0]),
                sessionRevokeScope: interactiveSecuritySession(human),
                passwordCommands:
                  !(await policy(database, human.account_id)) &&
                  !!(
                    trustedAccess.approveCredentialEffect &&
                    trustedAccess.revalidateCredentialEffect &&
                    trustedAccess.advanceCredentialFloor
                  ),
                credentialCommands: !!(
                  trustedAccess.passkeys &&
                  trustedAccess.approveCredentialEffect &&
                  trustedAccess.revalidateCredentialEffect &&
                  trustedAccess.advanceCredentialFloor
                ),
              });
            }),
          );
        }
        if (inventoryRead) {
          const input = { ...securityPageQuery(url.searchParams), headers: request.headers };
          return respond(
            await (url.pathname === '/clients'
              ? service.security.listClients(input)
              : service.security.listConsents(input)),
          );
        }
        if (url.pathname === '/.well-known/jwks.json' && request.method === 'GET') return json(await signer.getJwks());
        if (url.pathname === '/session' && request.method === 'GET') return json(await sessionProof(request.headers));
        if (url.pathname === '/passkeys' && request.method === 'GET') {
          if (request.headers.get('origin') !== options.issuer) throw new Denied(403);
          const human = await humanProof(request.headers);
          const result = await database.query(
            'SELECT id,name,"createdAt" AS created_at,last_used_at FROM passkey WHERE "userId"=$1 ORDER BY id LIMIT $2',
            [human.account_id, securityResponseLimits.passkeys + 1],
          );
          const limit = securityResponseLimits.passkeys;
          return json({
            passkeys: result.rows.slice(0, limit).map(securityPasskey),
            truncated: result.rows.length > limit,
          });
        }
        if (consentRead) {
          const human = await humanProof(request.headers);
          let clientId: string;
          try {
            clientId = decodeURIComponent(url.pathname.slice('/consent/'.length));
          } catch {
            throw new Denied(400);
          }
          const client = await clientFor(clientId, 404);
          if (client.first_party) throw new Denied(404);
          if ([...url.searchParams.keys()].some((key) => key !== 'scope')) throw new Denied(400);
          const requestedValues = url.searchParams.getAll('scope');
          if (requestedValues.length > 1) throw new Denied(400);
          const requested = parseConsentRequestedScopes(requestedValues[0] ?? '');
          if (!requested) throw new Denied(400);
          const page = await withIssuance(clientId, async () => {
            const before = await humanProof(request.headers);
            const beforeSource = proofSources.get(before);
            const initialSource = proofSources.get(human);
            if (
              !beforeSource ||
              !initialSource ||
              beforeSource.id !== initialSource.id ||
              before.account_id !== human.account_id ||
              before.client_id !== human.client_id ||
              before.authn_epoch !== human.authn_epoch ||
              before.auth_time !== human.auth_time ||
              JSON.stringify(before.scope) !== JSON.stringify(human.scope) ||
              JSON.stringify(before.amr) !== JSON.stringify(human.amr)
            )
              throw new Denied(409);
            const currentClient = await clientFor(clientId, 404);
            if (currentClient.first_party) throw new Denied(404);
            return withConsent(before.account_id, clientId, async (connection) => {
              const identity = await readNativeAccountIdentity(database, before.account_id);
              const consent =
                (
                  await connection.query<{ scopes: string[]; pending_scopes: string[] | null }>(
                    'SELECT scopes,pending_scopes FROM auth_consent WHERE account_id=$1 AND client_id=$2',
                    [before.account_id, currentClient.client_id],
                  )
                ).rows[0] ?? null;
              const afterClient = await clientFor(clientId, 404);
              const after = await humanProof(request.headers);
              const afterSource = proofSources.get(after);
              if (
                !afterSource ||
                afterSource.id !== beforeSource.id ||
                after.account_id !== before.account_id ||
                after.client_id !== before.client_id ||
                after.authn_epoch !== before.authn_epoch ||
                after.auth_time !== before.auth_time ||
                JSON.stringify(after.scope) !== JSON.stringify(before.scope) ||
                JSON.stringify(after.amr) !== JSON.stringify(before.amr) ||
                identity.account_id !== before.account_id ||
                afterClient.display_name !== currentClient.display_name ||
                afterClient.first_party !== currentClient.first_party ||
                !sameScopeSet(afterClient.scopes, currentClient.scopes)
              )
                throw new Denied(409);
              const projected = projectConsentPage({
                client: currentClient,
                identity,
                requested,
                consent,
              });
              if (!projected) throw new Denied(503);
              return projected;
            });
          });
          const response = json(page);
          response.headers.set('cache-control', 'private, no-store');
          return response;
        }
        if (url.pathname === '/sessions' && request.method === 'GET') {
          const human = await humanProof(request.headers);
          const currentId = proofSources.get(human)!.id;
          const sessions = await database.query(
            `SELECT s.id,s."clientId" AS client_id,CASE WHEN c.display_name_writer=1 THEN c.display_name END AS client_display_name,
                    s."createdAt" AS created_at,s."expiresAt" AS expires_at,
                    s."userAgent" AS user_agent,s.id=$2 AS current,s.device_name,s.agent_lifetime,
                    CASE WHEN s.device_name IS NOT NULL THEN s."grantedScope" END AS device_scopes
             FROM session s LEFT JOIN auth_client c ON c.client_id=s."clientId"
             WHERE s."userId"=$1 AND s."expiresAt">CURRENT_TIMESTAMP
             ORDER BY s."createdAt" DESC,s.id DESC LIMIT 64`,
            [human.account_id, currentId],
          );
          return json({
            sessions: sessions.rows.map((row) => {
              const { id, client_id, client_display_name, created_at, expires_at, user_agent, current } = row;
              const device = projectNamedDevice(row);
              return {
                id,
                client_id,
                client_display_name,
                created_at,
                expires_at,
                user_agent,
                current,
                ...(device && { device }),
              };
            }),
          });
        }
        if (
          (!isEmailChangePath(url.pathname) &&
            !isAuthenticatorSettingsPath(url.pathname) &&
            ![
              '/signin',
              '/signin/key',
              '/signin/authenticator',
              '/signin/social/start',
              '/signin/social/finish',
              '/signin/social/unlink',
              '/signin/installation',
              '/signin/passkey/options',
              '/signin/passkey',
              '/passkeys/register/options',
              '/passkeys/register',
              '/passkeys/remove',
              '/passkeys/rename',
              '/recovery/start',
              '/recovery/complete',
              '/token',
              '/consent',
              '/signout',
              '/sessions/revoke',
              '/sessions/revoke-others',
              '/sessions/revoke-all',
              '/signin/accounts',
            ].includes(url.pathname)) ||
          request.method !== 'POST'
        )
          throw new Denied(404);
        // All mutations require the configured origin, including first-login CSRF protection.
        if (request.headers.get('origin') !== options.issuer || request.headers.get('sec-fetch-site') === 'cross-site')
          throw new Denied(403);
        // Validate before the attempt limit so a malformed address is not charged.
        if (url.pathname === '/recovery/start' && !attemptDispatch.getStore())
          recoveryStartRequest(await bodyOf(new Request(request)));
        const attemptPath = {
          '/signin': '/sign-in/email',
          '/signin/key': '/sign-in/email',
          '/signin/authenticator': '/two-factor/proof',
          '/signin/social/start': '/sign-in/email',
          '/signin/social/finish': '/sign-in/email',
          '/signin/social/unlink': '/verify-password',
          '/authenticator/setup': '/two-factor/setup',
          '/authenticator/confirm': '/two-factor/proof',
          '/authenticator/rotate': '/two-factor/proof',
          '/authenticator/disable': '/two-factor/proof',
          '/signin/passkey/options': '/sign-in/email',
          '/signin/passkey': '/sign-in/email',
          '/passkeys/register/options': '/sign-in/email',
          '/passkeys/register': '/sign-in/email',
          '/passkeys/remove': '/sign-in/email',
          '/passkeys/rename': '/sign-in/email',
          '/recovery/start': '/request-password-reset',
          '/recovery/complete': '/reset-password',
        }[url.pathname];
        if (attemptPath && !attemptDispatch.getStore()) {
          const recoveryCommand = url.pathname === '/recovery/start' || url.pathname === '/recovery/complete';
          const response = await attemptDispatch.run(
            () => service.handler(request),
            () => getAuth().handler(nativeAttemptRequest(request, options.issuer, attemptPath)),
          );
          if (response.status === 429) {
            const denied = recoveryCommand
              ? recoveryJson(recoveryNativeError, 429)
              : json({ error: 'authentication_denied' }, 429);
            // The factor budget sets Retry-After directly. The plugin uses X-Retry-After.
            // Publish the wait without forwarding the endpoint body or releasing session cookies.
            const retryAfter = response.headers.get('retry-after') ?? response.headers.get('x-retry-after');
            denied.headers.set('retry-after', retryAfter && /^\d+$/.test(retryAfter) ? retryAfter : '1');
            return denied;
          }
          if (response.status >= 500)
            return recoveryCommand
              ? recoveryJson(recoveryNativeError, 503)
              : json({ error: 'authentication_denied' }, 503);
          return response;
        }
        if (url.pathname === '/signin/installation') {
          const body = await bodyOf(request, 65536);
          if (!(await chargeTransportAttempt(database, options.secret, options.issuer, 'installation', 60, 120, 6000)))
            throw new Denied(429);
          return await installationRequest(request.headers, body, deadline);
        }
        const body = await bodyOf(request);
        if (url.pathname.startsWith('/signin/social/'))
          return await socialCommand(request, url.pathname, body, deadline);
        if (isEmailChangePath(url.pathname)) return await handleEmailChange(url.pathname, request.headers, body);
        if (isAuthenticatorSettingsPath(url.pathname))
          return await handleAuthenticatorSettings(url.pathname, request.headers, body, deadline);
        if (url.pathname === '/signin/authenticator')
          return await completeAuthenticatorSignIn(request.headers, body, deadline);
        if (url.pathname === '/signin/accounts') return await chooseAccount(request.headers, body);
        if (url.pathname === '/sessions/revoke-all') {
          if (request.headers.has('authorization')) throw new Denied(403);
          fields(body, ['current_session_id']);
          return await revokeAllSessions(request.headers, text(body.current_session_id));
        }
        if (url.pathname === '/sessions/revoke-others') {
          if (request.headers.has('authorization')) throw new Denied(403);
          fields(body, ['current_session_id']);
          const revoked = await revokeOtherSessions(request.headers, text(body.current_session_id));
          return json({ revoked_count: revoked });
        }
        if (url.pathname === '/sessions/revoke') {
          if (request.headers.has('authorization')) throw new Denied(403);
          fields(body, ['session_id']);
          const sessionId = text(body.session_id);
          return await authority.withCheckout(async () => {
            const human = await humanProof(request.headers);
            // Preserve unknown/foreign concealment before attempting the mutation.
            const target = (
              await database.query<{ userId: string }>('SELECT "userId" FROM session WHERE id=$1', [sessionId])
            ).rows[0];
            if (target?.userId !== human.account_id) throw new Denied(404);
            const cookies: string[] = [];
            if (sessionId === proofSources.get(human)!.id) {
              const { authCookies } = await getContext();
              for (const cookie of [authCookies.sessionToken, authCookies.sessionData, authCookies.dontRememberToken])
                cookies.push(serializeCookie(cookie.name, '', { ...cookie.attributes, maxAge: 0 }));
            }
            // Both mutation and ownership proof address only the exact key. An
            // ordinary owner predicate here lets the planner scan owner history.
            // Recheck ownership in this statement's snapshot, including key reuse
            // since the read above. Native (id,userId) immutability also preserves
            // that guard if DELETE must recheck a concurrently updated tuple.
            await database.query('DELETE FROM session WHERE id=$1 AND (SELECT "userId" FROM session WHERE id=$1)=$2', [
              sessionId,
              human.account_id,
            ]);
            return json({}, 200, cookies);
          });
        }
        if (url.pathname === '/recovery/start') {
          const input = recoveryStartRequest(body);
          // Lookup, Access and delivery stay off this response. Failures are logged without the address.
          void deliverRecovery(input).catch(() => {
            emitAuthDiagnostic('recovery_start_failed');
          });
          return recoveryJson(recoveryAcknowledgement);
        }
        if (url.pathname === '/recovery/complete') {
          fields(body, ['account_id', 'token', 'new_password']);
          if (!trustedAccess.completeRecovery) throw new Denied(503);
          const accountId = text(body.account_id);
          const token = text(body.token);
          const newPassword = text(body.new_password);
          if (
            newPassword.length < (await getContext()).password.config.minPasswordLength ||
            newPassword.length > (await getContext()).password.config.maxPasswordLength
          )
            throw new Denied(400);
          const account = await recoveryAccount(accountId);
          await requireStandardRecovery(database, accountId);
          const sourceHash = proofHash(token);
          const operationKey = digestOf(['auth-recovery-v1', accountId, sourceHash]);
          const effectCommitment = createHmac('sha256', options.secret)
            .update(JSON.stringify(['auth-recovery-password-v1', accountId, sourceHash, newPassword]))
            .digest('hex');
          // Detect committed success before comparing the old credential. No
          // verification read, hashing, Access barrier or password effect repeats.
          const completed = (
            await database.query(
              `SELECT reference,evidence,applied_at FROM auth_barrier_proof
               WHERE account_id=$1 AND purpose='recovery' AND operation_key=$2`,
              [accountId, operationKey],
            )
          ).rows[0];
          if (completed?.applied_at) {
            const success = await recoveryEstablishment.resolve(completed.reference);
            if (!success || completed.evidence[8] !== effectCommitment || success.authnEpoch !== account.authnEpoch)
              throw new Denied();
            await trustedAccess.completeRecovery(completed.reference);
            await recordRecoveryCompletion(database, completed.reference);
            return recoveryJson(recoveryAcknowledgement);
          }
          // Native adapter reads use the same pool. Finish them before leasing a
          // transaction connection, including with a real max=1 pool.
          const credential = await (await getContext()).internalAdapter.findCredentialAccount(accountId);
          if (!credential) throw new Denied();
          const nativeProof = await (
            await getContext()
          ).internalAdapter.findVerificationValue(`reset-password:${token}`);
          const fingerprint = digestOf([credential.password, credential.updatedAt.toISOString()]);
          const connection = await database.connect();
          let proof;
          try {
            await connection.query('BEGIN');
            const owner = await lockEmailChangeOwner(connection, accountId);
            if (!owner) throw new Denied();
            await requireStandardRecovery(connection, accountId);
            const source = (
              await connection.query<{
                authn_epoch: number;
                expires_at: Date;
                consumed_operation: string | null;
                consumed_verification_id: string | null;
              }>(
                `SELECT authn_epoch,expires_at,consumed_operation,consumed_verification_id FROM auth_recovery
                WHERE proof_hash=$1 AND account_id=$2 AND expires_at>statement_timestamp() FOR UPDATE`,
                [sourceHash, accountId],
              )
            ).rows[0];
            if (!source) throw new Denied();
            let verificationId = source.consumed_verification_id;
            let sourceExpiry = source.expires_at;
            if (!source.consumed_operation) {
              if (owner.emailChangeApplying || source.authn_epoch !== account.authnEpoch) throw new Denied();
              // Delete the exact installed native verification and consume its
              // Auth source in the same transaction as the immutable proof.
              if (!nativeProof || nativeProof.value !== accountId || nativeProof.expiresAt.getTime() <= Date.now())
                throw new Denied();
              verificationId = nativeProof.id;
              sourceExpiry = new Date(Math.min(sourceExpiry.getTime(), nativeProof.expiresAt.getTime()));
              if (
                !(
                  await connection.query(
                    'DELETE FROM verification WHERE id=$1 AND value=$2 AND "expiresAt">statement_timestamp() RETURNING id',
                    [verificationId, accountId],
                  )
                ).rowCount
              )
                throw new Denied();
              await connection.query(
                `UPDATE auth_recovery SET consumed_operation=$2,consumed_verification_id=$3,
                 consumed_at=statement_timestamp(),expires_at=$4 WHERE proof_hash=$1 AND consumed_operation IS NULL`,
                [sourceHash, operationKey, verificationId, sourceExpiry],
              );
            } else if (source.consumed_operation !== operationKey) throw new Denied();
            const evidence = [
              'recovery-v1',
              accountId,
              source.authn_epoch,
              sourceHash,
              verificationId,
              credential.id,
              fingerprint,
              'set-password',
              effectCommitment,
            ];
            proof = await publishBarrier(
              connection,
              'recovery',
              accountId,
              source.authn_epoch,
              operationKey,
              evidence,
              sourceExpiry,
              !!source.consumed_operation,
            );
            await connection.query('COMMIT');
          } catch (error) {
            await connection.query('ROLLBACK');
            throw error;
          } finally {
            connection.release();
          }
          // No lease or session advisory lock crosses a callback that can read
          // Auth again. Immutable operation/effect binding and the final native
          // credential/proof CAS serialize concurrent callers across both phases.
          if (!(await barrierProofs.verify(proof.reference, proof))) throw new Denied();
          const receipt = await trustedAccess.authorizeRecovery!({
            accountId,
            proofEpoch: proof.previousEpoch,
            proofReference: proof.reference,
            operationKey,
          });
          invalidation(receipt, accountId, proof.previousEpoch);
          await confirmReceipt(receipt, 'recovery', operationKey);
          if (
            receipt.minimumAuthnEpoch > 2147483647 ||
            (await recoveryAccount(accountId)).authnEpoch !== receipt.minimumAuthnEpoch
          )
            throw new Denied();
          const passwordHash = await (await getContext()).password.hash(newPassword);
          const mutation = await database.connect();
          try {
            await mutation.query('BEGIN');
            // An earlier exact recovery receipt may settle under the same owner lock as email apply.
            if (!(await lockEmailChangeOwner(mutation, accountId))) throw new Denied();
            await requireStandardRecovery(mutation, accountId);
            const current = (
              await mutation.query(
                'SELECT password,"updatedAt","userId","accountId","providerId" FROM account WHERE id=$1 FOR UPDATE',
                [credential.id],
              )
            ).rows[0];
            if (
              !current ||
              current.userId !== accountId ||
              current.accountId !== accountId ||
              current.providerId !== 'credential' ||
              digestOf([current.password, current.updatedAt.toISOString()]) !== fingerprint
            )
              throw new Denied();
            await mutation.query('SELECT auth_revoke_sessions($1)', [accountId]);
            await mutation.query(`DELETE FROM account WHERE "userId"=$1 AND "providerId"<>'credential'`, [accountId]);
            const updated = (
              await mutation.query(
                'UPDATE account SET password=$2,"updatedAt"=statement_timestamp() WHERE id=$1 RETURNING password,"updatedAt"',
                [credential.id, passwordHash],
              )
            ).rows[0];
            await applyBarrier(mutation, proof.reference, receipt, 'recovery');
            await mutation.query(
              `INSERT INTO auth_recovery_establishment
               (reference,receipt_id,account_id,credential_id,credential_fingerprint,effect_commitment,establishment_id,authn_epoch)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
              [
                proof.reference,
                receipt.receiptId,
                accountId,
                credential.id,
                digestOf([updated.password, updated.updatedAt.toISOString()]),
                effectCommitment,
                randomUUID(),
                receipt.minimumAuthnEpoch,
              ],
            );
            await mutation.query('COMMIT');
          } catch (error) {
            await mutation.query('ROLLBACK');
            throw error;
          } finally {
            mutation.release();
          }
          await trustedAccess.completeRecovery(proof.reference);
          await recordRecoveryCompletion(database, proof.reference);
          return recoveryJson(recoveryAcknowledgement);
        }
        if (url.pathname === '/signin/passkey/options' || url.pathname === '/passkeys/register/options') {
          fields(body, []);
          const registering = url.pathname === '/passkeys/register/options';
          if (registering) {
            const human = await humanProof(request.headers);
            freshCredentialProof(human, human.account_id);
          }
          const response = registering
            ? await getAuth().api.generatePasskeyRegistrationOptions({ headers: request.headers, asResponse: true })
            : await getAuth().api.generatePasskeyAuthenticationOptions({
                headers: new Headers({ origin: options.issuer }),
                asResponse: true,
              });
          if (response.status >= 500) throw new APIError('SERVICE_UNAVAILABLE');
          if (!response.ok) throw new Denied();
          const result = registering
            ? await receiveRegistrationOptions(response)
            : await receiveAuthenticationOptions(response);
          return json(result, 200, response.headers.getSetCookie());
        }
        if (url.pathname === '/signin/passkey') {
          fields(body, ['response', 'client_id', 'scope']);
          if (!body.response || typeof body.response !== 'object' || Array.isArray(body.response))
            throw new Denied(400);
          const previous = await presentedSession(request.headers);
          const selected: Binding = { clientId: text(body.client_id), scopes: scopes(body.scope), method: 'pop' };
          await clientFor(selected.clientId);
          const response = await nativeAuthenticatorTransaction(selected.clientId, async (connection) => {
            const assertion = body.response as PasskeyAssertion;
            if (typeof assertion.id !== 'string' || !assertion.id) throw new Denied(400);
            const identified = (
              await connection.query<{ userId: string }>('SELECT "userId" FROM passkey WHERE "credentialID"=$1', [
                assertion.id,
              ])
            ).rows[0];
            if (identified) {
              const owner = await lockEmailChangeOwner(connection, identified.userId);
              if (!owner || owner.emailChangeApplying) throw new Denied();
            }
            return interactiveSignIn(
              {
                ...selected,
                ...(identified ? { subjectId: identified.userId } : {}),
                primaryAttempt: { connection, previousId: previous?.session.id ?? null, deadline },
              },
              () =>
                getAuth().api.verifyPasskeyAuthentication({
                  headers: request.headers,
                  body: { response: assertion },
                  asResponse: true,
                }),
              (signed) => {
                // Preserve the native WebAuthn challenge consumption on refusal.
                if (signed.status >= 500) throw new APIError('SERVICE_UNAVAILABLE');
                if (!signed.ok) return Promise.resolve(json({ error: 'authentication_denied' }, 401));
                return established(signed);
              },
            );
          });
          return await replacePreviousSession(previous, response);
        }
        if (url.pathname === '/passkeys/rename') {
          fields(body, ['id', 'name', 'reviewed_account_id']);
          const id = text(body.id);
          const name = text(body.name).trim();
          if (!name || name.length > securityResponseLimits.passkeyName) throw new Denied(400);
          const human = await humanProof(request.headers);
          if (human.account_id !== text(body.reviewed_account_id)) throw new Denied(409);
          freshCredentialProof(human, human.account_id);
          // A label is not a new credential: retain its key material and epoch.
          // The row CAS still invalidates any older prepared credential change.
          const updated = await database.query(
            'UPDATE passkey SET name=$3 WHERE id=$1 AND "userId"=$2 RETURNING id,name',
            [id, human.account_id, name],
          );
          if (!updated.rowCount) throw new Denied(404);
          return json({ id, name });
        }
        if (url.pathname === '/passkeys/register' || url.pathname === '/passkeys/remove') {
          const registering = url.pathname === '/passkeys/register';
          fields(body, registering ? ['response', 'name'] : ['id']);
          const human = await humanProof(request.headers);
          freshCredentialProof(human, human.account_id);
          let stage;
          if (registering) {
            const input = registrationInput(body.response, body.name);
            const existing = (
              await database.query(
                'SELECT effect_reference FROM auth_effect_receipt WHERE account_id=$1 AND operation_key=$2',
                [human.account_id, input.key],
              )
            ).rows[0];
            if (existing) {
              stage = await credentials.read(existing.effect_reference);
              if (
                stage.credential.kind !== 'passkey' ||
                stage.credential.remove ||
                stage.credential.registrationDigest !== input.digest ||
                stage.binding.actingHumanId !== human.account_id ||
                stage.binding.clientId !== human.client_id ||
                JSON.stringify(stage.binding.scopes) !== JSON.stringify(human.scope)
              )
                throw new Denied(409);
            } else {
              const ceremony: Parameters<typeof passkeyCeremonies.run>[0] = {};
              await passkeyCeremonies.run(ceremony, () =>
                getAuth().api.verifyPasskeyRegistration({
                  headers: request.headers,
                  body: { response: body.response, ...(input.name === null ? {} : { name: input.name }) },
                  asResponse: true,
                }),
              );
              if (!ceremony.credential) throw new Denied();
              const binding = await credentials.stage({
                key: input.key,
                subjectAccountId: human.account_id,
                credential: ceremony.credential,
                human,
                sourceSessionId: proofSources.get(human)?.id,
              });
              stage = await credentials.read(binding.effectReference);
            }
          } else {
            const staged = await service.internal.stagePasskeyEffect({
              key: `passkey-remove:${randomUUID()}`,
              subjectAccountId: human.account_id,
              headers: request.headers,
              credential: { kind: 'passkey', id: text(body.id), remove: true },
            });
            stage = await credentials.read(staged.effectRef);
          }
          const input = {
            key: stage.binding.operationKey,
            effectRef: stage.binding.effectReference,
            subjectAccountId: human.account_id,
            headers: request.headers,
            deadline,
          };
          const reference = stage.row.committed_at
            ? stage.row.opening_reference
            : (await service.internal.approveCredentialEffect(input)).reference;
          if (!reference) throw new Denied();
          await service.internal.applyCredentialEffect({ ...input, authorization: reference });
          if (registering && stage.credential.kind === 'passkey' && !stage.credential.remove)
            return json(
              { id: stage.credential.id, name: stage.credential.name, created_at: stage.credential.createdAt },
              201,
            );
          return json({ success: true });
        }
        if (url.pathname === '/signin/key') {
          fields(body, ['account_id', 'assertion', 'client_id', 'scope']);
          const account = await credentialActor(text(body.account_id));
          const selected: Binding = {
            clientId: text(body.client_id),
            scopes: scopes(body.scope),
            method: 'private_key_jwt',
            subjectId: account.accountId,
            epoch: account.authnEpoch,
          };
          await allowed(account.accountId, selected);
          // Assertions can approach the HTTP body bound without the generic short-text bound.
          if (typeof body.assertion !== 'string' || !body.assertion || body.assertion.length > 15000)
            throw new Denied(400);
          try {
            const kid = await verifyKeyAssertion(
              database,
              account.accountId,
              body.assertion,
              `${options.issuer}/token`,
            );
            if (isPublisherKeyId(kid) !== (selected.clientId === PUBLISHER_CLIENT_ID)) throw new Denied();
            if (selected.clientId === PUBLISHER_CLIENT_ID) {
              const version = publisherKeyVersion(kid);
              if (!account.automated || !version || version !== account.operatorVersion) throw new Denied();
              selected.publisherVersion = version;
            }
          } catch (error) {
            if (error instanceof InvalidKeyAssertion) throw new Denied();
            throw error;
          }
          return await establish(selected, request.headers);
        }
        if (url.pathname === '/signin') {
          fields(body, ['email', 'account_id', 'password', 'client_id', 'scope']);
          if (body.client_id === PLATFORM_ADMIN_PROFILE.client_id) throw new Denied();
          const previous = await presentedSession(request.headers);
          let response: Response;
          if (body.account_id !== undefined) {
            if (body.email !== undefined) throw new Denied(400);
            const accountId = text(body.account_id);
            const password = text(body.password);
            const chosen = { clientId: text(body.client_id), scopes: scopes(body.scope) };
            if (password.length > (await getContext()).password.config.maxPasswordLength) throw new Denied(400);
            response = await nativeAuthenticatorTransaction(chosen.clientId, async (connection) => {
              const owner = await lockEmailChangeOwner(connection, accountId);
              if (!owner || owner.emailChangeApplying) throw new Denied();
              const account = await credentialActor(accountId);
              const credential = await (await getContext()).internalAdapter.findCredentialAccount(accountId);
              if (
                !credential?.password ||
                !(await (await getContext()).password.verify({ hash: credential.password, password }))
              )
                throw new Denied();
              return interactiveSignIn(
                {
                  ...chosen,
                  method: 'pwd',
                  subjectId: account.accountId,
                  epoch: account.authnEpoch,
                  primaryAttempt: { connection, previousId: previous?.session.id ?? null, deadline },
                },
                () => nativeEstablish(request.headers),
              );
            });
          } else {
            response = await signInEmail(
              text(body.email),
              text(body.password),
              { clientId: text(body.client_id), scopes: scopes(body.scope) },
              request.headers,
              previous?.session.id ?? null,
              deadline,
            );
          }
          return await replacePreviousSession(previous, response);
        }
        if (url.pathname === '/token') {
          fields(body, ['requested_by']);
          const native = await getAuth().api.getSession({
            headers: request.headers,
            query: { disableCookieCache: true, disableRefresh: true },
          });
          if (
            !native ||
            native.session.clientId === AUTH_READING_PREVIEW_CLIENT_ID ||
            native.session.clientId === PLATFORM_ADMIN_PROFILE.client_id
          )
            throw new Denied();
          return await withIssuance(native.session.clientId, async () => {
            const proof = await sessionProof(request.headers);
            const client = await clientFor(proof.client_id);
            await materialize(proof.account_id, proof.client_id, client.scopes, client.first_party);
            let requestedBy: string | undefined;
            if (Object.hasOwn(body, 'requested_by')) {
              if (proof.client_id === PUBLISHER_CLIENT_ID) throw new Denied();
              const reference = body.requested_by;
              const match = typeof reference === 'string' ? assignmentReference.exec(reference) : null;
              if (!match || match[0] !== reference || !trustedAccess.readAssignment) throw new Denied();
              // The cookie supplies actor/client/scopes. The body supplies only an
              // untrusted reference, resolved by the separately anchored Access reader.
              const assignment = await trustedAccess.readAssignment(reference as string, proof.account_id);
              if (
                assignment.kind !== 'resolved' ||
                assignment.principalId !== match[1] ||
                assignment.requestId !== match[2] ||
                assignment.assignedActorId !== proof.account_id
              )
                throw new Denied();
              await activeActor(assignment.principalId);
              requestedBy = `urn:rezics:request:${assignment.principalId}:${assignment.requestId}`;
            }
            const accessToken = await signSessionAccessToken(signer, options, proof, Infinity, requestedBy);
            return json({ access_token: accessToken, token_type: 'Bearer', expires_in: 300 });
          });
        }
        if (url.pathname === '/consent') {
          fields(body, ['client_id', 'scope', 'reviewed_account_id', 'reviewed_scopes', 'reviewed_requested']);
          const clientId = text(body.client_id);
          const granted = scopes(body.scope);
          const reviewedAccountId = body.reviewed_account_id === undefined ? undefined : text(body.reviewed_account_id);
          const reviewedScopes = body.reviewed_scopes === undefined ? undefined : scopes(body.reviewed_scopes);
          const reviewedRequested =
            body.reviewed_requested === undefined
              ? undefined
              : normalizeConsentRequestedScopes(body.reviewed_requested);
          if (
            (body.reviewed_requested !== undefined && !reviewedRequested) ||
            (reviewedAccountId !== undefined && (reviewedScopes === undefined || reviewedRequested === undefined)) ||
            (reviewedAccountId === undefined && reviewedRequested !== undefined) ||
            (reviewedScopes !== undefined &&
              (granted.length > CONSENT_PAGE_MAX_SCOPES || reviewedScopes.length > CONSENT_PAGE_MAX_SCOPES))
          )
            throw new Denied(400);
          if (isDeveloperClientId(clientId)) {
            // Identity-only clients have no API sessions or refresh grants. The
            // consent revision invalidates every outstanding code and userinfo token.
            if (
              granted.length ||
              reviewedAccountId !== undefined ||
              (reviewedScopes && !sameScopeSet(reviewedScopes, ['openid']))
            )
              throw new Denied(400);
            await connect.disconnect(await interactiveViewer(request.headers), clientId);
            return json({ client_id: clientId, scope: [] });
          }
          const outcome = await withIssuance(clientId, async () => {
            const native = await presentedSession(request.headers);
            if (!native) throw new Denied();
            const session = native.session;
            const account = await activeActor(session.userId, true);
            // An automated account is reduced only from a session its operator's manager opened for it.
            const operated = account.automated;
            const openingReceiptId = operated ? await operatorOpening(session) : undefined;
            const client = await clientFor(clientId);
            if (client.first_party || granted.some((scope) => !client.scopes.includes(scope))) throw new Denied(400);
            if (reviewedAccountId !== undefined && reviewedAccountId !== account.accountId) throw new Denied(409);
            return withConsent(account.accountId, clientId, async (connection) => {
              const previous = (
                await connection.query<{
                  scopes: string[];
                  revision: string;
                  pending_reference: string | null;
                }>(
                  'SELECT scopes,revision::text,pending_reference FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
                  [account.accountId, clientId],
                )
              ).rows[0];
              if (reviewedScopes !== undefined && !sameScopeSet(previous?.scopes ?? [], reviewedScopes))
                throw new Denied(409);
              if (reviewedAccountId !== undefined) {
                const union = [
                  ...new Set([
                    ...reviewedScopes!,
                    ...reviewedRequested!.filter((scope) => client.scopes.includes(scope)),
                  ]),
                ];
                // A registration change can make an old request's union exceed
                // the fixed browser acknowledgement contract. Refuse it under
                // the existing locks before any grant or barrier effect.
                if (union.length > CONSENT_PAGE_MAX_SCOPES) throw new Denied(409);
                const expected = scopes(union);
                if (!sameScopeSet(granted, expected)) throw new Denied(409);
              }
              if (operated && (!previous || granted.some((scope) => !previous.scopes.includes(scope))))
                throw new Denied();
              if (!previous?.scopes.some((scope) => !granted.includes(scope))) {
                if (operated) throw new Denied();
                // Only a current native human session can supersede a pending
                // request. A first-party materialization never clears it.
                await humanProof(request.headers);
                return {
                  kind: 'grant' as const,
                  accountId: account.accountId,
                  revision: previous?.revision ?? '0',
                  previousScopes: previous?.scopes ?? [],
                  pendingReference: previous?.pending_reference ?? null,
                  sessionId: session.id,
                };
              }
              if (!trustedAccess.invalidateAccount) throw new Denied();
              const evidence = [
                'consent-v1',
                account.accountId,
                session.authnEpoch,
                session.id,
                session.clientId,
                session.grantedScope,
                session.authTime,
                session.authMethods,
                clientId,
                client.scopes,
                previous.revision,
                previous.scopes,
                granted,
                ...(openingReceiptId === undefined ? [] : [openingReceiptId]),
              ];
              const operationKey = digestOf(['auth-consent-v1', evidence]);
              const resuming = session.authnEpoch < account.authnEpoch || previous.pending_reference !== null;
              if (!resuming && !operated) {
                const human = await humanProof(request.headers);
                if (human.account_id !== account.accountId || human.authn_epoch !== account.authnEpoch)
                  throw new Denied();
              }
              const proof = {
                ...(await publishBarrier(
                  connection,
                  'consent-reduction',
                  account.accountId,
                  session.authnEpoch,
                  operationKey,
                  evidence,
                  session.expiresAt,
                  resuming,
                )),
                ...(openingReceiptId === undefined ? {} : { openingReceiptId }),
              };
              if (resuming && previous.pending_reference !== proof.reference) throw new Denied();
              // The native Kind frontier is closed and receiving fences commit
              // before the pending ceiling becomes visible.
              return {
                kind: 'reduction' as const,
                proof,
                revision: previous.revision,
                previousScopes: previous.scopes,
                clientScopes: client.scopes,
              };
            });
          });
          if (outcome?.kind === 'grant') {
            const transitionKey = `kind-consent:grant:${digestOf([
              outcome.accountId,
              clientId,
              outcome.sessionId,
              outcome.revision,
              outcome.previousScopes,
              outcome.pendingReference,
              granted,
            ])}`;
            let staleReview = false;
            const changed = await kindConsent.writer.change({
              transitionKey,
              kind: 'consent',
              accountId: outcome.accountId,
              clientId,
              target: { operation: 'consent-upsert', scopes: granted, pendingScopes: null, pendingReference: null },
              async apply(connection) {
                const current =
                  (
                    await connection.query<{
                      scopes: string[];
                      revision: string;
                      pending_reference: string | null;
                    }>(
                      'SELECT scopes,revision::text,pending_reference FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
                      [outcome.accountId, clientId],
                    )
                  ).rows[0] ?? null;
                if (
                  (current?.revision ?? '0') !== outcome.revision ||
                  JSON.stringify(current?.scopes ?? []) !== JSON.stringify(outcome.previousScopes) ||
                  (current?.pending_reference ?? null) !== outcome.pendingReference
                ) {
                  staleReview = true;
                  return;
                }
                await connection.query(
                  `INSERT INTO auth_consent (account_id,client_id,scopes) VALUES ($1,$2,$3)
                   ON CONFLICT (account_id,client_id) DO UPDATE
                   SET scopes=EXCLUDED.scopes,pending_scopes=NULL,pending_reference=NULL`,
                  [outcome.accountId, clientId, granted],
                );
              },
            });
            if (changed.status !== 'applied') throw new Denied(503);
            if (staleReview) throw new Denied(409);
          }
          if (outcome?.kind === 'reduction') {
            // Both issuance context and every Auth connection/client lock have
            // ended. Access's verifier may borrow the very same max=1 pool.
            const { proof } = outcome;
            let staleReview = false;
            const changed = await kindConsent.writer.change({
              transitionKey: `kind-consent:reduction:${proof.operationKey}`,
              kind: 'consent',
              accountId: proof.accountId,
              clientId,
              target: { operation: 'consent-pending', pendingScopes: granted, pendingReference: proof.reference },
              async apply(connection) {
                const current = (
                  await connection.query<{
                    scopes: string[];
                    revision: string;
                    pending_reference: string | null;
                  }>(
                    'SELECT scopes,revision::text,pending_reference FROM auth_consent WHERE account_id=$1 AND client_id=$2 FOR UPDATE',
                    [proof.accountId, clientId],
                  )
                ).rows[0];
                if (
                  !current ||
                  current.revision !== outcome.revision ||
                  JSON.stringify(current.scopes) !== JSON.stringify(outcome.previousScopes) ||
                  (current.pending_reference !== null && current.pending_reference !== proof.reference)
                ) {
                  staleReview = true;
                  return;
                }
                await connection.query(
                  'UPDATE auth_consent SET pending_scopes=$3,pending_reference=$4 WHERE account_id=$1 AND client_id=$2',
                  [proof.accountId, clientId, granted, proof.reference],
                );
              },
            });
            if (changed.status !== 'applied') throw new Denied(503);
            if (staleReview) throw new Denied(409);
            if (!(await authority.withCheckout(() => barrierProofs.verify(proof.reference, proof)))) throw new Denied();
            const receipt = await trustedAccess.invalidateAccount!({
              accountId: proof.accountId,
              previousEpoch: proof.previousEpoch,
              reason: 'consent-reduction',
              proofReference: proof.reference,
              operationKey: proof.operationKey,
              ...(proof.openingReceiptId === undefined ? {} : { openingReceiptId: proof.openingReceiptId }),
            });
            invalidation(receipt, proof.accountId, proof.previousEpoch);
            await confirmReceipt(receipt, 'consent-reduction', proof.operationKey);
            const client = await clientFor(clientId);
            if (
              client.first_party ||
              JSON.stringify(client.scopes) !== JSON.stringify(outcome.clientScopes) ||
              granted.some((scope) => !client.scopes.includes(scope)) ||
              (await activeActor(proof.accountId, true)).authnEpoch !== receipt.minimumAuthnEpoch ||
              !(await barrierProofs.verify(proof.reference, proof))
            )
              throw new Denied();
            const completed = await kindConsent.writer.change({
              transitionKey: `kind-consent:reduction-complete:${proof.operationKey}`,
              kind: 'consent',
              accountId: proof.accountId,
              clientId,
              target: {
                operation: 'consent-upsert',
                scopes: granted,
                pendingScopes: null,
                pendingReference: null,
              },
              async apply(connection) {
                if (
                  !(
                    await connection.query(
                      `UPDATE auth_consent SET scopes=$3,pending_scopes=NULL,pending_reference=NULL
                       WHERE account_id=$1 AND client_id=$2 AND revision=$4 AND pending_reference=$5
                       AND pending_scopes=$3 RETURNING account_id`,
                      [proof.accountId, clientId, granted, outcome.revision, proof.reference],
                    )
                  ).rowCount
                )
                  throw new Denied();
                await applyBarrier(connection, proof.reference, receipt, 'consent-reduction');
              },
            });
            if (completed.status !== 'applied') throw new Denied(503);
            await (await getContext()).internalAdapter.deleteUserSessions(proof.accountId);
            await trustedAccess.completeBarrier?.({
              accountId: proof.accountId,
              purpose: 'consent-reduction',
              operationKey: proof.operationKey,
              receiptId: receipt.receiptId,
              minimumAuthnEpoch: receipt.minimumAuthnEpoch,
            });
          }
          if (reviewedAccountId === undefined) return json({ client_id: clientId, scope: granted });
          const acknowledgement: ReviewedConsentDecisionResponse = {
            account_id: reviewedAccountId,
            client_id: clientId,
            requested: reviewedRequested!,
            scope: granted,
          };
          return json(acknowledgement);
        }
        fields(body, []);
        // Better Auth owns cookie clearing and deletion of its own persistent session.
        const response = await getAuth().handler(
          new Request(`${options.issuer}/api/auth/sign-out`, { method: 'POST', headers: request.headers, body: '{}' }),
        );
        return json({ success: response.ok }, response.status, response.headers.getSetCookie());
      } catch (error) {
        if (error instanceof AuthenticatorDenied) return authenticatorRefusal(error);
        if (error instanceof SuspendedSignIn) return json({ error: 'account_suspended', code: error.body?.code }, 403);
        if (error instanceof StepUpRequired)
          return json({ error: 'step_up_required', effect_status: 'not_applied' }, 401);
        if (error instanceof RecoveryProjectionError) throw error;
        const status =
          error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
            ? error.status
            : error instanceof APIError
              ? error.statusCode
              : 503;
        const credentialRoute = new URL(request.url).pathname.startsWith('/passkeys/');
        const recoveryCommand =
          new URL(request.url).pathname === '/recovery/start' || new URL(request.url).pathname === '/recovery/complete';
        if (recoveryCommand && isRecoveryResponseProjection(recoveryNativeError, status))
          return recoveryJson(recoveryNativeError, status);
        return respond(
          credentialRoute
            ? { error: 'credential_effect_denied', effect_status: 'not_applied' }
            : { error: 'authentication_denied', ...(status === 409 ? { code: 'stale_review' } : {}) },
          status,
        );
      }
    },
  };
  return service;
}
