import * as v from 'valibot';
import type { ProfileLink } from './profile-model';
import { profileFieldErrors } from './profile-write';

const limit = 128 * 1024;
const list = v.pipe(
  v.array(v.strictObject({ label: v.string(), url: v.string() })),
  v.maxLength(5),
  v.check((links) => !Object.keys(profileFieldErrors({ displayName: null, biography: null, links })).length),
);
const format = 'rezics.profile-links.v1';
const schema = v.strictObject({
  format: v.literal(format),
  accountId: v.string(),
  saved: list,
  links: list,
});
export type LinkFile = v.InferOutput<typeof schema>;

export function linkFile(accountId: string, saved: ProfileLink[], links: ProfileLink[]) {
  const data = v.parse(schema, { format, accountId, saved, links });
  const file = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (file.size > limit) throw new Error('Large profile draft');
  return file;
}

export async function readLinkFile(file: File, accountId: string) {
  if (file.size > limit) throw new Error('Large profile draft');
  const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const data = v.parse(schema, JSON.parse(source));
  if (data.accountId !== accountId) throw new Error('Different profile');
  return data;
}
