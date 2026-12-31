import {
  PAGE_GLOBAL_CONTEXT,
  UI_LOCALES,
  parseTypeDirectoryFrame,
  pickText,
  publicRelatedWorkStatement,
} from '@rezics/composition';
import {
  createReleasedRelationDirectionResolver,
  effectiveRelationTargets,
  isProjectedRelation,
  relationHasTargetSlot,
  type PropertyDefinition,
  type Release,
  type TypeDefinition,
} from '@rezics/definitions/contract';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectRead } from '../index.ts';
import { AgentError, closed, id, language, result, tool, type AgentContext } from './runtime.ts';
import { inspectionFields, observeSubject, relationLimit, staleSubject } from './subject-inspection.ts';
import { curie, statementPreview, type Statement } from './subject-preview.ts';

export async function descriptor(client: KernelClient, typeId: string) {
  const data = result(await client.definitionTypes({ typeId }).get({ query: {} }));
  if (data.typeId !== typeId || !Array.isArray(data.definition.properties) || !data.properties)
    throw new AgentError('Current Type unavailable. Repeat subject_types.');
  return {
    ...data,
    definition: data.definition as TypeDefinition,
    properties: data.properties as Release['properties'],
  };
}

export function subjectRole(type: string) {
  switch (type) {
    case 'schema:Book':
      return { kind: 'work', editions: { property: 'schema:exampleOfWork', direction: 'inverse' } };
    case 'bf:Instance':
      return { kind: 'edition', work: { property: 'schema:exampleOfWork', direction: 'forward' } };
    case 'schema:VideoGame':
    case 'wd:Q209163':
      return { kind: 'work', releases: { property: 'schema:exampleOfWork', direction: 'inverse' } };
    case 'wd:Q20631656':
      return { kind: 'release', works: { property: 'schema:exampleOfWork', direction: 'forward' } };
    case 'schema:SoftwareApplication':
      return { kind: 'application', releases: { property: 'rezics:releaseOfSoftware', direction: 'inverse' } };
    case 'rezics:SoftwareRelease':
      return { kind: 'release', application: { property: 'rezics:releaseOfSoftware', direction: 'forward' } };
    case 'schema:Chapter':
      return { kind: 'chapter', placements: { property: 'rezics:chapter', direction: 'inverse' } };
    default:
      return { kind: 'subject' };
  }
}

export function propertyMeaning(type: string, property: string, field: PropertyDefinition) {
  const relation = field.relation;
  return {
    description: field.descriptions && pickText(field.descriptions, 'en').text,
    targets: field.targets && effectiveRelationTargets(type, property, field.targets),
    slot: relationHasTargetSlot(property, relation, type)
      ? { kind: 'target', keyQualifier: relation?.slotKey ?? null }
      : { kind: 'property' },
    ...(relation && {
      relationship: {
        group: relation.group,
        inverse: relation.inverse ?? null,
        inverseLabel: relation.inverseLabels && pickText(relation.inverseLabels, 'en').text,
        order: relation.order,
        filter: relation.filter,
        symmetric: !!relation.symmetric,
      },
    }),
  };
}

export function evidence(statement: Statement, subjectId: string, context: string, selection?: 'inherit' | 'replace') {
  const { value, property, rezics } = statement;
  return {
    ...statementPreview(statement),
    meaning: value.type === 'somevalue' ? 'unknown' : value.type === 'novalue' ? 'no_value' : 'recorded',
    attribution: {
      subjectId,
      context,
      selection,
      record: rezics ? 'revision' : 'unavailable',
      citations: 'unverified',
    },
    ...(rezics && { history: { tool: 'subject_revision', input: { subjectId, revision: rezics.revision } } }),
    ...(property.id === 'rezics:chapter' &&
      value.type === 'value' && {
        placement: { holder: subjectId, statement: statement.id, chapter: value.content },
      }),
  };
}

// A Context may suppress one target of a relation and still display others. Keep diagnostics property-wide.
export function fieldReading(data: SubjectRead, propertyId: string, language: string) {
  const { subject } = data;
  const { id: subjectId, context, revision, type, release } = subject;
  const input = { subjectId, context, revision, language, propertyId };
  const rows = subject.statements[propertyId] ?? [];
  if (rows.some((row) => row.property.id !== propertyId)) throw new AgentError('Unexpected Subject property.');
  const resolution: unknown = subject.resolution?.[propertyId];
  const shown = rows.filter(publicRelatedWorkStatement);
  const window = shown.slice(0, relationLimit);
  return {
    ...input,
    type,
    release,
    role: subjectRole(type),
    label: pickText(subject.labels, language),
    scope: 'preview',
    state: window.length ? 'observed' : rows.length ? 'omitted' : 'not_observed',
    ...(resolution === 'suppressed' || resolution === 'unresolved' ? { propertyResolution: resolution } : {}),
    statements: window.map((row) => evidence(row, subjectId, context, subject.statementSelections?.[row.id])),
    omitted: rows.length - window.length,
    definition: { tool: 'subject_describe', input: { typeId: type, propertyId } },
    inspect: { tool: 'subject_inspect', input },
  };
}

const side = t.Object({ subjectId: id, context: t.Optional(id), revision: inspectionFields.revision }, closed);
const release = t.String({ pattern: '^sha256:[0-9a-f]{64}$' });

export function subjectMeaningTools(context: AgentContext) {
  return [
    tool(
      'subject_definitions',
      'Read the active Definitions digest and head. Compare an optional expectedRelease from subject_describe. Keep historical evidence on its recorded release even if the active pin changed.',
      t.Object({ expectedRelease: t.Optional(release) }, closed),
      async ({ expectedRelease }) => {
        const { digest, head } = result(await context.kernel().definitions.get());
        if (!Value.Check(release, digest) || !Number.isSafeInteger(head) || head < 1)
          throw new AgentError('Active Definitions unavailable.');
        return { release: digest, head, state: !expectedRelease || digest === expectedRelease ? 'current' : 'changed' };
      },
      { access: 'read', operations: ['definitions.read'] },
    ),
    tool(
      'subject_type_frame',
      'Identify the localized Type of a search or graph result. This is a display label and optional schema mapping. Use subject_describe for admitted fields and constraints.',
      t.Object({ typeId: curie, locale: t.Optional(t.Enum(UI_LOCALES)) }, closed),
      async ({ typeId, locale = 'en' }) => {
        const frame = parseTypeDirectoryFrame(
          result(
            await context.kernel().definitionTypes({ typeId }).frame.get({
              query: { locale },
            }),
          ),
          typeId,
        );
        if (!frame) throw new AgentError('Exact Type frame unavailable.');
        return {
          ...frame,
          role: subjectRole(typeId),
          describe: context.toolsFor('definition_types.read').includes('subject_describe')
            ? { tool: 'subject_describe', input: { typeId } }
            : null,
        };
      },
      { access: 'read', operations: ['definition_types.read_frame'] },
    ),
    tool(
      'subject_relation_meaning',
      'Resolve one direction, inverse name and qualifier meanings in the exact Definitions release from a statement or Subject. Use its property for the indicated reader. Unsupported and unavailable are distinct.',
      t.Object(
        {
          typeId: curie,
          propertyId: curie,
          release,
          direction: t.Union([t.Literal('forward'), t.Literal('inverse')]),
          viaQualifier: t.Optional(curie),
        },
        closed,
      ),
      async ({ typeId, propertyId, direction, release, viaQualifier }) => {
        if (viaQualifier && direction !== 'inverse') throw new AgentError('Use viaQualifier on an inverse reading.');
        const data = result(await context.kernel().definitions.releases({ digest: release }).get());
        if (data.digest !== release || !data.release?.types || !data.release.properties)
          return { state: 'unavailable', reason: 'stale-release', release, property: propertyId, direction };
        const definitions = data.release as Release;
        const resolver = createReleasedRelationDirectionResolver(definitions, release);
        const resolved = resolver.resolve(typeId, propertyId, direction, viaQualifier ? { viaQualifier } : {});
        if (resolved.state !== 'admitted') return resolved;
        const field = definitions.properties[resolved.property]!;
        const forward = direction === 'forward';
        const reader = forward
          ? isProjectedRelation(resolved.property, field.relation)
            ? { tool: 'subject_inspect', relation: resolved.property }
            : { tool: 'subject_inspect', propertyId: resolved.property }
          : !viaQualifier
            ? { tool: 'subject_links', propertyId: resolved.property }
            : null;
        return {
          ...resolved,
          label: pickText(field.labels, 'en').text,
          ...propertyMeaning(typeId, resolved.property, field),
          reader,
        };
      },
      { access: 'read', operations: ['definitions.read_release'] },
    ),
    tool(
      'subject_compare',
      'Contrast the same property on two exact Subjects or in two Contexts. Compare statement IDs, ranks, grouped citations and releases. Omission or an empty preview cannot establish absence. Follow each relation separately.',
      t.Object({ left: side, right: side, propertyId: curie, language: t.Optional(language) }, closed),
      async ({ left, right, propertyId, language = 'en' }) => {
        const read = async (selection: typeof left) => {
          const { first } = await observeSubject(context.kernel(), {
            ...selection,
            context: selection.context ?? PAGE_GLOBAL_CONTEXT,
            language,
          });
          return fieldReading(first, propertyId, language);
        };
        const [a, b] = await Promise.all([read(left), read(right)]);
        if (a.subjectId === b.subjectId && (a.revision !== b.revision || a.type !== b.type)) throw staleSubject();
        return {
          left: a,
          right: b,
          sameSubject: a.subjectId === b.subjectId,
          sameContext: a.context === b.context,
          sharedStatements:
            a.subjectId !== b.subjectId
              ? []
              : a.statements
                  .filter(
                    (row) =>
                      row.rezics &&
                      b.statements.some(
                        (other) =>
                          row.id === other.id &&
                          row.rezics?.revision === other.rezics?.revision &&
                          row.rezics?.release === other.rezics?.release,
                      ),
                  )
                  .map((row) => row.id),
        };
      },
      { access: 'read', operations: ['subject.get'] },
    ),
  ];
}
