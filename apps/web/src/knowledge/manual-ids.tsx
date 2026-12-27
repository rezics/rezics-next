import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
export function ManualIds({ value }: { value: { notebookId: string; documentId: string; revisionId: string } }) {
  return (
    <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
      {[
        [m.knowledge_private_notebook_id(), value.notebookId],
        [m.knowledge_private_document_id(), value.documentId],
        [m.knowledge_private_revision(), value.revisionId],
      ].map(([label, id]) => (
        <span key={id} className="inline-flex items-center gap-1">
          {label}
          <ResourceIdentifier label={label!} value={id!} />
        </span>
      ))}
    </div>
  );
}
