import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { SetupReaderProvenance } from './realm-setup';

export async function setupCredential() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const authorization = viewerCredential(request);
  if (!authorization) throw new Error('Sign in to set up a community');
  return authorization;
}

/** Prepare one read credential and report only the subject proven by that same request. */
export async function setupReadPreparation() {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const authorization = viewerCredential(request);
  const subject = sessionSubject(request);
  const reader: SetupReaderProvenance = authorization && subject ? { kind: 'session', subject } : { kind: 'unbound' };
  return { authorization, reader, request };
}
