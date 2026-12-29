import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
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
  AchievementVersionComparison,
  AchievementVersionComparisonInput,
  AchievementVisibility,
} from '../achievements';
import {
  isAchievementVersionComparisonInput,
  matchesAchievementVersionComparison,
  type AchievementNoticeProof,
} from '../achievements/contracts';
import { achievementNoticeProofTarget, type AchievementNoticeProofTarget } from '../achievements/proof-address';
import type { AchievementReadResult, NativeAchievementCall } from './transport.server';

export type AchievementPage<Row> = { rows: Row[]; next: string | null };

const keyPattern = /^[a-z][a-z0-9-]{0,47}$/;
const operatorCursor = /^[a-z][a-z0-9-]{0,47}:[1-9][0-9]{0,9}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function after(value: unknown, syntax: RegExp): string {
  if (typeof value !== 'string' || (value !== '' && !syntax.test(value))) throw new Error('Invalid achievement page');
  return value;
}

function accountId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Invalid achievement account');
  return value;
}

async function achievementRequest<T>(call: NativeAchievementCall<T>): Promise<AchievementReadResult<T>> {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  const { nativeAchievement } = await import('./transport.server');
  return nativeAchievement(request, call);
}

export const readAchievementMemberPage = createServerFn({ method: 'GET' })
  .validator((value: string) => after(value, keyPattern))
  .handler(async ({ data }): Promise<AchievementReadResult<AchievementPage<AchievementMemberRow>>> => {
    const result = await achievementRequest((client, options) =>
      client.achievements.get({ ...options, query: data ? { after: data } : {} }),
    );
    if (result.state !== 'ready') return result;

    const rows: AchievementMemberRow[] = [];
    for (const { state, earnedAt, evidence, corrections, ...display } of result.value.rows) {
      if (state === 'in-progress') rows.push({ ...display, state });
      else if (earnedAt && evidence && corrections) rows.push({ ...display, state, earnedAt, evidence, corrections });
      else return { state: 'unavailable', stage: 'member-page' };
    }
    return { ...result, value: { rows, next: result.value.next } };
  });

export const readAchievementOperatorPage = createServerFn({ method: 'GET' })
  .validator((value: string) => after(value, operatorCursor))
  .handler(({ data }) =>
    achievementRequest<AchievementPage<AchievementOperatorDefinition>>((client, options) =>
      client.platform.achievements.get({ ...options, query: data ? { after: data } : {} }),
    ),
  );

export const compareAchievementVersions = createServerFn({ method: 'GET' })
  .validator((value: AchievementVersionComparisonInput) => {
    if (!isAchievementVersionComparisonInput(value)) throw new Error('Invalid achievement version comparison');
    return value;
  })
  .handler(async ({ data }): Promise<AchievementReadResult<AchievementVersionComparison>> => {
    const result = await achievementRequest<AchievementVersionComparison>((client, options) =>
      client.platform.achievements.compare.get({ ...options, query: data }),
    );
    return result.state === 'ready' && !matchesAchievementVersionComparison(data, result.value)
      ? { state: 'unavailable', stage: 'kernel-request' }
      : result;
  });

export const readAchievementBadges = createServerFn({ method: 'GET' })
  .validator((value: string) => accountId(value))
  .handler(({ data }) =>
    achievementRequest<AchievementBadge[]>((client, options) =>
      client.achievements.profile({ accountId: data }).get(options),
    ),
  );

export const readAchievementUnlockNotices = createServerFn({ method: 'GET' }).handler(() =>
  achievementRequest<AchievementUnlockNotice[]>((client, options) => client.achievements.notices.get(options)),
);

export const readAchievementNoticeProof = createServerFn({ method: 'GET' })
  .validator((value: AchievementNoticeProofTarget) => {
    const target = achievementNoticeProofTarget(value);
    if (!target) throw new Error('Invalid achievement notice proof');
    return target;
  })
  .handler(async ({ data: { key, version, proofId } }): Promise<AchievementReadResult<AchievementNoticeProof>> => {
    const result = await achievementRequest<AchievementNoticeProof>((client, options) =>
      client.achievements.notices({ key }).proof.get({ ...options, query: { version, proofId } }),
    );
    return result.state === 'ready' && (result.value.key !== key || result.value.version !== Number(version))
      ? { state: 'unavailable', stage: 'kernel-request' }
      : result;
  });

function commandBody<Input extends object>(value: Input): Input {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid achievement request');
  return value;
}

export const writeAchievementVisibility = createServerFn({ method: 'POST' })
  .validator((value: AchievementVisibility) => commandBody(value))
  .handler(({ data }) =>
    achievementRequest<{ ok: true }>((client, options) => client.achievements.visibility.post(data, options)),
  );

export const previewAchievementVersion = createServerFn({ method: 'POST' })
  .validator((value: AchievementPreviewInput) => commandBody(value))
  .handler(({ data }) =>
    achievementRequest<AchievementRequirement[]>((client, options) =>
      client.platform.achievements.preview.post(data, options),
    ),
  );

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
  activeWindow,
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
    ...(activeWindow ? { activeWindow } : {}),
  };
}

export const writeAchievementDefinition = createServerFn({ method: 'POST' })
  .validator(operatorWrite)
  .handler(({ data }) =>
    achievementRequest<{ ok: true }>((client, options) => {
      const endpoint = client.platform.achievements;
      switch (data.operation) {
        case 'draft':
          return endpoint.draft.post(definitionDraft(data.input), options);
        case 'correct':
          return endpoint.correct.post(data.input, options);
        default:
          return endpoint[data.operation].post(data.input, options);
      }
    }),
  );
