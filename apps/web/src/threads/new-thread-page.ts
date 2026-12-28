import { createServerFn } from '@tanstack/react-start';
import { notFound } from '@tanstack/react-router';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { isReadingMeetingId } from '../community/reading-schedule';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import {
  loadDiscussionPublicationPage,
  loadSubjectPublicationPage,
  validateNewThreadPageInput,
  validateSubjectPublicationInput,
  type SubjectPublicationPageResult,
} from './new-thread-read';
import { isPublicationScopeId } from './publication-scope';

export const readDiscussionPublicationPage = createServerFn({ method: 'GET' })
  .validator((input: { placeId: string; expectedReaderSubject: string; meetingId?: string; bookPoll?: 'next' }) => {
    if (!input || !isPublicationScopeId(input.placeId)) throw notFound();
    if (input.meetingId !== undefined && !isReadingMeetingId(input.meetingId)) throw notFound();
    if (input.bookPoll !== undefined && (input.bookPoll !== 'next' || input.meetingId !== undefined)) throw notFound();
    const reader = validateNewThreadPageInput({
      id: input.placeId,
      expectedReaderSubject: input.expectedReaderSubject,
    });
    return {
      placeId: input.placeId,
      expectedReaderSubject: reader.expectedReaderSubject,
      ...(input.meetingId ? { meetingId: input.meetingId } : {}),
      ...(input.bookPoll ? { bookPoll: input.bookPoll } : {}),
    };
  })
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadDiscussionPublicationPage(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const readSubjectPublicationPage = createServerFn({ method: 'GET' })
  .validator(validateSubjectPublicationInput)
  .handler(async ({ data }): Promise<SubjectPublicationPageResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadSubjectPublicationPage(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
