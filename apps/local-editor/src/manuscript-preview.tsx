import { fromMarkdown } from '@rezics/document';
import { DocumentBody } from '@rezics/editor/reader';
import { useDeferredValue, useMemo, type MouseEvent } from 'react';

function keepNavigationLocal(event: MouseEvent<HTMLElement>) {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest('a');
  if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault();
}

export function ManuscriptPreview({ source, visit }: { source: string; visit: number }) {
  const deferred = useDeferredValue(source);
  const document = useMemo(() => {
    try {
      return fromMarkdown(deferred.replace(/^\uFEFF/u, ''));
    } catch {
      return null;
    }
  }, [deferred]);
  return (
    <section
      className="preview"
      tabIndex={0}
      aria-label="Markdown preview"
      aria-busy={deferred !== source}
      onClick={keepNavigationLocal}
      onAuxClick={keepNavigationLocal}
      onContextMenu={keepNavigationLocal}
    >
      {document ? (
        <DocumentBody document={document} visitKey={String(visit)} />
      ) : (
        <p role="status">This Markdown could not be rendered. You can still edit and save its source.</p>
      )}
    </section>
  );
}
