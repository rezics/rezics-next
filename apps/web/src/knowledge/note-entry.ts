import { useOperationAdmission } from '../kernel/exposure';

/** The destination can use an existing notebook even when the writer cannot create one. */
export function usePrivateNoteEntry() {
  const create = useOperationAdmission('knowledge_notebook.create');
  const list = useOperationAdmission('knowledge_notebook.owned_list');
  const outline = useOperationAdmission('knowledge_notebook.outline');
  const write = useOperationAdmission('knowledge_document.create');
  const read = useOperationAdmission('knowledge_document.private_read');
  return (
    write === 'available' &&
    read === 'available' &&
    (create === 'available' || (list === 'available' && outline === 'available'))
  );
}
