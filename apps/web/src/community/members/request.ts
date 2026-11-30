import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  readNativeRealmMembers,
  removeNativeRealmMember,
  type RealmMembersReadInput,
  type NativeRealmMembersRead,
  type RealmMemberRemoveInput,
} from './native';
import type { MemberRemovalResult } from './source';

/** Session/CSRF errors retain their existing boundary; an operand never supplies credentials. */
export async function readRealmMembersRequest(
  input: RealmMembersReadInput,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<NativeRealmMembersRead> {
  await prepareSession(request, env);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== input.viewerId) return { kind: 'denied' };
  return readNativeRealmMembers(client, input, authorization);
}

/** Bind the prepared session to the exact viewer and CSRF observation that opened the review. */
export async function removeRealmMemberRequest(
  input: RealmMemberRemoveInput,
  request: Request,
  env: Partial<SessionEnv>,
  client: KernelClient,
): Promise<MemberRemovalResult> {
  const authorization = await prepareExpectedReader(request, env, input);
  if (!authorization) return { kind: 'denied' };
  return removeNativeRealmMember(client, input, authorization);
}
