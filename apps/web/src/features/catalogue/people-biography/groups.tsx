import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { profileTarget } from '../profile-sections';
import { ProducerHistoryEntry } from '../producer-history/entry';
import type { EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { defaultReader } from '../../../subject/reader';
import { personBiographyReturn, type PersonBiographyReturn } from '../../pages/subject-visit-navigation';
import { spoilerLevel } from '../../pages/shared';
import type { CandidateTransport } from '../../../subject/candidate-review';
import type { FactsCurrent, FactsTransport } from '../subject-facts';
import { PeopleBiographyDocuments } from './biography';
import { PeopleSelectedItems } from './items';
import { PeopleBiographyOuterReturn } from './current-visit';
import { peopleBiographyAssertionAnchor, peopleBiographyFieldAnchor } from './assertion';
import { useCurrentReadingActive, useCurrentReadingVisible } from '../editor-lifetime';
import {
  peopleAgentType,
  peopleBiographyGroups,
  peopleSubjectLabel,
  type PeopleBiographyGroup,
  type PeopleBiographyKind,
} from './index';

export function groupTitle(kind: PeopleBiographyKind, locale: string) {
  const o = { locale: locale as never };
  return kind === 'biography'
    ? m.people_biography_title({}, o)
    : kind === 'occupations'
      ? m.people_occupations_title({}, o)
      : kind === 'languages'
        ? m.people_languages_title({}, o)
        : m.people_affiliations_title({}, o);
}

function groupHelp(kind: PeopleBiographyKind, locale: string) {
  const o = { locale: locale as never };
  return kind === 'biography'
    ? m.people_biography_help({}, o)
    : kind === 'occupations'
      ? m.people_occupations_help({}, o)
      : kind === 'languages'
        ? m.people_languages_help({}, o)
        : m.people_affiliations_help({}, o);
}

function BiographyGroup({
  group,
  read,
  locale,
  search,
  transport,
  review,
  restoredAssertion,
}: {
  group: PeopleBiographyGroup;
  read: FactsCurrent;
  locale: string;
  search?: EntityPickerSearch | undefined;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  restoredAssertion?: string | undefined;
}) {
  const fields = group.fields.filter((field) => field.status !== 'unsupported');
  return (
    <section
      id={`people-group-${group.kind}`}
      tabIndex={-1}
      data-slot={`people-group-${group.kind}`}
      className={profileTarget + ' space-y-2 py-5'}
    >
      <ContentItemHeading level={2} className="text-xl font-semibold tracking-tight">
        {groupTitle(group.kind, locale)}
      </ContentItemHeading>
      {fields.length > 0 ? (
        <p className="max-w-prose text-sm leading-6 text-muted-foreground">{groupHelp(group.kind, locale)}</p>
      ) : (
        <p role="status">{m.people_biography_unsupported({}, { locale: locale as never })}</p>
      )}
      {fields.map((field) =>
        field.kind === 'biography' ? (
          <PeopleBiographyDocuments
            key={field.id}
            field={field}
            read={read}
            locale={locale}
            restoredAssertion={restoredAssertion}
          />
        ) : field.editor === 'relation' || field.facts.length > 0 || (search && field.editor === 'item') ? (
          <PeopleSelectedItems
            key={field.id}
            field={field}
            read={read}
            locale={locale}
            {...(search ? { search } : {})}
            transport={transport}
            review={review}
            restoredAssertion={restoredAssertion}
          />
        ) : (
          <p key={field.id} id={peopleBiographyFieldAnchor(field.id)} tabIndex={-1} role="status">
            {field.label.text}
          </p>
        ),
      )}
    </section>
  );
}

/** Labelled Person and Organization field groups; property IDs stay in technical details only. */
export function PeopleBiographyGroups({
  read,
  locale,
  search,
  transport,
  review,
  returnHref,
}: {
  read: FactsCurrent;
  locale: string;
  search?: EntityPickerSearch | undefined;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  returnHref?: string;
}) {
  const o = { locale: locale as never };
  const subject = read.public.subject;
  const router = useRouter({ warn: false });
  const active = useCurrentReadingActive();
  const visible = useCurrentReadingVisible();
  const title = peopleSubjectLabel(subject, locale).text;
  const groups = useMemo(
    () => peopleBiographyGroups(read.release, subject.type, locale, read.public, true),
    [read.public, read.release, subject.type, locale],
  );
  const agent = peopleAgentType(read.release, subject.type);
  const [visit, setVisit] = useState<{ locator: PersonBiographyReturn; current: boolean }>();
  const focused = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!visible || !active()) return;
    const url = new URL(router?.history.location.href ?? window.location.href, window.location.href);
    const locator = personBiographyReturn(url.hash);
    if (!locator) {
      setVisit(undefined);
      focused.current = undefined;
      return;
    }
    const group = groups.find((entry) => entry.kind === locator.window);
    const field = group?.fields.find((entry) => entry.id === locator.field);
    const current =
      url.searchParams.get('context') === locator.context &&
      subject.context === locator.context &&
      !!field &&
      field.status !== 'unsupported' &&
      (!locator.assertion || field.facts.some((fact) => fact.id === locator.assertion));
    setVisit({ locator, current });
  }, [active, groups, subject, read.release, visible]);
  useEffect(() => {
    if (!visible || !active() || !visit) return;
    const currentFact = visit.locator.assertion
      ? groups
          .find((group) => group.kind === visit.locator.window)
          ?.fields.find((field) => field.id === visit.locator.field)
          ?.facts.find((fact) => fact.id === visit.locator.assertion)
      : undefined;
    const assertionDisclosed = !!currentFact && spoilerLevel(currentFact.statement) <= defaultReader.spoilerLevel;
    const focusId =
      visit.current && visit.locator.assertion && assertionDisclosed
        ? peopleBiographyAssertionAnchor(visit.locator.assertion)
        : peopleBiographyFieldAnchor(visit.locator.field);
    if (focused.current === focusId) return;
    focused.current = focusId;
    const target = document.getElementById(focusId) ?? document.getElementById(`people-group-${visit.locator.window}`);
    target?.focus();
    target?.scrollIntoView({ block: 'nearest' });
  }, [active, groups, visit, visible]);
  const restore = (window: PersonBiographyReturn['window']) =>
    (() => {
      if (!visit?.current || visit.locator.window !== window || !visit.locator.assertion) return undefined;
      const fact = groups
        .find((group) => group.kind === window)
        ?.fields.find((field) => field.id === visit.locator.field)
        ?.facts.find((entry) => entry.id === visit.locator.assertion);
      return fact && spoilerLevel(fact.statement) <= defaultReader.spoilerLevel ? visit.locator.assertion : undefined;
    })();
  return (
    <PeopleBiographyOuterReturn value={returnHref}>
      <div hidden={!visible} className="min-w-0 divide-y divide-border [overflow-wrap:anywhere]">
        {visit && !visit.current ? <p role="status">{m.people_facts_changed({}, o)}</p> : null}
        {groups.map((group) => (
          <BiographyGroup
            key={group.kind}
            group={group}
            read={read}
            locale={locale}
            {...(search ? { search } : {})}
            transport={transport}
            review={review}
            restoredAssertion={restore(group.kind)}
          />
        ))}
        {visible && agent === 'schema:Organization' ? (
          <section
            id="people-group-history"
            tabIndex={-1}
            data-slot="people-organization-history"
            className={profileTarget + ' flex flex-wrap items-center gap-x-6 gap-y-2 py-5'}
          >
            <ProducerHistoryEntry
              id={subject.id}
              label={title}
              locale={locale}
              context={subject.context}
              currentHref={subjectHref({ id: subject.id, label: title }, locale).href}
            />
          </section>
        ) : null}
      </div>
    </PeopleBiographyOuterReturn>
  );
}
