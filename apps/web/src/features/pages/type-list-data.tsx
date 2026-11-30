import {
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageContinuation,
  type SelectedContext,
} from '@rezics/composition';
import type { ReactNode } from 'react';
import { defaultReader } from '../../subject/reader';
import { SubjectArtworkBoundary } from '../catalogue/subject-artwork/view';
import { pageCoverRatio, pageReadSections, pageValueLabels, type PageReads } from './page-read-sections';
import { PlainLink, type PageLink } from './shared';
import type { PageDocument } from './render';
import { subjectPageMessages } from './route-support';
import { TypeListContext } from './type-list';
import type { TypeListTarget } from './type-list-model';

/** A list-only composition reads the native plan and carries the same cover disclosure and navigation as a mixed page. */
export function TypeListData({
  page,
  locale,
  target,
  full,
  cursor,
  link = PlainLink,
  children,
}: {
  page: {
    subject?: string | null;
    document: PageDocument;
    reads: PageReads;
    context?: SelectedContext | undefined;
    continuation?: PageContinuation | undefined;
    account?: { id: string; handle: string } | null | undefined;
  };
  locale: string;
  target: TypeListTarget;
  full?: string;
  cursor?: string | undefined;
  link?: PageLink;
  children: ReactNode;
}) {
  const document = page.document as CompositionDocument;
  const subject = page.subject ?? null;
  const plan = planReads(platformRegistry, document, {
    subject,
    account: page.account ?? null,
    ...(page.context ? { context: page.context } : {}),
    ...(page.continuation ? { continuation: page.continuation } : {}),
  });
  const messages = subjectPageMessages(locale);
  const ratio = pageCoverRatio(document);
  const rows = {
    locale,
    subject,
    link,
    reader: defaultReader,
    labels: pageValueLabels(messages, locale),
    unlabelled: messages.unlabelled,
    spoilerShow: messages.spoilerShow,
    sections: pageReadSections(plan, page.reads),
    ...(ratio ? { ratio } : {}),
    ...(page.context ? { context: page.context } : {}),
  };
  return (
    <SubjectArtworkBoundary
      source={page.reads}
      identity={JSON.stringify([subject, target, page.context, page.continuation, locale, full, cursor])}
      label={messages.unlabelled}
    >
      <TypeListContext.Provider
        value={{ rows, target, ...(full ? { full } : {}), ...(cursor !== undefined ? { cursor } : {}) }}
      >
        {children}
      </TypeListContext.Provider>
    </SubjectArtworkBoundary>
  );
}
