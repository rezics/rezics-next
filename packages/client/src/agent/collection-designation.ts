import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import {
  CollectionDesignationChangeSchema,
  CollectionDesignationSchema,
} from '@rezics/operations/collection-designation';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const target = { source: t.Union([t.Literal('collections'), t.Literal('subjects')]), id };

function readback(response: { status: number; data: unknown }) {
  const data = result(response);
  if (response.status !== 200 || !Value.Check(CollectionDesignationSchema, data))
    throw new AgentError('Invalid designation response. Read the current state before proceeding.');
  return data;
}

export function collectionDesignationTools(context: AgentContext) {
  const endpoint = (source: 'collections' | 'subjects', id: string) =>
    source === 'collections'
      ? context.kernel().collections({ collectionId: id }).designation
      : context.kernel().subjects({ id }).designation;
  return [
    tool(
      'collection_designation_get',
      'Read the current official designation for one public list. Use collections for curated lists and subjects for catalogue lists. Report the issuer and purpose together. The claim covers only this list.',
      t.Object(target, closed),
      async ({ source, id }) => readback(await endpoint(source, id).get()),
      { access: 'private', operations: ['collection_designation.get', 'subject_designation.get'] },
    ),
    tool(
      'collection_designation_put',
      'After confirmation, set or withdraw the public designation. Require canManage, both revisions from collection_designation_get and one returned purpose or null to withdraw. The server determines the issuer. Retry uncertain writes with the same key and payload.',
      t.Object({ ...target, change: CollectionDesignationChangeSchema, key: id, confirmed: t.Literal(true) }, closed),
      async ({ source, id, change, key }) => readback(await endpoint(source, id).put(change, command(key))),
      { access: 'publish', operations: ['collection_designation.put', 'subject_designation.put'] },
      'replace',
    ),
  ];
}
