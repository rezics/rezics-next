import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { marketSearch, walletSearch, type EconomyDestination } from './address';
import { readCommand, type CommandOutcome } from './commands';
import { readEconomy, runEconomyCommand, type EconomyPage } from './native';

function inputRecord(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid Economy request');
  return input as Record<string, unknown>;
}

function viewerInput(input: Record<string, unknown>) {
  const { subject } = input;
  const locale = locales.find((entry) => entry === input.locale);
  if (typeof subject !== 'string' || !subject || subject.length > 256 || !locale)
    throw new Error('Invalid Economy viewer');
  return { subject, locale };
}

async function currentAuthorization(expectedSubject: string) {
  setResponseHeader('cache-control', 'private, no-store');
  setResponseHeader('x-robots-tag', 'noindex, nofollow');
  const request = new Request(getRequest());
  if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
  return sessionSubject(request) === expectedSubject ? viewerCredential(request) : null;
}

export const readEconomyPage = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    const address = inputRecord(input.address);
    const search = inputRecord(address.search);
    let destination: EconomyDestination;
    if (address.kind === 'wallet') destination = { kind: 'wallet', search: walletSearch(search) };
    else if (address.kind === 'market') destination = { kind: 'market', search: marketSearch(search) };
    else throw new Error('Invalid Economy destination');
    return { ...viewerInput(input), destination };
  })
  .handler(async ({ data }): Promise<EconomyPage> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return readEconomy(kernelClient(data.locale, authorization), data.subject, data.destination);
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const commitEconomyCommand = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = inputRecord(value);
    const command = readCommand(input.command);
    if (!command) throw new Error('Invalid Economy command');
    return { ...viewerInput(input), command };
  })
  .handler(async ({ data }): Promise<CommandOutcome> => {
    try {
      const authorization = await currentAuthorization(data.subject);
      if (!authorization) return { kind: 'denied' };
      return runEconomyCommand(kernelClient(data.locale, authorization), data.command);
    } catch (error) {
      return { kind: error instanceof Response && error.status === 403 ? 'denied' : 'uncertain' };
    }
  });
