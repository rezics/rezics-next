import { beginSubjectBirthInstall } from '../command/subject-installation.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { creationDeclares } from '../access/parent-creation.ts';
import { initializeResourceGrants, initializeSubjectBirthGrants } from '../access/resource-initialization.ts';
import type { Resource } from '../request/access.ts';
import { derivedId, routeOf } from '../route/route.ts';
import { enrollRevisionErasureSource } from './erasure-producer.ts';

export const REVISION_NS = '8af5a11d-ae8c-4cc8-9173-ef84bd62057d';

/** The stable resource identity for the account that authored an original write revision. */
export function revisionResource(subject: string, revision: number): Resource {
  const route = routeOf(subject);
  if (route === null || !Number.isSafeInteger(revision) || revision < 1)
    throw new RangeError('Invalid semantic revision resource');
  return { route, id: derivedId(REVISION_NS, `${subject}\n${revision}`, route) };
}

export class StaleRevisionAuthorshipError extends Error {
  constructor() {
    super('The declared original write revision is stale');
    this.name = 'StaleRevisionAuthorshipError';
  }
}

const enrolledBirths = new WeakMap<
  CommandTransaction,
  Readonly<{ subject: string; route: number; firstRevision: string }>
>();

/** The original Source enrollment checked both exact rows in this command. */
export function matchesEnrolledSubjectBirth(
  tx: CommandTransaction,
  subject: string,
  revision: number,
  type: string,
  resource: Readonly<Resource>,
): boolean {
  const birth = enrolledBirths.get(tx);
  if (!birth || revision !== 1 || birth.subject !== subject || birth.route !== resource.route) return false;
  return (
    (type === 'semantic.subject' && resource.id === birth.subject) ||
    (type === 'semantic.revision' && resource.id === birth.firstRevision)
  );
}

export async function initializeRevisionAuthorship(
  tx: CommandTransaction,
  input: Readonly<{
    subject: string;
    revision: number;
    batchInitialGrants?: boolean;
    directBook?: boolean;
    birthReceipt?: string | undefined;
  }>,
): Promise<void> {
  const route = routeOf(input.subject);
  if (route === null || !Number.isSafeInteger(input.revision) || input.revision < 1)
    throw new TypeError('Invalid semantic revision authorship input');
  const command = currentCommand(tx);
  const creator = command.basis?.actorAccountId;
  if (command.authorization?.mode !== 'execute' || creator == null || routeOf(creator) === null)
    throw new TypeError('Revision authorship requires an account-authored command');

  const anchor = revisionResource(input.subject, input.revision);
  const declaredRevision = creationDeclares(tx, anchor);
  const subject = { route, id: input.subject };
  const declaredSubject = input.revision === 1 && creationDeclares(tx, subject);
  if (!declaredRevision) throw new TypeError('Revision authorship resource was not declared');

  if (
    !(await enrollRevisionErasureSource(tx, route, input.subject, input.revision, declaredSubject, input.birthReceipt))
  )
    throw new TypeError('Original native revision is missing from the current command body');
  if (declaredSubject) {
    enrolledBirths.set(tx, { subject: input.subject, route, firstRevision: anchor.id });
  }
  try {
    if (declaredSubject && input.batchInitialGrants) {
      if (input.directBook) beginSubjectBirthInstall(tx);
      await initializeSubjectBirthGrants(tx, { subject, revision: anchor, creator });
    } else {
      await initializeResourceGrants(tx, { resource: anchor, type: 'semantic.revision', creator });
      if (declaredSubject) await initializeResourceGrants(tx, { resource: subject, type: 'semantic.subject', creator });
    }
  } finally {
    if (declaredSubject) enrolledBirths.delete(tx);
  }
}
