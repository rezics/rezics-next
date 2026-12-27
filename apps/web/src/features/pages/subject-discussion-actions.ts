import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { notFound } from '@tanstack/react-router';
import { locales } from '../../paraglide/runtime.js';
import { subjectReplyStatus } from '../../threads/subject-discussion-selection';
import { subjectKernelClient, subjectVerification } from './subject-queries';
import {
  readSubjectDiscussion,
  subjectCommunityCursors,
  validCommunityCursor,
  type SubjectDiscussionVisit,
} from './subject-discussion-read';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export const readSubjectDiscussionVisit = createServerFn({ method: 'GET', strict: false })
  .validator((data: SubjectDiscussionVisit) => {
    if (
      !data ||
      typeof data.id !== 'string' ||
      !idPattern.test(data.id) ||
      !locales.some((locale) => locale === data.locale) ||
      (data.sort !== undefined && data.sort !== 'newest' && data.sort !== 'oldest' && data.sort !== 'active') ||
      (data.replyStatus !== undefined && !subjectReplyStatus(data.replyStatus)) ||
      (data.view !== 'discussion' && data.view !== 'questions') ||
      subjectCommunityCursors.some((key) => data[key] !== undefined && !validCommunityCursor(data[key])) ||
      (data.view === 'questions' && data.realmsCursor !== undefined) ||
      (data.realm !== undefined && (data.view !== 'questions' || !idPattern.test(data.realm)))
    )
      throw notFound();
    return data;
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    const { client, reader, authorization } = await subjectKernelClient(
      data.locale,
      undefined,
      undefined,
      signal,
      undefined,
      true,
    );
    const reading = await readSubjectDiscussion(client, data, authorization, signal);
    const reporting =
      reading.feed.state === 'ready' &&
      reading.feed.items.some((item) => item.kind !== 'quotation' && item.thread.actions?.overflow);
    return { ...reading, reader, verification: reporting ? await subjectVerification() : undefined };
  });
