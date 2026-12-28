import type { DocumentSnapshot } from '@rezics/document';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { SignInPrompt } from '../../threads/write-prompts';
import { OverviewContext } from './overview-context';
import { RealmReading, RealmSynopsisSource } from './realm-reading';
import { SynopsisFootnoteProvider } from './synopsis-footnotes';
import type { OverviewValue } from './overview';
import { linkClass, linkColor, type PageLink, type Stmt } from './shared';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import { synopsisVisitHref } from './subject-summary-reading/visit';

type Selection = { content: ReactNode; statement?: Stmt; document?: DocumentSnapshot };
type Published = { owner: OverviewValue; selection: Selection };
const Publish = createContext<((reading: Published | undefined) => void) | null>(null);
const Selected = createContext<Selection | undefined>(undefined);
const hidden: Selection = { content: null };

type Actions = {
  advice: 'allowed' | 'sign-in' | 'denied' | 'unavailable';
  readingReturn: string | undefined;
  exactSourcesHref: string | undefined;
  authoredHref: string | undefined;
  onReturn: (() => void) | undefined;
};

/** Only a mounted, disclosed passage may supply the footer for this Overview read. */
export function SynopsisSourcesProvider({ children }: { children: ReactNode }) {
  const owner = useContext(OverviewContext);
  const [reading, publish] = useState<Published>();
  const selection = reading && reading.owner === owner ? reading.selection : owner?.hasSynopsis ? hidden : undefined;
  return (
    <Publish.Provider value={publish}>
      <Selected.Provider value={selection}>
        <SynopsisFootnoteProvider>{children}</SynopsisFootnoteProvider>
      </Selected.Provider>
    </Publish.Provider>
  );
}

export function SynopsisSources({
  subject,
  statement,
  document,
  actions,
}: {
  subject: string;
  statement: Stmt;
  document: DocumentSnapshot;
  actions: Actions | undefined;
}) {
  const owner = useContext(OverviewContext);
  const publish = useContext(Publish);
  useLayoutEffect(() => {
    if (!owner || owner.subject !== subject || !publish) return;
    const content = actions ? (
      <SynopsisActions key={statement.id} value={owner} subject={subject} statement={statement} actions={actions} />
    ) : null;
    publish({ owner, selection: { statement, document, content } });
    return () => publish(undefined);
  }, [owner, publish, subject, statement, document, actions]);
  return <RealmSynopsisSource id={subject} statement={statement} />;
}

export function useSynopsisSources() {
  return useContext(Selected);
}

/** Global's existing exact visit may carry one public shelf. Its byte budget and operands still apply. */
function exactFromShelf(href: string, shelf: string, locale: string) {
  const url = new URL(href, 'https://rezics.invalid');
  const via = url.searchParams.get('via');
  if (!via) return;
  url.searchParams.delete('via');
  return synopsisVisitHref(
    `${url.pathname}${url.search}${url.hash}`,
    withSubjectVisitReturn(via, shelf, locale),
    locale,
  );
}

function SynopsisActions({
  value,
  subject,
  statement,
  actions: { advice, readingReturn, exactSourcesHref, authoredHref, onReturn },
}: {
  value: OverviewValue;
  subject: string;
  statement: Stmt;
  actions: Actions;
}) {
  const options = { locale: value.locale as never };
  const currentReading = useContext(RealmReading);
  const selected = currentReading?.subject.id === subject ? currentReading : undefined;
  const exact = selected?.realm
    ? undefined
    : selected?.shelf && exactSourcesHref
      ? exactFromShelf(exactSourcesHref, selected.shelf, value.locale)
      : exactSourcesHref;
  const qualifiers = statement.qualifiers.filter(
    ({ property }) => property.id !== 'rezics:spoilerLevel' && property.id !== 'rezics:note',
  );
  const render = value.renderCandidateValue;
  const returnLink: PageLink = ({ href, ...props }) => (
    <value.link {...props} href={readingReturn ? withSubjectVisitReturn(href, readingReturn, value.locale) : href} />
  );
  const link = `${linkClass} ${linkColor} ui-touch-target hover:underline`;
  return (
    <div
      id="subject-summary-evidence"
      tabIndex={-1}
      className="scroll-mt-32 space-y-2 text-sm focus-visible:outline-2"
      ref={(node) => {
        // The original passage may mount before its footer on a fresh return.
        if (!node || !onReturn) return;
        onReturn();
        node.focus();
      }}
    >
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {exact && (
          <a className={link} href={exact}>
            {m.sources_selected_synopsis({}, options)}
          </a>
        )}
        {advice === 'allowed' && authoredHref ? (
          <a className={link} href={authoredHref}>
            {m.correction_title({}, options)}
          </a>
        ) : advice !== 'allowed' && readingReturn ? (
          <details className="w-full text-muted-foreground">
            <NativeDisclosureSummary className="w-full cursor-pointer hover:text-foreground">
              {m.correction_title({}, options)}
            </NativeDisclosureSummary>
            {advice === 'sign-in' ? (
              <SignInPrompt returnTo={readingReturn} label={m.account_sign_in({}, options)} compact />
            ) : (
              <p>
                {advice === 'denied'
                  ? m.subject_synopsis_advice_refused({}, options)
                  : m.subject_synopsis_advice_unavailable({}, options)}
              </p>
            )}
          </details>
        ) : null}
      </div>
      {qualifiers.length > 0 && render && (
        <dl className="min-w-0 space-y-2 text-muted-foreground">
          {qualifiers.map((part, index) => (
            <div key={index} className="grid min-w-0 gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <dt className="wrap-anywhere">{value.candidatePropertyLabel?.(part.property.id) ?? value.unlabelled}</dt>
              <dd className="min-w-0 wrap-anywhere">{render(part, subject, returnLink)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
