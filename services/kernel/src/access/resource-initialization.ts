import { subjectBirthInstall } from '../command/subject-installation.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { authoritativeTimeValue, currentCommand, type CommandTransaction } from '../command/command.ts';
import type { Resource } from '../request/access.ts';
import { GrantDeniedError } from './resource-access-errors.ts';
import { creationCapability } from './parent-creation.ts';
import { resourceRoleCatalogue } from './resource-roles.ts';
import { ACTIVE_ACCOUNTS, grantSubject } from './grant-subject.ts';
import initialize from './resource-initialization.sql';
import initializeSubjectBirth from './resource-initialization-subject-birth.sql';

type ResourceGrantInput = { resource: Resource; type: string; creator: string };

async function prepareResourceGrants(tx: CommandTransaction, input: ResourceGrantInput) {
  const { resource, type, creator } = input;
  const capability = await creationCapability(tx, resource, creator, type);
  const template = resourceRoleCatalogue(capability.access)?.types.get(type);
  if (!template) throw new GrantDeniedError();
  const grants = template.standing.map((role) => ({
    subject_kind: 'active_accounts',
    subject_id: grantSubject(ACTIVE_ACCOUNTS)!.id,
    grant_role: role,
  }));
  if (template.owner) grants.push({ subject_kind: 'identity', subject_id: creator, grant_role: template.owner });
  return { capability, grants };
}

/** Called INSIDE the owning module's new-resource transaction, after its unique
 * resource INSERT. The parentCreationAuthorization capability fixes the creator,
 * exact child resource, partition and shared attempt T. This writes role IDs,
 * without opening a connection or command. The native grant trigger captures the
 * initial holder. Finalization requires each declared entry to complete successfully.
 * Empty trusted templates (reports/communal subjects) intentionally grant none.
 */
export async function initializeResourceGrants(tx: CommandTransaction, input: ResourceGrantInput): Promise<void> {
  const { resource, type, creator } = input;
  const { capability, grants } = await prepareResourceGrants(tx, input);
  const rows = await initialize.run(tx, {
    route: resource.route,
    resource_id: resource.id,
    resource_type: type,
    creator_id: creator,
    at: authoritativeTimeValue(capability.time),
    grants,
    transaction_id: currentCommand(tx).transactionId,
  });
  if (rows.length !== grants.length) throw new GrantDeniedError();
  capability.complete();
}

/** Apply both proven birth entries with the revision grants ahead of the Subject initializer. */
export async function initializeSubjectBirthGrants(
  tx: CommandTransaction,
  { subject, revision, creator }: { subject: Resource; revision: Resource; creator: string },
): Promise<void> {
  if (subject.route !== revision.route) throw new GrantDeniedError();
  const author = await prepareResourceGrants(tx, { resource: revision, type: 'semantic.revision', creator });
  const ballot = await prepareResourceGrants(tx, { resource: subject, type: 'semantic.subject', creator });
  const input = {
    route: subject.route,
    revision_id: revision.id,
    subject_id: subject.id,
    creator_id: creator,
    at: authoritativeTimeValue(author.capability.time),
    revision_grants: author.grants,
    subject_grants: ballot.grants,
    transaction_id: currentCommand(tx).transactionId,
  };
  const install = subjectBirthInstall(tx);
  const apply = async () => {
    const rows = install
      ? await nativeSourceQuery(tx, initializeSubjectBirth, input, { name: 'access_subject_birth_grants_v1' })
      : await initializeSubjectBirth.run(tx, input);
    if (rows.length !== 2) throw new GrantDeniedError();
    for (const { resource, grants } of [
      { resource: revision, grants: author.grants },
      { resource: subject, grants: ballot.grants },
    ]) {
      const applied = rows.find((row) => row.resource_id === resource.id)?.grant_roles;
      const expected = grants.map((grant) => grant.grant_role).sort();
      if (applied?.length !== expected.length || applied.toSorted().some((role, index) => role !== expected[index]))
        throw new GrantDeniedError();
    }
    author.capability.complete();
    ballot.capability.complete();
  };
  if (install) install.operations.grants = apply;
  else await apply();
}
