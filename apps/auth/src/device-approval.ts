import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { authPostBounded } from './api';
import { signInstallation, signApproval } from './installation';

type ConfirmationHeaders = { 'x-device-confirmation'?: string };
export async function deviceRequest<T>(
  body: unknown,
  headers: ConfirmationHeaders = {},
  signal?: AbortSignal,
): Promise<T> {
  const result = await authPostBounded('/signin/installation', body, 65536, signal, headers);
  if (!result.ok || !result.body || typeof result.body !== 'object' || Array.isArray(result.body))
    throw new Error('Device request unavailable');
  return result.body as T;
}
type Options =
  | { required: false }
  | {
      required: true;
      challenge: string;
      options: PublicKeyCredentialRequestOptionsJSON;
      hardware: PublicKeyCredentialRequestOptionsJSON | null;
    };

export async function sensitiveAction(
  accountId: string,
  action: string,
  payload: unknown,
): Promise<ConfirmationHeaders> {
  const target = { account_id: accountId };
  const request = await deviceRequest<Options>({ op: 'confirm-options', ...target, action, payload });
  if (request.required === false) return {};
  const proof = await signInstallation(accountId, 'confirm', request.options.challenge);
  const assertion = await startAuthentication({ optionsJSON: request.options });
  const hardware = request.hardware ? await startAuthentication({ optionsJSON: request.hardware }) : undefined;
  const result = await deviceRequest<{ confirmed: boolean }>({
    op: 'confirm',
    ...target,
    challenge: request.challenge,
    proof,
    assertion,
    authorization: await signApproval(accountId, request.options.challenge),
    hardware,
  });
  if (!result.confirmed) throw new Error('Device confirmation unavailable');
  return { 'x-device-confirmation': request.challenge };
}
