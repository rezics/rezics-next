import { createProofKey } from '@rezics/auth-contract/dpop';
import { deviceAccess } from './rezics-device-authorization';

const key = await createProofKey();

export function fixtureAccess(catalog: string, token: string) {
  return deviceAccess(new URL(catalog).origin, token, key);
}
