import { useEffect, useState } from 'react';
import { readBookSubjects, bookSubjectPageSize } from '../books/book-subjects-read';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { subjectHref } from './subject-href';

export type Labels = ReadonlyMap<string, string>;

/** A search with missing applied labels may read one public page, even with many conditions. */
export function useSubjectLabelPage(ids: readonly string[], owner: string): Labels {
  return useSubjectLabels([...new Set(ids)].slice(0, bookSubjectPageSize), owner);
}

export function useSubjectLabels(ids: string[], owner?: string): Labels {
  const locale = getLocale();
  const signature = ids.join(',');
  const identity = JSON.stringify([locale, owner, signature]);
  const [labels, setLabels] = useState<{ identity: string; values: Labels }>();
  useEffect(() => {
    if (!signature) return;
    const controller = new AbortController();
    const requested = signature.split(',');
    void (async () => {
      const values = new Map<string, string>();
      for (let start = 0; start < requested.length; start += bookSubjectPageSize) {
        const rows = await readBookSubjects({
          data: { locale, subjectIds: requested.slice(start, start + bookSubjectPageSize) },
          signal: controller.signal,
        }).catch(() => []);
        if (controller.signal.aborted) return;
        for (const { id, label } of rows) values.set(id, label);
        setLabels({ identity, values: new Map(values) });
      }
    })();
    return () => controller.abort();
  }, [identity, signature, locale]);
  return labels?.identity === identity ? labels.values : new Map();
}

export function SubjectLink({ id, labels, fallback }: { id: string; labels: Labels; fallback?: string }) {
  const named = labels.get(id)?.trim();
  const label = named && named !== id ? named : undefined;
  const locale = getLocale();
  const href = label ? subjectHref({ id, label }, locale).href : '/' + locale + '/subjects/' + encodeURIComponent(id);
  return (
    <>
      <a
        href={href}
        className="ui-touch-target inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        {label ?? fallback ?? m.subject_value_unlabelled()}
      </a>
      {!label && !fallback && <ResourceIdentifier value={id} label={m.subject_value_unlabelled()} />}
    </>
  );
}
