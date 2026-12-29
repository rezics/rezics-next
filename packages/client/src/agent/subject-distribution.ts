import { catalogueLimits, readCatalogueFiles, readPackagePlan } from '@rezics/distribution/catalogue';
import { solverLimits } from '@rezics/distribution/solver';
import { Type as t } from 'typebox';
import { reviewDigest } from './subject-preview.ts';
import { kernelCatalogue } from '../distribution.ts';
import { AgentError, closed, id, language, tool, type AgentContext } from './runtime.ts';

const windowSize = 10;
const selection = {
  language: t.Optional(language),
  context: t.Optional(id),
  release: t.Optional(t.String({ pattern: '^sha256:[0-9a-f]{64}$' })),
};

export function subjectDistributionTools(context: AgentContext) {
  return [
    tool(
      'subject_files',
      'Inspect direct locations and separately identified files. Keep each file’s own checksum, byte size and evidence status. ' +
        'Partial results cannot prove absence. This reads Catalogue metadata only and never visits source URLs.',
      t.Object({ ...selection, subjectId: id, revision: t.Optional(t.Integer({ minimum: 1 })) }, closed),
      async ({ subjectId, revision, ...options }) => {
        const reader = kernelCatalogue(context.kernel(), options);
        const record = await reader.get(subjectId, 'files');
        if (!record || (revision !== undefined && record.revision !== revision))
          throw new AgentError('Recheck the selected Subject, context, release and revision.', {
            code: 'selection_unavailable',
            next: 'restart_selection',
          });
        return {
          subjectId,
          context: record.context,
          release: record.release,
          revision: record.revision,
          ...(await readCatalogueFiles(reader, record)),
        };
      },
      { access: 'read', operations: ['subject.get', 'subject.relations'] },
    ),
    tool(
      'package_plan',
      'Resolve packages, exact releases or capabilities against declared constraints. Supply known environment entries as external and release choices as pins. ' +
        'Use next unchanged for more dependencies or skipped choices. Read selected releases with subject_files. A plan never downloads or installs anything.',
      t.Object(
        {
          ...selection,
          position: t.Optional(
            t.Object(
              {
                offset: t.Integer({ minimum: windowSize, multipleOf: windowSize, maximum: solverLimits.relations }),
                sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
              },
              closed,
            ),
          ),
          ids: t.Array(id, { minItems: 1, maxItems: catalogueLimits.roots, uniqueItems: true }),
          optional: t.Optional(t.Union([t.Literal('none'), t.Literal('recommended'), t.Literal('all')])),
          allowReplacements: t.Optional(t.Boolean()),
          pins: t.Optional(
            t.Array(t.Object({ packageId: id, releaseId: id }, closed), { maxItems: solverLimits.pins }),
          ),
          external: t.Optional(
            t.Array(
              t.Object(
                {
                  packageId: id,
                  releaseId: t.Optional(id),
                  version: t.Optional(t.String({ minLength: 1, maxLength: solverLimits.expression })),
                },
                closed,
              ),
              { maxItems: solverLimits.external },
            ),
          ),
        },
        closed,
      ),
      async ({ position, ...input }) => {
        const { ids, pins, external, optional, allowReplacements, ...options } = input;
        const reader = kernelCatalogue(context.kernel(), { ...options, ...(optional && { optional }) });
        const request = {
          ids,
          pins,
          external,
          optional,
          ...(allowReplacements !== undefined && { allowReplacements }),
        };
        const plan = await readPackagePlan(reader, request).catch(() => {
          throw new AgentError('Check access, the selected roots and the parent of each exact release.', {
            code: 'plan_unavailable',
            next: 'check_target',
          });
        });
        const { status, selected, lock, edges, issues, skipped, cycles } = plan.result;
        const offset = position?.offset ?? 0;
        const end = offset + windowSize;
        const count = Math.max(edges.length, issues.length, skipped.length);
        // The solver revisits current records. Never continue across changed evidence or a changed lock.
        const sha256 = position || count > end ? await reviewDigest(plan) : undefined;
        if (position && (position.sha256 !== sha256 || offset >= count))
          throw new AgentError('The package plan changed. Repeat the first page.', {
            code: 'stale_plan',
            next: 'restart_selection',
          });
        return {
          status,
          release: plan.release,
          context: plan.context,
          selected: selected.map(({ packageId, releaseId, version }) => ({
            packageId,
            releaseId,
            version,
            revision: plan.entries.find((row) => row.id === releaseId)?.revision,
          })),
          lock,
          environment: plan.environment,
          incomplete: plan.incomplete,
          unavailable: plan.unavailable,
          cycles,
          edges: edges.slice(offset, end),
          issues: issues.slice(offset, end),
          skipped: skipped.slice(offset, end),
          skippedCount: skipped.length,
          next: end < count ? { ...input, position: { offset: end, sha256 } } : null,
        };
      },
      { access: 'read', operations: ['subject.get', 'subject.relations', 'subject.links'] },
    ),
  ];
}
