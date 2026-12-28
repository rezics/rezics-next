import type { CoverRatio } from '@rezics/ui/cover';
import { createContext, useContext, type ReactNode } from 'react';
import { PlainLink, type PageLink, type OverviewSources as Sources } from './shared';

export type CoreMessages = {
  unknown: string;
  none: string;
  unlabelled: string;
  sources: string;
  aliases: string;
  search: string;
};
export type SubjectMessages = {
  cover: string;
  coverCredit: string;
  coverReveal: string;
  coverWithheld: string;
  coverVia: string;
  details: string;
  documentSpoiler: string;
  licence: string;
  source: string;
  spoilerShow: string;
};
/** The subject page's own strings are optional so that a host that has none yet still renders the page. */
export type PageMessages = CoreMessages & Partial<SubjectMessages>;
export const subjectMessages: SubjectMessages = {
  cover: 'Cover',
  coverCredit: 'Cover credit',
  coverReveal: 'Show cover',
  coverWithheld: 'Sensitive cover',
  coverVia: 'via',
  details: 'Details',
  documentSpoiler: 'Reveal spoiler',
  licence: 'Licence',
  source: 'Source',
  spoilerShow: 'Show spoilers',
};

export type PreparedRead = {
  header?: ReactNode;
  groups?: Map<string, ReactNode>;
  more?: ReactNode[];
  encyclopedia?: ReactNode;
  /** The subject's tags, as chips; a tag above the reader's spoiler level waits behind a reveal. */
  tags?: ReactNode;
  sources?: Sources;
};

export const PageContext = createContext<{
  locale: string;
  messages: PageMessages;
  nodes: Map<string, PreparedRead>;
  ratio?: CoverRatio;
  subject: string | null;
  /** Whether the page shows the account's own presentation as its header. */
  agentHeader: boolean;
  sources: Sources | null;
  link: PageLink;
}>({
  locale: 'en',
  messages: {
    unknown: '',
    none: '',
    unlabelled: '',
    sources: '',
    aliases: '',
    search: '',
    ...subjectMessages,
  },
  nodes: new Map(),
  subject: null,
  agentHeader: false,
  sources: null,
  link: PlainLink,
});

export function usePageLocale(): string {
  return useContext(PageContext).locale;
}

/** Layout-only editor previews use the selected language without acquiring page data or read authority. */
export function PageLocaleProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const context = useContext(PageContext);
  return <PageContext.Provider value={{ ...context, locale }}>{children}</PageContext.Provider>;
}

export function usePageMessages(): PageMessages {
  return useContext(PageContext).messages;
}
