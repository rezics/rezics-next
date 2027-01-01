import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { TemplateDetail } from '@rezics/document/template-library';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { detailHref } from './address';
import { readTemplate, TemplateError } from './api';
import { TemplateInfo, visibilityNames } from './common';
import { ReadFailure, templateReads, useTemplateVisit } from './visit';

export function changedTemplate(reason: unknown) {
  return reason instanceof TemplateError && reason.status === 409 && reason.code !== 'template_read_only';
}

export function useTemplateComparison(id: string, basis: string) {
  const visit = useTemplateVisit();
  return useQuery({
    queryKey: [...templateReads, visit.key, 'compare', id, basis],
    queryFn: async ({ signal }) => {
      await nextVisibleRead(signal);
      if (!visit.current()) throw new TemplateError(401);
      return readTemplate({ id }, signal);
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Keep the editor and its original optimistic token separate from the comparison. */
export function CurrentVersion({
  source,
  save,
}: {
  source: TemplateDetail;
  save?: (current: TemplateDetail) => ReactNode;
}) {
  const visit = useTemplateVisit();
  const panel = useRef<HTMLElement>(null);
  const query = useTemplateComparison(source.id, 'editor:' + source.version);
  useLayoutEffect(() => {
    const node = panel.current;
    if (node && document.activeElement === document.body) {
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: 'nearest' });
    }
  }, []);
  const next = query.data;
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="grid min-w-0 scroll-my-20 gap-2 border-t pt-3 text-sm wrap-anywhere"
      aria-label={m.tpl_gallery_latest()}
    >
      <p role="alert" className="text-destructive">
        {m.tpl_gallery_conflict()}
      </p>
      {query.isError ? (
        <ReadFailure error={query.error} retry={() => void query.refetch()} />
      ) : !next || query.isFetching ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : next.id !== source.id ||
        next.realmId !== source.realmId ||
        next.ownerId !== source.ownerId ||
        (!next.editable && (next.retired || next.published !== next.revision)) ? (
        <p role="status">{m.tpl_gallery_missing()}</p>
      ) : (
        <>
          <p className="font-semibold" lang={next.language}>
            {next.title}
          </p>
          <TemplateInfo card={next} compact />
          {next.published && next.revision !== next.published ? (
            <p>
              {visibilityNames()[next.visibility]} · {m.tpl_gallery_revision({ revision: next.published })}
            </p>
          ) : null}
          {next.description && !next.definition.fields.some((field) => field.label === next.description) && (
            <p lang={next.language} className="whitespace-pre-wrap">
              {next.description}
            </p>
          )}
          {next.definition.fields.length ? (
            <ul className="max-h-32 list-disc overflow-auto ps-5" lang={next.language}>
              {next.definition.fields.map((field) => (
                <li key={field.key}>{field.label}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <a
              href={detailHref(getLocale(), next.id, next.revision)}
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.tpl_gallery_latest()} · {m.tpl_gallery_revision({ revision: next.revision })}
            </a>
            {save &&
            visit.writable &&
            next.editable &&
            !next.retired &&
            next.kind === source.kind &&
            visit.capabilities.kinds.includes(next.kind) &&
            next.visibility === source.visibility &&
            next.version > source.version &&
            next.revision === next.latest
              ? save(next)
              : null}
          </div>
        </>
      )}
    </section>
  );
}
