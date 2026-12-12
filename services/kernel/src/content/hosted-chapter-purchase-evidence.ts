import { createHash } from 'node:crypto';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import {
  authenticatedContentBenefitBinding,
  copyAuthenticatedContentBenefit,
  type AuthenticatedContentBenefit,
} from '../access/authenticated-benefit.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readContentEditionMechanicalSaleAuthority, type ContentEditionSaleDependencies } from './edition-sale.ts';
import bindingRead from './hosted-chapter-purchase-binding.sql';
import openingRead from './hosted-chapter-purchase-opening.sql';
import { selectHostedChapterBody } from './hosted-chapter-languages.ts';
import { InvalidHostedStructureError, type HostedDependencies } from './hosted-chapters-model.ts';
import { readHostedOccurrenceSelection } from './hosted-chapters-reads.ts';
import { hostedCatalogue } from './hosted-chapters-store.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { readContentPostMechanicalSaleAuthority } from './post-benefit.ts';
import {
  ContentNotFoundError,
  readPostMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

type BindingRow = NonNullable<Awaited<ReturnType<typeof bindingRead.run>>>;
type PurchaseBinding = BindingRow & { targetSha256: string };
type Scope = Readonly<{ workId: string; programmeId: string; creatorAccountId: string }>;
type EvidenceContext = Readonly<{ time: AuthoritativeTime; deadline: number }>;

export type HostedChapterPurchaseMembership = Scope &
  Readonly<{ benefit: AuthenticatedContentBenefit; chapterId: string; revision: string }>;

/** The Work owner observes its own exact assignment on a released connection. */
export type ReadHostedChapterPurchaseProgramme = (
  input: EvidenceContext &
    Readonly<{
      bodyLanguage: string;
      binding: Pick<
        PurchaseBinding,
        | 'workId'
        | 'programmeId'
        | 'catalogueId'
        | 'publicationRevisionId'
        | 'occurrenceId'
        | 'targetPostId'
        | 'targetRevisionId'
        | 'targetSha256'
      >;
    }>,
) => Promise<Readonly<{ assignmentVersion: string }> | null>;

function activeHome({ partition, epoch }: AnchoredPosition) {
  return partition.writeState === 'active' && partition.movedTo === null ? [partition.node, epoch] : null;
}

function exactPublicOpening(value: NativePostMetadata | null, row: PurchaseBinding) {
  return (
    value !== null &&
    value.id === row.targetPostId &&
    value.threadId === row.targetThreadId &&
    value.revisionId === row.targetRevisionId &&
    value.sha256 === row.targetSha256 &&
    value.authorId === row.creatorAccountId &&
    value.documentKind === 'opening' &&
    value.visibility === 'published'
  );
}

function readOpeningVersion(client: AccessClient, threadId: string, postId: string) {
  return openingRead.run(client, { route: routeOf(postId)!, thread_id: threadId, post_id: postId });
}

async function prepareSource(deps: HostedDependencies, row: PurchaseBinding, context: ReadContext) {
  let retained: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  const initial = await readPostMetadata(
    deps,
    row.targetThreadId,
    row.targetPostId,
    context,
    row.targetRevisionId,
    (current) => {
      retained = current;
    },
  );
  if (!retained || !exactPublicOpening(initial.value, row)) return null;
  const current = retained;
  return async () => {
    const version: { current?: NonNullable<Awaited<ReturnType<typeof readOpeningVersion>>> } = {};
    const result = await current(async (client) => {
      const observed = await readOpeningVersion(client, row.targetThreadId, row.targetPostId);
      if (observed) version.current = observed;
    });
    const home = activeHome(result.anchor);
    return version.current && home && exactPublicOpening(result.value, row) ? [home, version.current] : null;
  };
}

/** Private native evidence only. The selector is the captured purchase, not a catalogue hint. */
export function createHostedChapterPurchaseReader(
  deps: HostedDependencies & ContentEditionSaleDependencies,
  readProgramme: ReadHostedChapterPurchaseProgramme,
) {
  return async (
    input: Scope &
      EvidenceContext &
      Readonly<{
        benefit: AuthenticatedContentBenefit;
        targetSubjectId: string;
      }>,
  ): Promise<HostedChapterPurchaseMembership | null> => {
    let benefit: AuthenticatedContentBenefit;
    try {
      benefit = copyAuthenticatedContentBenefit(input.benefit);
    } catch (error) {
      if (error instanceof TypeError) return null;
      throw error;
    }
    const { workId, programmeId, creatorAccountId, targetSubjectId, time, deadline } = input;
    const workRoute = routeOf(workId);
    if (
      workRoute === null ||
      routeOf(programmeId) !== workRoute ||
      routeOf(creatorAccountId) === null ||
      routeOf(targetSubjectId) === null
    )
      return null;
    const lifetime = () => {
      authoritativeTimeValue(time);
      requireAccessDeadline(deadline);
    };
    const context: ReadContext = { actor: { kind: 'anonymous' }, deadline };
    const observeBinding = () =>
      snapshot(deps, benefit.resource.id, context, (client) =>
        bindingRead.run(client, {
          route: benefit.resource.route,
          benefit_id: benefit.resource.id,
          benefit_kind: benefit.kind,
        }),
      );
    lifetime();
    try {
      const initial = await observeBinding();
      const stored = initial.value;
      const bindingHome = activeHome(initial.anchor);
      if (!stored || typeof stored.targetSha256 !== 'string' || !bindingHome) return null;
      const row: PurchaseBinding = { ...stored, targetSha256: stored.targetSha256 };
      if (
        row.workId !== workId ||
        row.programmeId !== programmeId ||
        row.creatorAccountId !== creatorAccountId ||
        routeOf(row.chapterId) !== workRoute ||
        canonicalLanguageKey(row.bodyLanguage) !== row.bodyLanguage ||
        (benefit.kind === 'content-edition' &&
          (benefit.version.revisionId !== row.targetRevisionId || benefit.version.sha256 !== row.targetSha256))
      )
        return null;

      const selection = {
        kind: 'publication' as const,
        revisionId: row.publicationRevisionId,
        language: row.bodyLanguage,
        targetPostId: row.targetPostId,
        targetRevisionId: row.targetRevisionId,
        targetSha256: row.targetSha256,
      };
      const { selected, placement } = await readHostedOccurrenceSelection(
        deps,
        row.catalogueId,
        row.occurrenceId,
        selection,
        context,
      );
      if (placement.kind !== 'chapter') return null;
      const body = await selectHostedChapterBody(deps, selected.view, placement, selection, context);
      // A Post-sale binding never conveys a right to sell an original manuscript.
      if (
        !body ||
        body.selectedLanguage !== row.bodyLanguage ||
        !('postId' in body.target) ||
        body.target.threadId !== row.targetThreadId ||
        body.target.postId !== row.targetPostId
      )
        return null;
      const closeSource = await prepareSource(deps, row, context);
      if (!closeSource) return null;
      const programmeInput = Object.freeze({
        time,
        deadline,
        bodyLanguage: row.bodyLanguage,
        binding: Object.freeze({
          workId,
          programmeId,
          catalogueId: row.catalogueId,
          publicationRevisionId: row.publicationRevisionId,
          occurrenceId: row.occurrenceId,
          targetPostId: row.targetPostId,
          targetRevisionId: row.targetRevisionId,
          targetSha256: row.targetSha256,
        }),
      });
      const assignment = (await readProgramme(programmeInput))?.assignmentVersion;
      if (!assignment) return null;

      const sale =
        benefit.kind === 'content-post'
          ? await readContentPostMechanicalSaleAuthority(deps, benefit.resource.id, targetSubjectId, context)
          : await readContentEditionMechanicalSaleAuthority(deps, benefit.resource.id, context);
      if (
        !sale ||
        sale.creatorAccountId !== creatorAccountId ||
        sale.targetSubjectId !== targetSubjectId ||
        authenticatedContentBenefitBinding(sale.benefit) !== authenticatedContentBenefitBinding(benefit) ||
        ('source' in sale && (sale.source.threadId !== row.targetThreadId || sale.source.postId !== row.targetPostId))
      )
        return null;
      if ((await readProgramme(programmeInput))?.assignmentVersion !== assignment) return null;
      const source = await closeSource();
      if (!source) return null;
      const catalogueVersion: { current?: NonNullable<Awaited<ReturnType<typeof readOpeningVersion>>> } = {};
      const catalogue = await selected.finish(async (client) => {
        const current = await hostedCatalogue(client, row.catalogueId);
        if (!current || current.publication_id !== row.publicationRevisionId || current.thread_id === null) return;
        const observed = await readOpeningVersion(client, current.thread_id, row.catalogueId);
        if (observed) catalogueVersion.current = observed;
      });
      const catalogueHome = activeHome(catalogue.anchor);
      if (!catalogueVersion.current || !catalogueHome) return null;
      const finalBinding = await observeBinding();
      if (
        finalBinding.value?.bindingRevision !== row.bindingRevision ||
        JSON.stringify(activeHome(finalBinding.anchor)) !== JSON.stringify(bindingHome)
      )
        return null;
      lifetime();
      const revision = createHash('sha256')
        .update(
          JSON.stringify([
            benefit.resource.id,
            bindingHome,
            row.bindingRevision,
            catalogueHome,
            catalogueVersion.current,
            source,
            assignment,
            'editionRevision' in sale ? sale.editionRevision : null,
          ]),
        )
        .digest('hex');
      return Object.freeze({ benefit, workId, programmeId, creatorAccountId, chapterId: row.chapterId, revision });
    } catch (error) {
      if (error instanceof ContentNotFoundError || error instanceof InvalidHostedStructureError) return null;
      throw error;
    }
  };
}
