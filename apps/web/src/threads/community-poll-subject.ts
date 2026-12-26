import { addressOrId, pastedReference } from '../subject/pasted-reference';

const exactId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type PollSubjectLookup = { kind: 'name' } | { kind: 'invalid' } | { kind: 'exact'; subjectId: string };

/** Parse site addresses locally. Only a normalized Subject identity may reach the exact reader. */
export function pollSubjectLookup(input: string, siteOrigin: string): PollSubjectLookup {
  const value = input.trim();
  if (value.length > 2048) return { kind: 'invalid' };
  if (!addressOrId(value)) return { kind: 'name' };
  const subjectId = pastedReference(value, 'subject', siteOrigin);
  return exactId.test(subjectId) ? { kind: 'exact', subjectId } : { kind: 'invalid' };
}
