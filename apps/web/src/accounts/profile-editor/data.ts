import { isCanonicalPublicHandle } from '../public-profile/handle';
import { serverSettingsTimer } from '../../settings/adapters/ambient';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import {
  admitProfileLinks,
  createEditableProfileSource,
  EditableProfileReadError,
  nativeProfileFailure,
  parseProfilePatchAck,
  settingsCommandKeyHeader,
  profileFieldErrors,
  profilePatchAdmitted,
  projectProfileRecord,
  withProfileDeadline,
  type EditableProfileFailure,
  type ObservedProfile,
  type ProfilePatch,
} from '../../settings/ports/profile-editor';

const id = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
export const selection = v.strictObject({ accountId: id, viewerId: id });
const text = v.nullable(v.pipe(v.string(), v.maxLength(4096)));
const patch = v.strictObject({
  displayName: v.exactOptional(text),
  biography: v.exactOptional(text),
  avatar: v.exactOptional(v.nullable(id)),
  links: v.exactOptional(v.pipe(v.array(v.strictObject({ label: v.string(), url: v.string() })), v.maxLength(5))),
  publicViews: v.exactOptional(
    v.strictObject({
      posts: v.exactOptional(v.boolean()),
      reviews: v.exactOptional(v.boolean()),
      collections: v.exactOptional(v.boolean()),
      realms: v.exactOptional(v.boolean()),
    }),
  ),
  speakersListed: v.exactOptional(v.boolean()),
});
const submission = v.strictObject({
  ...selection.entries,
  patch,
  idempotencyKey: v.pipe(v.string(), v.uuid()),
  confirmed: v.literal(true),
});
export type Selection = v.InferOutput<typeof selection>;
export type Submission = v.InferOutput<typeof submission>;
export type Failure = 'signed-out' | 'denied' | 'missing' | 'unavailable';
export type ProfilePage =
  | { state: 'ready'; viewerId: string; profile: ObservedProfile; publishedHandle?: string }
  | { state: Failure; failure?: EditableProfileFailure };

export function profilePageReadError(page: Extract<ProfilePage, { state: Failure }>) {
  const status = { 'signed-out': 401, denied: 403, missing: 404, unavailable: 503 }[page.state];
  return new EditableProfileReadError(status, page.failure);
}

export function parseSubmission(input: unknown): Submission {
  const parsed = v.parse(submission, input);
  if (!Object.keys(parsed.patch).length) throw new Error('Empty profile change');
  // Share the established field rules without accepting client snapshots as authority.
  if (
    parsed.patch.links &&
    Object.keys(
      profileFieldErrors({
        accountId: parsed.accountId,
        kind: 'actor',
        displayName: null,
        biography: null,
        avatar: null,
        links: parsed.patch.links,
        publicViews: { posts: false, reviews: false, collections: false, realms: false },
      }),
    ).length
  )
    throw new Error('Invalid profile links');
  return parsed;
}
export function profileFailure(status: number): Failure {
  if (status === 401) return 'signed-out';
  if (status === 403) return 'denied';
  if (status === 404) return 'missing';
  return 'unavailable';
}
export async function readTarget(
  client: KernelClient,
  authorization: string,
  target: Selection,
  signal?: AbortSignal,
): Promise<ProfilePage> {
  try {
    const source = createEditableProfileSource(client, target.viewerId);
    const { profile, editing } = await source.read(authorization, target.accountId, signal);
    return {
      state: 'ready',
      viewerId: target.viewerId,
      profile: projectProfileRecord(profile, editing),
      ...(isCanonicalPublicHandle(profile.handle) ? { publishedHandle: profile.handle } : {}),
    };
  } catch (error) {
    return error instanceof EditableProfileReadError
      ? { state: profileFailure(error.status), ...(error.failure ? { failure: error.failure } : {}) }
      : { state: 'unavailable' };
  }
}

/** Native current authorization is read again before every write, including an exact retry. */
export async function writeTarget(
  client: KernelClient,
  authorization: string,
  input: Submission,
  signal?: AbortSignal,
) {
  const current = await readTarget(client, authorization, input, signal);
  if (current.state !== 'ready') {
    const error = profilePageReadError(current);
    return {
      ok: false as const,
      status: error.status,
      message: '',
      ...(error.failure ? { failure: error.failure } : {}),
    };
  }
  if (!profilePatchAdmitted(input.patch, current.profile.editing))
    return { ok: false as const, status: 403, message: '' };
  if (current.profile.kind !== 'organization' && input.patch.speakersListed !== undefined)
    return { ok: false as const, status: 400, message: '' };
  if (!(await admitProfileLinks(input.patch.links, current.profile.links, signal)))
    return { ok: false as const, status: 422, message: '' };
  // PATCH evaluates current actor/principal/assignment/floor, grants, operator and consent natively at command T.
  const headers = {
    authorization,
    'idempotency-key': settingsCommandKeyHeader(input.idempotencyKey),
    'cache-control': 'no-store',
  };
  const result = await withProfileDeadline(
    (bounded) =>
      client.accounts({ accountId: input.accountId }).patch(input.patch as ProfilePatch, {
        headers,
        fetch: { cache: 'no-store', signal: bounded },
      }),
    signal,
    serverSettingsTimer(),
  );
  if (result.error || !result.data)
    return {
      ok: false as const,
      status: [400, 401, 403, 404, 409, 412, 422, 429].includes(result.status) ? result.status : 503,
      message: '',
      failure: nativeProfileFailure(result.status, result.error?.value, result.headers),
    };
  if (!parseProfilePatchAck(result.data, input.accountId)) return { ok: false as const, status: 503, message: '' };
  // This is only an acknowledgement; ProfileEditor must perform a fresh private CURRENT GET.
  return { ok: true as const, profile: current.profile };
}
