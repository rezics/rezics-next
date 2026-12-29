import { t } from 'elysia';
import type { Static } from 'typebox';
import { Compile } from 'typebox/compile';
import { RealmInputError } from './contract/index.ts';

export const RealmVisibilitySchema = t.Union([t.Literal('public'), t.Literal('protected')]);
export const RealmDiscoverabilitySchema = t.Union([t.Literal('listed'), t.Literal('unlisted'), t.Literal('hidden')]);
export const RealmJoinPolicySchema = t.Union([
  t.Literal('open'),
  t.Literal('approval_required'),
  t.Literal('invite_only'),
  t.Literal('closed'),
]);
export const RealmPublicDescriptionSchema = t.String({ maxLength: 1024 });
export const RealmPolicyFields = {
  discoverability: RealmDiscoverabilitySchema,
  joinPolicy: RealmJoinPolicySchema,
  publicDescription: RealmPublicDescriptionSchema,
};
export const RealmPolicyInputFields = {
  discoverability: t.Optional(RealmDiscoverabilitySchema),
  joinPolicy: t.Optional(RealmJoinPolicySchema),
  publicDescription: t.Optional(RealmPublicDescriptionSchema),
};
export type RealmJoinPolicy = Static<typeof RealmJoinPolicySchema>;
export type RealmDiscoverability = Static<typeof RealmDiscoverabilitySchema>;
const policySchema = t.Object(
  { visibility: RealmVisibilitySchema, ...RealmPolicyFields },
  { additionalProperties: false },
);
const validator = Compile(policySchema);
export type RealmPolicy = Static<typeof policySchema>;

/** Validate a complete policy at both the command and stored-record boundaries. */
export function realmPolicy(value: unknown, invalid: new () => Error = RealmInputError): RealmPolicy {
  if (
    !validator.Check(value) ||
    value.publicDescription.includes('\0') ||
    (value.visibility === 'protected' && value.joinPolicy === 'open') ||
    (value.discoverability === 'hidden' && (value.visibility === 'public' || value.joinPolicy === 'approval_required'))
  )
    throw new invalid();
  return value;
}

/** A change of readership without explicit choices selects the corresponding
 * preset. Other edits preserve the current policy and never copy the private summary. */
export function nextRealmPolicy(
  input: { [K in keyof RealmPolicy]?: RealmPolicy[K] | undefined },
  current?: RealmPolicy,
): RealmPolicy {
  const visibility = input.visibility === undefined ? current?.visibility : input.visibility;
  const unchanged = current && current.visibility === visibility;
  const discoverability = unchanged ? current.discoverability : visibility === 'public' ? 'listed' : 'hidden';
  const joinPolicy = unchanged ? current.joinPolicy : visibility === 'public' ? 'open' : 'invite_only';
  return realmPolicy({
    visibility,
    discoverability: input.discoverability === undefined ? discoverability : input.discoverability,
    joinPolicy: input.joinPolicy === undefined ? joinPolicy : input.joinPolicy,
    publicDescription:
      input.publicDescription === undefined ? (current?.publicDescription ?? '') : input.publicDescription,
  });
}
