import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { consolidationTools } from './library-label-consolidation.ts';
import { membershipTools } from './library-label-membership.ts';
import {
  deletionRevision,
  identity,
  labelList,
  labelName,
  labelQuery,
  namedLabel,
  purpose,
  readLabels,
} from './library-label-record.ts';
import { confirmed, readBack, revision, uncertain } from './library-requests.ts';
import { closed, command, id, result, tool, type AgentContext, type AgentTool } from './runtime.ts';

const name = t.String({ minLength: 1, maxLength: 1000 });
const addressed = { ...confirmed, labelId: id, revision };

function verify(context: AgentContext, receipt: Static<typeof identity>, name: string) {
  return readBack(
    receipt,
    async () => {
      const current = await namedLabel(context, name);
      return current?.id === receipt.id ? current : null;
    },
    (current) => current?.revision === receipt.revision,
  );
}

function wholeLabelTools(context: AgentContext): AgentTool[] {
  if (context.paired) return [];
  const endpoint = (labelId: string) => context.kernel().libraryLabels({ id: labelId });
  return [
    tool(
      'library_label_delete',
      'Account token only. Confirm moving this entire private label to Trash at the reviewed revision. All its assignments become inactive, including unselected ones. To detach one Subject use library_label_unassign.',
      t.Object({ ...addressed, allAssignmentsConfirmed: t.Literal(true) }, closed),
      async ({ labelId, revision, key }) => {
        const response = await endpoint(labelId).delete(undefined, { query: { revision }, ...command(key) });
        if (result(response).deleted !== true || response.status !== 200) uncertain();
        const deleted = deletionRevision(response.response.headers, 'Library-Label-Revision', revision);
        return { receipt: { labelId, revision: deleted } };
      },
      { access: 'discard', operations: ['library_label.delete'] },
    ),
    tool(
      'library_label_restore',
      'Account token only. Confirm restoring the exact label from Trash with its deletion receipt and a fresh key. Only still-valid assignments return. Check the label and assignments separately.',
      t.Object(addressed, closed),
      async ({ labelId, revision, key }) => {
        const response = await endpoint(labelId).$restore.post({ revision }, command(key));
        const { label } = result(response);
        if (
          response.status !== 200 ||
          !Value.Check(identity, label) ||
          label.id !== labelId ||
          label.revision !== revision + 1
        )
          uncertain();
        return { receipt: label };
      },
      { access: 'draft', operations: ['library_label.restore'] },
      'replace',
    ),
  ];
}

export function labelTools(context: AgentContext): AgentTool[] {
  return [
    tool(
      'library_labels',
      'Find private label IDs, names and revisions. Use q for a literal case-sensitive prefix and next as cursor, or purpose:wishlist alone to find the designated wish list.',
      labelQuery,
      (query) => readLabels(context, query),
      { access: 'private', operations: [labelList] },
    ),
    tool(
      'library_label_create',
      'Confirm a new private label without any assignments. Only specify purpose:wishlist when the owner wants to designate this label permanently for wishes. Never adopt a name match on conflict.',
      t.Object({ ...confirmed, name, purpose }, closed),
      async ({ name, purpose, key }) => {
        const display = labelName(name);
        const response = await context.kernel().libraryLabels.post({ name, ...(purpose && { purpose }) }, command(key));
        const { label } = result(response);
        if (response.status !== 201 || !Value.Check(identity, label) || label.revision !== 1) uncertain();
        return verify(context, label, display);
      },
      { access: 'draft', operations: [labelList, 'library_label.create'] },
    ),
    tool(
      'library_label_rename',
      'Confirm a new name for one private label at its catalogue revision. Assignments and rules keep the label ID. A conflict needs a fresh review.',
      t.Object({ ...addressed, name }, closed),
      async ({ labelId, name, revision, key }) => {
        const display = labelName(name);
        const response = await context.kernel().libraryLabels({ id: labelId }).patch({ name, revision }, command(key));
        const { label } = result(response);
        if (
          response.status !== 200 ||
          !Value.Check(identity, label) ||
          label.id !== labelId ||
          (label.revision !== revision && label.revision !== revision + 1)
        )
          uncertain();
        return verify(context, label, display);
      },
      { access: 'draft', operations: [labelList, 'library_label.rename'] },
      'replace',
    ),
    ...wholeLabelTools(context),
    ...membershipTools(context),
    ...consolidationTools(context),
  ];
}
