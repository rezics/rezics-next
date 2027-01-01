import type { ClassificationWindow } from './subject-classification-window';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronDown } from 'lucide-react';
import { IdentifierDetail } from '../../resource-identifier';
import {
  ClassificationAnswer,
  classificationCountStatus,
  ClassificationFields,
  ConfirmClassificationWithdrawal,
} from '../../ratings/classification-ballot';
import { AssociationDetails } from '../../ratings/association-details';
import { OwnVotesDeparture, type OwnVotesDepartureRef } from '../../ratings/own-votes/departure';
import { ownClassificationsHref } from '../../ratings/own-classifications/link';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { typeExtends } from '@rezics/definitions/contract';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { ConceptMeaningDialog } from '../catalogue/source-concept-explorer/meaning';
import { ClassificationMeaning, type MeaningRead } from './subject-classification-meaning';
import { useClassificationBrowser } from './subject-classification-browser';
import { catalogueEntries } from '../catalogue/catalogue-entry';
import { valueExplanationHref } from '../catalogue/value-explanation-href';
import { bestRank, fieldLabel, pageText, type Stmt } from './shared';
import type { WorkTagReadingProps, WorkTagAssessment } from './semantic-render-port';
import { useClassificationAssessmentVisit, type ClassificationReader } from './subject-classification-assessment-live';
import {
  canEditClassification,
  type ClassificationAssessmentSnapshot,
} from './subject-classification-assessment-controller';
import { captureClassificationCommand, type ClassificationCommand } from './subject-classification-assessment-commands';
import {
  bindDisclosedClassificationAssociation,
  classificationAssociationKey,
  classificationProperty,
  publicAggregateProjection,
  sameClassificationAssociation,
  type ClassificationAggregate,
  type ClassificationAssociationIdentity,
  type ClassificationOwnOutcome,
  type DisclosedClassificationAssociation,
} from './subject-classification-assessment';

export const ClassificationReaderContext = createContext<
  | (ClassificationReader & {
      title?: string;
      fallback?: WorkTagReadingProps | undefined;
    })
  | null
>(null);

const actionClass =
  'ui-control text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
function localeOptions(locale: string) {
  return { locale: locales.find((item) => item === locale) ?? 'en' };
}

function ownStatusText(own: ClassificationOwnOutcome, locale: string, snapshot = false): string {
  const options = localeOptions(locale);
  if (own.kind === 'preparing') return m.subject_classification_assessment_preparing({}, options);
  if (own.kind === 'signed-out') return m.subject_classification_assessment_signed_out({}, options);
  if (own.kind === 'absent') return m.subject_classification_assessment_absent({}, options);
  if (own.kind === 'pending')
    return classificationCountStatus(own.value.hasBallot ? 'pending' : 'withdrawing', snapshot, options.locale);
  if (own.kind === 'denied' || own.kind === 'concealed') return m.subject_classification_assessment_denied({}, options);
  if (own.kind === 'unavailable') return m.subject_classification_assessment_unavailable({}, options);
  if (own.kind === 'conflict') return m.subject_classification_assessment_conflict({}, options);
  if (own.kind === 'stale') return m.subject_classification_assessment_stale({}, options);
  return '';
}

function AggregateResult({
  aggregate,
  locale,
}: {
  aggregate: ClassificationAssessmentSnapshot['aggregate'];
  locale: string;
}) {
  const options = localeOptions(locale);
  const number = (value: number, digits = 0) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  if (aggregate.kind === 'preparing' || aggregate.kind === 'denied' || aggregate.kind === 'concealed') return null;
  if (aggregate.kind === 'unavailable' || aggregate.kind === 'stale')
    return <p role="status">{m.subject_classification_assessment_community_unavailable({}, options)}</p>;
  const value = publicAggregateProjection(aggregate.value);
  if (value.state === 'suppressed')
    return (
      <p role="status" data-slot="classification-aggregate" data-state="suppressed">
        {m.subject_classification_assessment_suppressed({}, options)}
      </p>
    );
  const published = value as Extract<ClassificationAggregate, { state: 'published' }>;
  return (
    <div
      data-slot="classification-aggregate"
      data-state="published"
      className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground tabular-nums"
    >
      <p className="w-full font-medium text-foreground">{m.subject_classification_assessment_published({}, options)}</p>
      {published.supportFraction !== null && (
        <p>
          {m.subject_classification_assessment_support_fraction(
            { fraction: number(published.supportFraction * 100, 1) },
            options,
          )}
        </p>
      )}
      <p>{m.subject_classification_assessment_support_count({ count: number(published.supportCount) }, options)}</p>
      <p>{m.subject_classification_assessment_oppose_count({ count: number(published.opposeCount) }, options)}</p>
      <p>{m.subject_classification_assessment_lie_count({ count: number(published.falsePositiveCount) }, options)}</p>
      <p>
        {m.subject_classification_assessment_as_of(
          { date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(published.asOf)) },
          options,
        )}
      </p>
    </div>
  );
}

export function classificationInspectHref(
  identity: ClassificationAssociationIdentity,
  title: string,
  locale: string,
  relationCursor?: string | null,
): string {
  return valueExplanationHref(
    {
      id: identity.subjectId,
      title,
      property: identity.property,
      statement: identity.associationId,
      context: identity.contextId,
      ...(relationCursor && { relationCursor }),
    },
    locale,
  );
}

export function classificationChangesHref(subjectId: string, title: string, locale: string): string {
  return catalogueEntries.changes({ id: subjectId, title, locale }).href;
}

function conceptMeaning(
  reader: ClassificationReader,
  target: { targetId: string; targetLabel: string },
  locale: string,
  spoilerThreshold: number,
) {
  if (reader.session !== 'signed-out' && (reader.session !== 'signed-in' || !reader.reader)) return;
  return (
    <ConceptMeaningDialog
      key={reader.reader}
      label={target.targetLabel}
      request={{ id: target.targetId, locale, expectedReader: reader.reader, spoilerThreshold }}
      read={reader.meaning}
    />
  );
}

type DetailProps = {
  association: DisclosedClassificationAssociation;
  workTag?: { name: string; meaning: ReactNode; opener: HTMLButtonElement } | undefined;
  spoilerThreshold?: number;
  locale: string;
  returnTo: string;
  reader: ClassificationReader;
  movement: OwnVotesDepartureRef;
  close: () => void;
};

type Result = {
  conflict?: ClassificationCommand['operands'] | undefined;
  snapshot: ClassificationAssessmentSnapshot;
  busy: boolean;
  onCommand: (command: ClassificationCommand) => void;
  onRetry: () => void;
};

function Ballot({
  conflict,
  snapshot,
  busy,
  withdrawn,
  reader,
  locale,
  movement,
  onCommand,
  onRetry,
}: Result & Pick<DetailProps, 'reader' | 'locale' | 'movement'> & { withdrawn: boolean }) {
  const o = localeOptions(locale);
  const own = snapshot.own;
  const current = own.kind === 'acknowledged' || own.kind === 'pending' || own.kind === 'absent' ? own.value : null;
  const initial = conflict?.kind === 'set' ? conflict : current;
  const [choice, setChoice] = useState(initial?.assessment ?? null);
  const [flag, setFlag] = useState(initial?.falsePositive ?? false);
  const [withdrawing, setWithdrawing] = useState(false);
  const withdraw = useRef<HTMLButtonElement>(null);
  const uncertain = snapshot.command?.kind === 'uncertain';
  const dirty = !!current && (choice !== current.assessment || flag !== current.falsePositive);
  const owner = useRef({});
  const live = useRef(true);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      movement.current = null;
    };
  }, [movement]);
  if (!dirty && !busy && !uncertain) movement.current = null;
  if (!current) return null;
  const previous = busy || uncertain;
  const saved = (
    <>
      {current.hasBallot && (
        <ClassificationAnswer kind={previous ? 'loaded' : 'saved'} value={current} locale={o.locale} />
      )}
      {(own.kind === 'pending' || (!current.hasBallot && !dirty && !previous)) && (
        <p role="status" className="text-muted-foreground">
          {withdrawn ? m.subject_classification_assessment_withdrawn({}, o) : ownStatusText(own, locale, previous)}
        </p>
      )}
    </>
  );
  if (!snapshot.identity || !snapshot.reader || !reader.csrfToken)
    return (
      <div role="status">
        {saved}
        <p>{m.own_classifications_commands_unavailable({}, o)}</p>
      </div>
    );

  const draft = { assessment: choice, falsePositive: flag };
  const original = snapshot.command?.command.operands;
  const attempted = original ? (original.kind === 'set' ? original : null) : withdrawing ? null : draft;
  const locked = busy || uncertain || !canEditClassification(snapshot);
  function send(operands: ClassificationCommand['operands']) {
    if (locked || !snapshot.identity || !snapshot.reader || !reader.csrfToken) return;
    onCommand(
      captureClassificationCommand({
        identity: snapshot.identity,
        expectedReader: snapshot.reader,
        csrfToken: reader.csrfToken,
        operands,
      }),
    );
  }

  const cancelWithdrawal = () => {
    setWithdrawing(false);
    requestAnimationFrame(() => withdraw.current?.focus({ preventScroll: true }));
  };

  return (
    <form
      data-slot="classification-assessment-editor"
      className="min-w-0 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && choice && !withdrawing) send({ kind: 'set', assessment: choice, falsePositive: flag });
      }}
    >
      {(dirty || busy || uncertain) && (
        <OwnVotesDeparture
          owner={owner.current}
          dirty={dirty}
          locked={busy || uncertain}
          isCurrent={() => live.current}
          confirmMovement={movement}
        />
      )}
      {saved}
      {busy || uncertain ? (
        <>
          <ClassificationAnswer kind="request" value={attempted} locale={o.locale} />
          <p role="status">
            {busy
              ? m.subject_classification_assessment_sending({}, o)
              : m.subject_classification_assessment_uncertain({}, o)}
          </p>
          {uncertain && (
            <Button type="button" className={actionClass} disabled={busy} onClick={onRetry}>
              {m.subject_classification_assessment_retry({}, o)}
            </Button>
          )}
        </>
      ) : withdrawing ? (
        <ConfirmClassificationWithdrawal
          locale={o.locale}
          cancel={cancelWithdrawal}
          confirm={() => send({ kind: 'withdraw' })}
        />
      ) : (
        <>
          <ClassificationFields
            saved={current}
            value={draft}
            locale={o.locale}
            disabled={locked}
            onVote={setChoice}
            onFlag={setFlag}
            onDiscard={() => {
              setChoice(current.assessment);
              setFlag(current.falsePositive);
            }}
          />
          {!dirty && current.hasBallot && (
            <Button
              ref={withdraw}
              type="button"
              variant="outline"
              className={actionClass}
              disabled={locked}
              onClick={() => setWithdrawing(true)}
            >
              {m.subject_classification_assessment_withdraw({}, o)}
            </Button>
          )}
        </>
      )}
    </form>
  );
}

export function ClassificationAssessmentView(props: DetailProps & Result) {
  const { association, reader, locale, returnTo, snapshot, onRetry, close } = props;
  const o = localeOptions(locale);
  const own = snapshot.own;
  const concealed = own.kind === 'concealed' || snapshot.aggregate.kind === 'concealed';
  const panel = useRef<HTMLElement>(null);
  const opened = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const [requestedWithdrawal, setRequestedWithdrawal] = useState(false);
  // Only orient an explicitly opened ballot once. Leave reading, subsequent edits and keyboard focus alone.
  useLayoutEffect(() => {
    const element = panel.current;
    if (opened.current || !props.workTag || !element || own.kind === 'preparing') return;
    opened.current = true;
    const { activeElement, body, defaultView } = element.ownerDocument;
    if (!defaultView || (activeElement !== props.workTag.opener && activeElement !== body)) return;
    const opener = props.workTag.opener.getBoundingClientRect();
    if (opener.bottom < 0 || opener.top > defaultView.innerHeight) return;
    const bounds = element.getBoundingClientRect();
    if (bounds.top > defaultView.innerHeight / 3 && bounds.bottom > defaultView.innerHeight) {
      element.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }, [own.kind, props.workTag]);
  // The submitted form is replaced by read-back. Keep keyboard focus in this row unless the reader moved it.
  useLayoutEffect(() => {
    if (!returning.current || props.busy) return;
    returning.current = false;
    if (document.activeElement === document.body) closeButton.current?.focus({ preventScroll: true });
  }, [props.busy, snapshot]);
  const current = own.kind === 'acknowledged' || own.kind === 'pending' || own.kind === 'absent' ? own.value : null;
  const withdrawn = requestedWithdrawal && !props.conflict && own.kind === 'absent';
  if (
    !sameClassificationAssociation(snapshot.identity, association) ||
    reader.reader !== snapshot.reader ||
    reader.session !== snapshot.session ||
    association.contextId !== PAGE_GLOBAL_CONTEXT
  )
    return null;
  return (
    <section
      ref={panel}
      data-slot="classification-assessment"
      aria-label={association.targetLabel}
      className="my-2 min-w-0 scroll-mt-36 space-y-3 border-s-2 border-primary ps-4 text-sm wrap-anywhere sm:ps-5"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
          event.stopPropagation();
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="min-w-0 flex-1 font-semibold">
          {props.workTag && !concealed ? (
            <>
              <span className="block text-sm font-normal text-muted-foreground">
                {m.subject_classification_assessment_select({}, o)}
              </span>
              <bdi className="line-clamp-2 text-base">{props.workTag.name}</bdi>
            </>
          ) : (
            m.subject_classification_assessment_select({}, o)
          )}
        </h3>
        <Button ref={closeButton} type="button" className={actionClass} variant="ghost" onClick={close}>
          {m.own_classifications_close({}, o)}
        </Button>
      </div>
      {concealed ? (
        <p role="status">{m.subject_classification_assessment_denied({}, o)}</p>
      ) : (
        <>
          {props.workTag
            ? props.workTag.meaning
            : conceptMeaning(reader, association, locale, props.spoilerThreshold ?? 0)}
          {props.conflict && current && <p role="status">{m.subject_classification_assessment_conflict({}, o)}</p>}
          {reader.session === 'signed-out' ? (
            <a
              className={`inline-flex items-center text-primary underline ${actionClass}`}
              href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`}
            >
              {m.subject_classification_assessment_signed_out({}, o)}
            </a>
          ) : current ? (
            <Ballot
              key={current.revision}
              {...props}
              withdrawn={withdrawn}
              onCommand={(command) => {
                returning.current = true;
                setRequestedWithdrawal(command.operands.kind === 'withdraw');
                props.onCommand(command);
              }}
              onRetry={() => {
                returning.current = true;
                onRetry();
              }}
            />
          ) : (
            <div role="status">
              {ownStatusText(own, locale)}
              {reader.reader &&
                snapshot.command?.kind !== 'conflict' &&
                (own.kind === 'unavailable' || own.kind === 'conflict' || own.kind === 'stale') && (
                  <Button className={actionClass} type="button" variant="link" onClick={onRetry}>
                    {m.own_classifications_readback({}, o)}
                  </Button>
                )}
            </div>
          )}
          <AggregateResult aggregate={snapshot.aggregate} locale={locale} />
          {reader.inventory && current && (current.hasBallot || requestedWithdrawal) && (
            <a
              className={`inline-flex items-center text-primary underline ${actionClass}`}
              href={ownClassificationsHref(locale, current.hasBallot ? association : null)}
            >
              {m.own_classifications_title({}, o)}
            </a>
          )}
          <details data-slot="classification-assessment-provenance">
            <DisclosureSummary className="ui-control cursor-pointer font-medium">
              {m.subject_classification_assessment_provenance({}, o)}
            </DisclosureSummary>
            <div className="flex flex-wrap gap-x-5">
              <a
                className={`inline-flex items-center text-primary underline ${actionClass}`}
                href={association.inspectHref}
              >
                {m.subject_classification_statement({}, o)}
              </a>
              <a
                className={`inline-flex items-center text-primary underline ${actionClass}`}
                href={association.changesHref}
              >
                {m.subject_classification_assessment_changes({}, o)}
              </a>
            </div>
            <dl className="grid min-w-0 gap-x-6 gap-y-3 py-2 text-muted-foreground sm:grid-cols-2">
              <IdentifierDetail
                label={m.own_classifications_concept({}, o)}
                value={association.targetId}
                locale={locale}
              />
              <AssociationDetails association={association} locale={locale} />
            </dl>
          </details>
        </>
      )}
    </section>
  );
}

function SelectedAssessment(
  props: DetailProps & { identity: ClassificationAssociationIdentity; forgetMeaning: () => void },
) {
  const visit = useClassificationAssessmentVisit(props.identity, props.locale, props.reader);
  const concealed = visit.snapshot.own.kind === 'concealed' || visit.snapshot.aggregate.kind === 'concealed';
  useLayoutEffect(() => {
    if (concealed) props.forgetMeaning();
  }, [concealed]);
  return <ClassificationAssessmentView {...props} {...visit} />;
}

/** Selection belongs to one reader and one supplied read, even for a replacement with identical labels. */
export function useWorkTagAssessment(props: WorkTagReadingProps | undefined): WorkTagAssessment | undefined {
  const reader = useContext(ClassificationReaderContext);
  const movement = useRef<OwnVotesDepartureRef['current']>(null);
  const id = useId();
  const scope = useMemo(
    () => ({}),
    [
      props?.subject,
      props?.related,
      props?.definitions,
      props?.locale,
      props?.spoilerThreshold,
      props?.currentHref,
      props?.previewHref,
      props?.readWindow,
      props?.realm,
      reader?.reader,
      reader?.session,
      reader?.csrfToken,
      reader?.transport,
      reader?.meaning,
    ],
  );
  const [selection, select] = useState<{
    scope: object;
    identity: ClassificationAssociationIdentity;
    opener: HTMLButtonElement;
  }>();
  // Keep a bounded window of explicit reads across the transition from a row to its ballot.
  const [inspected, setInspected] = useState(() => ({ scope, rows: new Map<string, MeaningRead>() }));
  if (inspected.scope !== scope) setInspected({ scope, rows: new Map() });
  if (selection && selection.scope !== scope) select(undefined);
  if (
    !props ||
    !reader ||
    props.previewHref ||
    props.realm ||
    props.subject.context !== PAGE_GLOBAL_CONTEXT ||
    !props.definitions
  )
    return;
  const { subject, definitions, locale, spoilerThreshold } = props;
  const options = localeOptions(locale);
  const title = pageText(subject.labels, locale).text;
  const active = selection?.scope === scope ? selection : undefined;
  const move = async (action: () => void) => {
    const guard = movement.current;
    if (
      guard &&
      !(await guard.confirm({
        kind: 'selection',
        returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      }))
    )
      return;
    select(undefined);
    action();
  };
  const close = () =>
    void move(() => {
      if (active?.opener.isConnected) active.opener.focus({ preventScroll: true });
    });
  return {
    move,
    row(statement, label, returnTo, window) {
      const related = window?.related ?? props.related;
      const property = statement.property.id;
      if (!classificationProperty(definitions, subject.type, property)) return;
      const bound = bindDisclosedClassificationAssociation({
        subjectId: subject.id,
        contextId: subject.context,
        statement,
        related,
        spoilerThreshold,
      });
      if ('kind' in bound) return;
      const expanded = sameClassificationAssociation(active?.identity, bound);
      const name = m.subject_classification_assessment_action({}, options);
      const inspectHref = classificationInspectHref(bound, title, locale, window?.cursor);
      const key = classificationAssociationKey(bound);
      const remember = (value: MeaningRead | undefined, expected?: MeaningRead) => {
        setInspected((previous) => {
          const current = previous.rows.get(key);
          if (previous.scope !== scope || current === value || (expected && current !== expected)) return previous;
          const rows = new Map(previous.rows);
          if (value) rows.set(key, value);
          else rows.delete(key);
          if (rows.size > 12) rows.delete(rows.keys().next().value!);
          return { scope, rows };
        });
      };
      const meaning = (reader.session === 'signed-out' || (reader.session === 'signed-in' && reader.reader)) && (
        <ClassificationMeaning
          key={key}
          request={{ id: bound.targetId, locale, expectedReader: reader.reader, spoilerThreshold }}
          label={label}
          read={reader.meaning}
          result={inspected.rows.get(key)}
          onChange={remember}
        />
      );
      return {
        meaning,
        inspectHref,
        trigger: (
          <Button
            type="button"
            size="sm"
            variant={expanded ? 'secondary' : 'ghost'}
            className="ui-control-sm w-full justify-start gap-2 px-0 text-start text-sm whitespace-normal wrap-anywhere"
            aria-expanded={expanded}
            aria-controls={expanded ? id : undefined}
            aria-label={`${name} · ${label}`}
            onKeyDown={(event) => {
              if (expanded && event.key === 'Escape' && !event.defaultPrevented) {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
            onClick={(event) => {
              const opener = event.currentTarget;
              if (expanded) close();
              else void move(() => select({ scope, identity: bound, opener }));
            }}
          >
            {name}
            <ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
          </Button>
        ),
        detail: expanded && (
          <div id={id} className="w-full min-w-0">
            <SelectedAssessment
              key={key}
              identity={bound}
              workTag={
                active && typeExtends(definitions, subject.type, 'schema:CreativeWork')
                  ? {
                      name: pageText(related[bound.targetId]?.labels, locale).text,
                      meaning,
                      opener: active.opener,
                    }
                  : undefined
              }
              forgetMeaning={() => remember(undefined)}
              spoilerThreshold={spoilerThreshold}
              reader={reader}
              locale={locale}
              returnTo={returnTo}
              association={{
                ...bound,
                propertyLabel: fieldLabel(pageText(definitions.properties[property]?.labels, locale), locale).text,
                targetLabel: label,
                inspectHref,
                changesHref: classificationChangesHref(subject.id, title, locale),
              }}
              movement={movement}
              close={close}
            />
          </div>
        ),
      };
    },
  };
}

/** Non-work Subjects have no work tag reader. Keep their assessment entry with the rating evidence. */
export function ClassificationAssessmentSection({ subject, locale }: { subject: string; locale: string }) {
  const reader = useContext(ClassificationReaderContext);
  const props = reader?.fallback;
  if (
    !props?.definitions ||
    subject !== props.subject.id ||
    typeExtends(props.definitions, props.subject.type, 'schema:CreativeWork')
  )
    return null;
  return <SubjectClassificationRows {...props} locale={locale} definitions={props.definitions} />;
}

function SubjectClassificationRows(
  props: WorkTagReadingProps & { definitions: NonNullable<WorkTagReadingProps['definitions']> },
) {
  const reader = useContext(ClassificationReaderContext);
  const assessment = useWorkTagAssessment(props);
  const { subject, locale, definitions } = props;
  const source = useMemo(
    () => ({}),
    [props.related, definitions, props.spoilerThreshold, reader?.session, reader?.csrfToken],
  );
  const visibleRows = useCallback(
    (property?: string, result?: ClassificationWindow) => {
      const related = result?.related ?? props.related;
      const supplied = property ? { [property]: result?.statements ?? [] } : subject.statements;
      return Object.entries(supplied).flatMap(([property, items]) => {
        if (!classificationProperty(definitions, subject.type, property)) return [];
        const propertyLabel = fieldLabel(pageText(definitions.properties[property]?.labels, locale), locale).text;
        const statements = (items ?? []) as unknown as Stmt[];
        return (subject.relationCounts ? statements : bestRank(statements)).flatMap((statement) => {
          if (
            statement.property.id !== property ||
            statement.value.type !== 'value' ||
            typeof statement.value.content !== 'string'
          )
            return [];
          const target = pageText(related[statement.value.content]?.labels, locale).text;
          if (!propertyLabel.trim() || !target.trim()) return [];
          const label = `${propertyLabel} · ${target}`;
          const binding = bindDisclosedClassificationAssociation({
            subjectId: subject.id,
            contextId: subject.context,
            statement,
            related,
            spoilerThreshold: props.spoilerThreshold,
          });
          if ('kind' in binding) return [];
          return [{ statement, label }];
        });
      });
    },
    [subject, props.related, definitions, locale, props.spoilerThreshold],
  );
  const empty = useCallback(
    (property: string, result: ClassificationWindow) => !visibleRows(property, result).length,
    [visibleRows],
  );
  const browser = useClassificationBrowser({
    empty,
    subject,
    locale,
    source,
    address: props.currentHref,
    viewer: reader?.session === 'signed-in' ? (reader.reader ?? undefined) : undefined,
    read: props.readWindow,
  });
  if (!assessment) return null;
  const fields = subject.relationCounts
    ? (definitions.types[subject.type]?.properties ?? []).flatMap((property) => {
        if (
          !classificationProperty(definitions, subject.type, property) ||
          !definitions.properties[property]?.multivalued
        )
          return [];
        const label = fieldLabel(pageText(definitions.properties[property]?.labels, locale), locale).text;
        return label ? [{ property, label }] : [];
      })
    : [];
  const { page, result } = browser;
  const related = result?.related ?? props.related;
  const rows = visibleRows(page?.property, result);
  if (!rows.length && !fields.length) return null;
  const peers = identityPeers(
    rows,
    (item) => item.statement.id,
    (item) => [item.label],
  );
  return (
    <section className="min-w-0 space-y-2">
      <h3 className="font-semibold">{m.subject_classification_assessment({}, localeOptions(locale))}</h3>
      {browser.chooser(fields, assessment.move)}
      {browser.notice}
      {result && !rows.length && <p role="status">{m.subject_work_tag_empty_page({}, localeOptions(locale))}</p>}
      <ul className="divide-y">
        {rows.map(({ statement, label }) => {
          const name = peers.has(statement.id)
            ? label +
              ' · ' +
              m.subject_classification_association({}, localeOptions(locale)) +
              ' ' +
              shortenIdentifier(statement.id, peers.get(statement.id))
            : label;
          const controls = assessment.row(
            statement,
            name,
            props.currentHref ?? '',
            page ? { related, cursor: page.cursor } : undefined,
          );
          return (
            controls && (
              <li key={statement.id} className="grid min-w-0 gap-1 py-1">
                <span className="min-w-0 wrap-anywhere">{name}</span>
                {controls.trigger}
                {controls.detail}
              </li>
            )
          );
        })}
      </ul>
      {browser.navigation(assessment.move)}
    </section>
  );
}
