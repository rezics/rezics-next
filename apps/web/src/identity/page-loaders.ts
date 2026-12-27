import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import type { VerificationConfig } from '../report/turnstile';
import type { SessionEnv } from '../session/client';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { readThreadSubjects, type ThreadSubject } from '../threads/subjects';
import { loadThreadPage, type LoadedThreadPage, type ThreadSlugRedirect } from '../threads/thread-page';
import { readPageAuthors, type PageAuthors } from './read';

export type PageInput = { id: string; cursor?: string };

type ThreadPageInput = PageInput & {
  sort?: 'new';
  feedSubjectId?: string;
  expectedSlug?: string;
  post?: string;
  expectedReaderSubject?: string;
};
type ThreadPageWithAuthors = LoadedThreadPage & { authors: PageAuthors; subjects: ThreadSubject[]; now: string };

export function loadThreadPageWithAuthors(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: PageInput & { expectedSlug: string },
  verification: VerificationConfig,
  credentialMode?: ReadCredentialMode,
): Promise<ThreadPageWithAuthors | ThreadSlugRedirect>;
export function loadThreadPageWithAuthors(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: ThreadPageInput,
  verification: VerificationConfig,
  credentialMode?: ReadCredentialMode,
): Promise<ThreadPageWithAuthors | ThreadSlugRedirect>;
export function loadThreadPageWithAuthors(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: PageInput,
  verification: VerificationConfig,
  credentialMode?: ReadCredentialMode,
): Promise<ThreadPageWithAuthors>;
export async function loadThreadPageWithAuthors(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  data: ThreadPageInput,
  verification: VerificationConfig,
  credentialMode: ReadCredentialMode = 'session',
): Promise<ThreadPageWithAuthors | ThreadSlugRedirect> {
  const now = new Date().toISOString();
  const page =
    data.expectedSlug === undefined
      ? await loadThreadPage(client, request, sessionEnv, data, verification, credentialMode)
      : await loadThreadPage(
          client,
          request,
          sessionEnv,
          { ...data, expectedSlug: data.expectedSlug },
          verification,
          credentialMode,
        );
  if ('redirect' in page) return page;
  const subjects = await readThreadSubjects(client, page.thread.subjectIds);
  return { ...page, subjects, now };
}
