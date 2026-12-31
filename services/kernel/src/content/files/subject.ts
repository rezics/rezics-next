import {
  DISPLAY_PURPOSES,
  type DriveRequest,
  type DriveResponse,
  type SubjectCapacity,
} from '@rezics/operations/drive';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { query } from '../video/database.ts';
import { invalid, missing } from '../video/model.ts';
import limits from './subject-capacity.sql';
import setLimits from './set-subject-policy.sql';

async function capacity(db: CommandTransaction, subject: string | null, type: string) {
  const result = await query<{ item: Omit<SubjectCapacity, 'subjectId'> }>(db)(limits, {
    subject,
    type,
    purposes: [...DISPLAY_PURPOSES],
  });
  return result.rows[0]?.item ?? null;
}

/** The caller supplies the holder type from the current authorized catalogue read.
 * An unsupported type has no display allowance, even when it admits a Gallery. */
export async function readSubjectCapacity(db: CommandTransaction, subjectId: string, type: string) {
  const current = await capacity(db, subjectId, type);
  return current && { ...current, subjectId };
}

export async function readSubjectRules(
  db: CommandTransaction,
  input: DriveRequest['subjectRules'],
): Promise<DriveResponse['subjectRules']> {
  const { revision, limitBytes, purposes } = (await capacity(db, null, input.subjectType)) ?? missing();
  return {
    revision,
    limitBytes,
    purposes: purposes.map(({ purpose, limitBytes, limitFiles, maxFileBytes }) => ({
      purpose,
      limitBytes,
      limitFiles,
      maxFileBytes,
    })),
  };
}

export async function setSubjectPolicy(db: CommandTransaction, input: DriveRequest['subjectPolicy']) {
  const {
    subjectType: type,
    subjectId: subject,
    expectedRevision: expected,
    expectedDefaultRevision: defaultRevision,
    settings,
  } = input;
  if (!settings && !subject) invalid('A type default needs limits');
  if (settings && new Set(settings.purposes.map((item) => item.purpose)).size !== DISPLAY_PURPOSES.length)
    invalid('Choose each display purpose exactly once');
  await query(db)(setLimits, {
    subject,
    type,
    expected,
    defaultRevision,
    settings: settings && jsonObjectParameter(settings),
  });
}
