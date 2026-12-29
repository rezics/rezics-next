import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readPackagePlan, type CataloguePlan } from '@rezics/distribution/catalogue';
import { kernelCatalogue, subjectIdPattern } from '@rezics/client/distribution';
import { distributionManifest } from '@rezics/distribution/manifest';
import { captureProject, type ProjectManifest } from '@rezics/distribution/project';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { loadSubjectPage } from './subject-page-load';
import { subjectBody } from './subject-read';
import { isRecord } from './shared';

export type PlanChoices = {
  optional: 'none' | 'recommended' | 'all';
  replacements: boolean;
  pins: Record<string, string>;
  present: Record<string, string>;
};
type Visit = PlanChoices & {
  id: string;
  realm?: string | undefined;
  context: string;
  revision: number;
  release: string;
  viewer?: string | undefined;
  locale: string;
};

function planInput(raw: unknown): Visit {
  const uuid = (x: unknown) => typeof x === 'string' && subjectIdPattern.test(x);
  if (
    !isRecord(raw) ||
    !uuid(raw.id) ||
    !uuid(raw.context) ||
    (raw.viewer !== undefined && !uuid(raw.viewer)) ||
    (raw.realm !== undefined && !uuid(raw.realm)) ||
    typeof raw.locale !== 'string' ||
    !locales.includes(raw.locale as never) ||
    !Number.isSafeInteger(raw.revision) ||
    typeof raw.release !== 'string' ||
    !/^sha256:[0-9a-f]{64}$/.test(raw.release) ||
    !['none', 'recommended', 'all'].includes(String(raw.optional)) ||
    typeof raw.optional !== 'string' ||
    typeof raw.replacements !== 'boolean' ||
    !isRecord(raw.pins) ||
    !isRecord(raw.present) ||
    Object.keys(raw.pins).length > 64 ||
    Object.keys(raw.present).length > 64 ||
    Object.entries(raw.pins).some(([key, value]) => !uuid(key) || !uuid(value)) ||
    Object.entries(raw.present).some(
      ([key, value]) =>
        !uuid(key) || typeof value !== 'string' || value.length > 128 || /[\x00-\x1f\x7f-\x9f]/u.test(value),
    )
  )
    throw new Error('Invalid plan input.');
  return raw as Visit;
}

export type PackageReview = { plan: CataloguePlan; project: ProjectManifest | null };

export const loadPackagePlan = createServerFn({ method: 'POST', strict: false })
  .validator(planInput)
  .handler(async ({ data }): Promise<PackageReview | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = AbortSignal.any([getRequest().signal, AbortSignal.timeout(25_000)]);
    try {
      const authorization = data.viewer ? ((await candidateAuthorization(data.viewer)) ?? undefined) : undefined;
      if (data.viewer && !authorization) return null;
      const client = kernelClient(data.locale);
      const current = async () => {
        const page = await loadSubjectPage(client, data.id, undefined, data.locale, {
          authorization,
          realm: data.realm,
          signal,
        });
        if (page.kind !== 'page') return false;
        const subject = subjectBody(page.page)?.subject;
        return (
          subject?.id === data.id &&
          ['rezics:Package', 'rezics:PackageRelease'].includes(subject.type) &&
          subject.context === data.context &&
          subject.revision === data.revision &&
          subject.release === data.release
        );
      };
      if (!(await current())) return null;
      const reader = kernelCatalogue(client, {
        language: data.locale,
        context: data.context,
        release: data.release,
        signal,
        optional: data.optional,
        ...(authorization ? { authorization } : {}),
      });
      const plan = await readPackagePlan(reader, {
        ids: [data.id],
        optional: data.optional,
        allowReplacements: data.replacements,
        pins: Object.entries(data.pins).map(([packageId, releaseId]) => ({ packageId, releaseId })),
        external: Object.entries(data.present).map(([packageId, label]) => ({
          packageId,
          ...(label.trim() ? { version: label.trim() } : {}),
        })),
      });
      if (plan.entries.find((item) => item.id === data.id)?.revision !== data.revision) return null;
      const fits = (review: PackageReview) => new TextEncoder().encode(JSON.stringify(review)).byteLength <= 512 * 1024;
      const review: PackageReview = { plan, project: null };
      if (!fits(review)) return null;
      if (plan.result.lock) {
        try {
          // Share this visit's read budget and identity. Only the normalized project leaves the server.
          const manifest = await distributionManifest(reader, plan);
          const project = await captureProject({ catalogue: { ...plan, manifest } });
          if (fits({ plan, project })) review.project = project;
        } catch {
          // Missing or changed evidence cannot produce a snapshot. Keep the original solve and lock intact.
        }
      }
      return (await current()) ? review : null;
    } catch {
      return null;
    }
  });
