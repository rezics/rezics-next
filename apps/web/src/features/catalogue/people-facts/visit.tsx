import { ResourceDetails } from '../../../resource-details';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { browserObservation } from '../../../session';
import { ResourceIdentifier } from '../../../resource-identifier';
import { m } from '../../../paraglide/messages.js';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { ReadingOverviewContext, SubjectDetailContext } from '../../pages/reading-overview';
import { PeopleNamesEntry } from '../people-names/entry';
import { ProfileDetails } from '../../pages/shared';
import type { PersonStatement } from '../person-reader/model';
import type { ProfileReading } from '../person-reader/contract';
import { ValueExplanationSession } from '../value-explanation-session';
import type { ValueRead } from '../value-explanation';
import { admitFacts, factAddress, factFieldAnchor, sameFactReading, type FactProjection } from './model';

export const factControl = cn(
  buttonVariants({ variant: 'link' }),
  'ui-control justify-start px-0 text-start',
  'underline',
);
type Visit = { statement: PersonStatement; source: HTMLAnchorElement; field: string };
type Facts = {
  sources: boolean;
  setSources: (open: boolean) => void;
  projection: FactProjection | undefined;
  expanded: ReadonlySet<string>;
  inspecting: boolean;
  inspectable: boolean;
  toggle: (field: string) => void;
  inspect: (visit: Visit) => void;
  conceal: (statement: PersonStatement) => void;
  stale: ReadonlySet<string>;
};
const Context = createContext<Facts | null>(null);
const unavailable: ValueRead = { kind: 'unavailable' };
export const useFactVisit = () => useContext(Context);

/** The Details control precedes all facts whose source controls it reveals. */
export function ProfileFactDetails({
  primary,
  children,
  reading,
}: {
  primary: ReactNode;
  children: ReactNode;
  reading: ProfileReading;
}) {
  const visit = useFactVisit();
  const lead = useContext(SubjectDetailContext);
  const details = (
    <ProfileDetails locale={reading.locale} onOpenChange={visit?.setSources}>
      {children}
    </ProfileDetails>
  );
  return (
    <>
      {lead && details}
      {primary}
      <div className="min-w-0 border-t border-border" data-slot="profile-names">
        <PeopleNamesEntry reading={reading} />
      </div>
      {!lead && details}
    </>
  );
}

type FactsProps = { reading: ProfileReading; fields: readonly string[]; children: ReactNode };

/** One local visit and one explanation; no per-row readers or candidate caches. */
export function PeopleFacts(props: FactsProps) {
  const client = useContext(QueryClientContext);
  return client ? <ObservedFacts {...props} client={client} /> : <FactsReading {...props} inspectable={false} />;
}

/** Establish the existing shared browser observation before explicit inspection, without a request. */
function ObservedFacts({ client, ...props }: FactsProps & { client: QueryClient }) {
  const observation = browserObservation(client);
  const snapshot = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  return <FactsReading {...props} inspectable={snapshot.state === 'signed-in' || snapshot.state === 'signed-out'} />;
}

function FactsReading({ reading, fields, children, inspectable }: FactsProps & { inspectable: boolean }) {
  const source = useMemo(() => ({}), [reading.public, reading.release, reading.documents]);
  const lifetime = useSubjectCommunityReading({
    source,
    reader: null,
    spoiler: reading.reader?.spoilerLevel,
    suitability: reading.reader?.suitability,
    descriptor: JSON.stringify([
      reading.public.subject.id,
      reading.public.subject.context,
      reading.selection,
      reading.locale,
    ]),
  });
  return (
    <FactVisit
      key={lifetime.key}
      reading={reading}
      fields={fields}
      current={lifetime.isCurrent}
      available={lifetime.available}
      inspectable={inspectable}
    >
      {children}
    </FactVisit>
  );
}

function FactVisit({
  reading,
  fields,
  children,
  current,
  available,
  inspectable,
}: {
  reading: ProfileReading;
  fields: readonly string[];
  children: ReactNode;
  current: () => boolean;
  available: boolean;
  inspectable: boolean;
}) {
  const ids = JSON.stringify(fields);
  const projection = useMemo(
    () => admitFacts(reading, fields),
    [reading.public, reading.release, reading.documents, reading.locale, ids],
  );
  const page = useContext(SubjectDetailContext);
  const [showSources, setShowSources] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [visit, setVisit] = useState<Visit>();
  const [stale, setStale] = useState<ReadonlySet<string>>(new Set());
  const [changed, setChanged] = useState(false);
  const region = useRef<HTMLElement>(null);
  const activeVisit = useRef(visit);
  activeVisit.current = visit;
  const o = { locale: reading.locale as never };
  useLayoutEffect(() => {
    if (visit && current()) region.current?.focus();
  }, [visit]);
  function close() {
    if (!current() || !visit) return;
    const origin = visit.source;
    const field = origin.ownerDocument.getElementById(factFieldAnchor(visit.field));
    setVisit(undefined);
    const surviving = origin.isConnected && !origin.closest('[hidden], [inert]');
    if (!surviving) setChanged(true);
    const target = surviving ? origin : field;
    if (target) {
      // A native inspection can outlive a collapsed secondary profile section.
      for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (ancestor.tagName === 'DETAILS') (ancestor as HTMLDetailsElement).open = true;
      }
      target.focus();
    }
  }
  const address = visit && factAddress(reading, visit.statement);
  return (
    <Context.Provider
      value={{
        sources: !page || showSources || !!visit,
        setSources(open) {
          if (page && current()) {
            if (!open && !visit) setExpanded(new Set());
            setShowSources(open);
          }
        },
        projection: available ? projection : undefined,
        expanded,
        inspecting: !!visit,
        inspectable,
        toggle(field) {
          if (!current() || visit) return;
          setExpanded((fields) => {
            const next = new Set(fields);
            if (!next.delete(field)) next.add(field);
            return next;
          });
        },
        inspect(next) {
          if (current() && inspectable && projection && !stale.has(next.statement.id)) {
            setChanged(false);
            setVisit(next);
          }
        },
        conceal(statement) {
          if (!current() || activeVisit.current?.statement !== statement) return;
          activeVisit.current = undefined;
          setVisit(undefined);
        },
        stale,
      }}
    >
      <ReadingOverviewContext.Provider value={page}>{children}</ReadingOverviewContext.Provider>
      {changed && <p role="status">{m.people_facts_changed({}, o)}</p>}
      {visit && address && available && (
        <section
          ref={region}
          tabIndex={-1}
          aria-label={m.value_why({}, o)}
          data-slot="people-fact-visit"
          className="min-w-0 scroll-mt-24 space-y-4 border-t border-border pt-3 focus-visible:outline-2 focus-visible:outline-ring"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
        >
          <Button variant="outline" type="button" className="ui-control justify-start py-1 text-start" onClick={close}>
            {m.people_facts_return({}, o)}
          </Button>
          <ValueExplanationSession
            id={address.address.id}
            address={address.address}
            locale={reading.locale}
            episode={unavailable}
            embedded
            link={reading.link}
            onRead={(result) => {
              if (!current() || activeVisit.current !== visit) return;
              // A denied inspection alone does not withdraw the already disclosed profile fact.
              if (
                result.kind === 'missing' ||
                (result.kind === 'ready' && !sameFactReading(reading, visit.statement, result.page))
              )
                setStale((old) => new Set([...old, visit.statement.id]));
            }}
          />
          <p className="text-sm text-muted-foreground">{m.people_facts_route_return({}, o)}</p>
          <a
            className={factControl}
            href={`#${factFieldAnchor(visit.field)}`}
            onClick={(event) => {
              event.preventDefault();
              close();
            }}
          >
            {m.people_facts_return({}, o)}
          </a>
        </section>
      )}
    </Context.Provider>
  );
}

/** Only a disclosed assertion can open an inspection. */
export function FactInspectionEntry({ statement, reading }: { statement: PersonStatement; reading: ProfileReading }) {
  const visit = useFactVisit();
  const address = factAddress(reading, statement);
  const o = { locale: reading.locale as never };
  if (!address) return <p role="status">{m.value_invalid({}, o)}</p>;
  return (
    <>
      <a
        className={factControl}
        href={address.href}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            event.shiftKey ||
            !visit?.projection ||
            !visit.inspectable
          )
            return;
          event.preventDefault();
          visit.inspect({ statement, source: event.currentTarget, field: statement.property.id });
        }}
      >
        {m.value_why({}, o)}
      </a>
      <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={reading.locale}>
        <ResourceIdentifier full value={statement.id} label={m.catalogue_statement_id({}, o)} locale={reading.locale} />
      </ResourceDetails>
    </>
  );
}
