import { createServerFn } from '@tanstack/react-start';
import type {
  AchievementBadge,
  AchievementCorrectionInput,
  AchievementDefinitionPin,
  AchievementDraftInput,
  AchievementMemberRow,
  AchievementOperatorDefinition,
  AchievementPreviewInput,
  AchievementRequirement,
  AchievementUnlockNotice,
  AchievementVisibility,
} from '../achievements';

export type AchievementPage<Row> = { rows: Row[]; next: string | null };

const memberPath = '/v1/achievements';
const operatorPath = '/v1/platform/achievements';
const keyPattern = /^[a-z][a-z0-9-]{0,47}$/;
const operatorCursor = /^[a-z][a-z0-9-]{0,47}:[1-9][0-9]{0,9}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function after(value: unknown, syntax: RegExp): string {
  if (typeof value !== 'string' || (value !== '' && !syntax.test(value))) throw new Error('Invalid achievement page');
  return value;
}

function pagePath(path: string, after: string): string {
  return after ? `${path}?${new URLSearchParams({ after })}` : path;
}

function accountId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Invalid achievement account');
  return value;
}

export const readAchievementMemberPage = createServerFn({ method: 'GET' })
  .validator((value: string) => after(value, keyPattern))
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    return nativeAchievement<AchievementPage<AchievementMemberRow>>(pagePath(memberPath, data));
  });

export const readAchievementOperatorPage = createServerFn({ method: 'GET' })
  .validator((value: string) => after(value, operatorCursor))
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    return nativeAchievement<AchievementPage<AchievementOperatorDefinition>>(pagePath(operatorPath, data));
  });

export const readAchievementBadges = createServerFn({ method: 'GET' })
  .validator((value: string) => accountId(value))
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    return nativeAchievement<AchievementBadge[]>(`${memberPath}/profile/${data}`);
  });

export const readAchievementUnlockNotices = createServerFn({ method: 'GET' }).handler(async () => {
  const { nativeAchievement } = await import('./transport.server');
  return nativeAchievement<AchievementUnlockNotice[]>(`${memberPath}/notices`);
});

function commandBody<Input extends object>(value: Input): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid achievement request');
  return value;
}

export const writeAchievementVisibility = createServerFn({ method: 'POST' })
  .validator((value: AchievementVisibility) => commandBody(value))
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    return nativeAchievement<{ ok: true }>(`${memberPath}/visibility`, data);
  });

export const previewAchievementVersion = createServerFn({ method: 'POST' })
  .validator((value: AchievementPreviewInput) => commandBody(value))
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    return nativeAchievement<AchievementRequirement[]>(`${operatorPath}/preview`, data);
  });

type OperatorWrite =
  | { operation: 'draft'; input: AchievementDraftInput }
  | { operation: 'publish' | 'retire'; input: AchievementDefinitionPin }
  | { operation: 'correct'; input: AchievementCorrectionInput };

function operatorWrite(value: OperatorWrite): OperatorWrite {
  if (
    value?.operation !== 'draft' &&
    value?.operation !== 'publish' &&
    value?.operation !== 'retire' &&
    value?.operation !== 'correct'
  )
    throw new Error('Invalid achievement operation');
  commandBody(value.input);
  return value;
}

function definitionDraft({
  key,
  version,
  title,
  description,
  hidden,
  allowProfile,
  allowInbox,
  requirements,
}: AchievementDraftInput) {
  return {
    key,
    version,
    title,
    description,
    hidden,
    profileEligible: allowProfile,
    inboxEligible: allowInbox,
    approvedPosts: requirements.find(({ source }) => source === 'approved-post')?.required ?? 0,
    adoptedCorrections: requirements.find(({ source }) => source === 'adopted-catalogue-correction')?.required ?? 0,
  };
}

export const writeAchievementDefinition = createServerFn({ method: 'POST' })
  .validator(operatorWrite)
  .handler(async ({ data }) => {
    const { nativeAchievement } = await import('./transport.server');
    const input = data.operation === 'draft' ? definitionDraft(data.input) : data.input;
    return nativeAchievement<{ ok: true }>(`${operatorPath}/${data.operation}`, input);
  });
