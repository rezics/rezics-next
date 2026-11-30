import type { CompositionDocument, PageReadPlan } from '@rezics/composition';
import type { CoverRatio } from '@rezics/ui/cover';
import { m } from '../../paraglide/messages.js';
import type { PageMessages } from './data';
import type { Section } from './overview';
import { isRecord, type Sources } from './shared';
import type { ValueLabels } from './values';

export type PageReads = Record<
  string,
  { status: number; body: unknown; retryAt?: number; headers?: Record<string, string> }
>;
/** A Zone's `cover` appearance token chooses the frame shared by its rows. */
const tokenRatios: Record<string, CoverRatio> = {
  portrait: '5:7',
  square: '1:1',
  landscape: '4:3',
};

export function pageCoverRatio(composition: CompositionDocument) {
  const appearance = isRecord(composition.root.props.appearance) ? composition.root.props.appearance : {};
  const token =
    typeof appearance.cover === 'string' && Object.hasOwn(tokenRatios, appearance.cover) ? appearance.cover : '';
  return token ? tokenRatios[token] : undefined;
}

export function pageValueLabels(resolved: Required<PageMessages>, locale: string): ValueLabels {
  return {
    spoilerShow: resolved.spoilerShow,
    spoilerHide: m.subject_spoiler_hide({}, { locale: locale as never }),
    documentSpoiler: resolved.documentSpoiler,
    cover: {
      withheld: resolved.coverWithheld,
      reveal: resolved.coverReveal,
      credit: resolved.coverCredit,
      via: resolved.coverVia,
    },
  };
}

export function pageReadSections(
  plan: PageReadPlan,
  reads: PageReads,
  sourcesFor?: (key: string) => Sources | undefined,
) {
  const sections = new Map<string, Section>();
  for (const [id, key] of Object.entries(plan.nodes)) {
    const planned = plan.reads[key];
    const result = Object.hasOwn(reads, key) ? reads[key] : undefined;
    if (!planned) continue;
    const sources = sourcesFor?.(key);
    sections.set(
      id,
      result?.status === 200 && isRecord(result.body)
        ? {
            ok: true,
            read: planned,
            body: result.body,
            ...(sources ? { sources } : {}),
          }
        : {
            ok: false,
            status: result?.status,
            ...(isRecord(result?.body) && typeof result.body.code === 'string' ? { code: result.body.code } : {}),
            ...(result?.headers?.['retry-after'] ? { retryAfter: result.headers['retry-after'] } : {}),
            ...(result?.retryAt !== undefined ? { retryAt: result.retryAt } : {}),
          },
    );
  }
  return sections;
}
