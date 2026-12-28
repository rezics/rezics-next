import { createServerFn } from '@tanstack/react-start';
import { notFound } from '@tanstack/react-router';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { loadReviewDestination, validateSubjectPublicationInput, type SubjectPublicationInput } from './new-thread-read';

/** A copy check and its receiving route must admit the same viewer, Subject and place. */
export const readReviewDestination = createServerFn({ method: 'GET' })
  .validator((input: SubjectPublicationInput & { kind: 'review' }) => {
    const data = validateSubjectPublicationInput(input);
    if (data.kind !== 'review') throw notFound();
    return { ...data, kind: 'review' as const };
  })
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadReviewDestination(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
