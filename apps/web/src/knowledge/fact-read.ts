import type { KernelClient, SubjectRead } from '@rezics/client';
import { citedFactSelection, citedProposalChanged, type SelectedFact } from '@rezics/composition';
import { readSubjectRevisionDetail } from '../features/catalogue/subject-changes-detail';
import { explainSubjectSources, type SourceFact } from '../features/catalogue/subject-sources';

export type FactInspection =
  | { state: 'changed'; target: SelectedFact }
  | {
      state: 'fact';
      target: SelectedFact;
      title: string;
      field: string;
      fact: SourceFact;
      related: SubjectRead['related'];
    };

/** Read only with the anonymous client. A proposal explanation can establish a change, never supply the value. */
export async function inspectSelectedFact(
  client: KernelClient,
  target: SelectedFact,
  locale: string,
): Promise<FactInspection | { state: 'unavailable' }> {
  const unavailable = { state: 'unavailable' } as const;
  try {
    const response = await client.subjects({ id: target.subjectId }).get({
      query: { language: locale, includeViewerActions: false },
      fetch: { cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    });
    if (response.status !== 200 || response.error || !response.data || response.data.selectedSynopsis)
      return unavailable;
    const { subject, related } = response.data;
    const selection = citedFactSelection(subject, target);
    if (selection === 'unavailable') return unavailable;
    if (selection === 'changed') return { state: 'changed', target };
    if (selection === 'absent') {
      const detail = await readSubjectRevisionDetail(client, {
        id: target.subjectId,
        revision: target.revision,
        locale,
        session: new Headers(response.headers).get('rezics-session-token') ?? undefined,
      });
      if (
        detail.kind === 'ready' &&
        detail.detail.metadata &&
        detail.detail.summary.kind === 'candidate' &&
        citedProposalChanged(target, detail.detail.metadata, detail.detail.summary)
      )
        return { state: 'changed', target };
      return unavailable;
    }

    // Reuse Sources' display admission. Send only the selected value, its qualifiers and its own citations.
    const page = explainSubjectSources({ subject, related }, locale);
    const field = page.fields.find((field) => field.property === target.property);
    const fact = field?.facts.find((fact) => fact.statement === target.statementId);
    if (!field || !fact || fact.display) return unavailable;
    const labels: SubjectRead['related'] = {};
    for (const { property, value } of [
      fact.snak,
      ...fact.qualifiers.map((p) => p.snak),
      ...fact.citations.flat().map((p) => p.snak),
    ]) {
      if (property.data_type !== 'wikibase-item' || value.type !== 'value' || typeof value.content !== 'string')
        continue;
      const item = related[value.content];
      if (!item || item.redirect) return unavailable;
      labels[value.content] = { labels: item.labels };
    }
    const result = {
      state: 'fact',
      target,
      title: page.title.text,
      field: field.label.text,
      fact,
      related: labels,
    } as const;
    return new TextEncoder().encode(JSON.stringify(result)).byteLength <= 262144 ? result : unavailable;
  } catch {
    return unavailable;
  }
}
