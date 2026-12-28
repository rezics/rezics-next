import { notFound } from '@tanstack/react-router';
import type { ReadCredentialMode } from '../reader/lifetime/contract';

export const idempotencyKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function credentialModeOf(input: Record<string, unknown>): ReadCredentialMode {
  if (input.credentialMode === undefined || input.credentialMode === 'anonymous') return 'anonymous';
  if (input.credentialMode === 'session') return 'session';
  throw new Error('Invalid read credential mode');
}

export function validateAddress(input: unknown): { address: string; credentialMode: ReadCredentialMode } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('address' in input) ||
    typeof input.address !== 'string' ||
    input.address.length === 0 ||
    input.address.length > 128
  )
    throw notFound();
  return { address: input.address, credentialMode: credentialModeOf(input) };
}

export function validateRealm(input: unknown): { realmId: string; credentialMode: ReadCredentialMode } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('realmId' in input) ||
    typeof input.realmId !== 'string' ||
    input.realmId.length === 0 ||
    input.realmId.length > 128
  )
    throw notFound();
  return { realmId: input.realmId, credentialMode: credentialModeOf(input) };
}

export function validateCursor(input: unknown): { cursor?: string } {
  if (
    !input ||
    typeof input !== 'object' ||
    ('cursor' in input &&
      input.cursor !== undefined &&
      (typeof input.cursor !== 'string' || input.cursor.length > 4096))
  )
    throw new Error('Invalid Realms cursor');
  return 'cursor' in input && typeof input.cursor === 'string' && input.cursor ? { cursor: input.cursor } : {};
}
