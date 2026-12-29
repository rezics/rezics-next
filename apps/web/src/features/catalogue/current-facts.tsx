import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { watchDestinations, watchEvidence } from './watch-evidence';
import { CandidateValue } from '../pages/scalar-value';
import { FactRow, FactValue } from '../pages/fact-rows';
import { spoilerLevel, type Snak, type Stmt } from '../pages/shared';
import { SpoilerBlur } from '../pages/values';
import { workSectionTarget } from './work-sections';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { AssertionReading, assertionTarget, currentFieldLabel } from './assertion-reading';

const SourcesVisible = createContext(false);

/** One choice for the current reading. Opening sources keeps each group with the statement it supports. */
export function CurrentFacts({
  locale,
  headingId,
  hasValues = true,
  children,
}: {
  locale: string;
  headingId?: string;
  hasValues?: boolean;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  const [expanded, setExpanded] = useState(false);
  const body = useId();
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid min-w-0 gap-1">
        <h2
          id={headingId}
          tabIndex={headingId ? -1 : undefined}
          className={workSectionTarget + ' text-xl font-semibold'}
        >
          {m.candidate_current({}, o)}
        </h2>
        {hasValues && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            aria-controls={body}
            className="ui-control-sm group w-full justify-start px-0 whitespace-normal"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? m.screen_episode_reader_hide_evidence({}, o) : m.screen_episode_reader_inspect({}, o)}
            <ChevronDown aria-hidden className="size-4 group-aria-expanded:rotate-180" />
          </Button>
        )}
      </div>
      <div className="min-w-0 space-y-4" id={body}>
        <SourcesVisible.Provider value={expanded}>{children}</SourcesVisible.Provider>
      </div>
    </div>
  );
}

export function CurrentFactRow({
  read,
  release,
  property,
  locale,
  selected,
  inspectionId,
  action,
}: {
  read: SubjectRead;
  release: Release;
  property: string;
  locale: string;
  selected?: string | undefined;
  inspectionId?: string | undefined;
  action?: ((statement: Stmt, number: number | undefined, field: string) => ReactNode) | undefined;
}) {
  const field = currentFieldLabel(read, release, property, locale);
  const statements = read.subject.statements[property] ?? [];
  return (
    <FactRow label={field.text} labelLang={field.lang}>
      <FactValue className="divide-y divide-border/70">
        {read.subject.resolution?.[property] === 'unresolved' && (
          <p className="pb-2 text-muted-foreground">{m.context_unresolved({}, { locale: locale as never })}</p>
        )}
        {statements.map((statement, index) => {
          const number = statements.length > 1 ? index + 1 : undefined;
          const active = selected === statement.id;
          return (
            <div key={statement.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
              <CurrentAssertion
                read={read}
                release={release}
                statement={statement}
                locale={locale}
                number={number}
                selected={active}
                inspectionId={active ? inspectionId : undefined}
                action={action?.(statement, number, field.text)}
              />
            </div>
          );
        })}
      </FactValue>
    </FactRow>
  );
}

export function CurrentAssertion(
  props: Omit<ComponentProps<typeof AssertionReading>, 'identity' | 'detailed' | 'value'>,
) {
  const { locale, read, statement, inspect, inspectionId, action } = props;
  const o = { locale: locale as never };
  const expanded = useContext(SourcesVisible);
  const target = assertionTarget(statement);
  const related = target ? read.related[target] : undefined;
  const watches = watchDestinations(read.subject.statements['rezics:watchUrl']);
  const value = (part: Snak) => (
    <CandidateValue
      snak={watchEvidence(part, watches)}
      related={read.related}
      subject={read.subject.id}
      documents={'documents' in read ? read.documents : undefined}
      locale={locale}
    />
  );
  const content = (
    <AssertionReading
      {...props}
      detailed={expanded || !!inspect || !!inspectionId}
      value={value}
      identity={
        target &&
        related?.type &&
        related.labels &&
        pickText(related.labels, locale).text &&
        !action && (
          <CorrectionIdentityDetails
            subject={{ id: target, type: related.type, labels: related.labels, aliases: {}, descriptions: {} }}
            locale={locale}
          />
        )
      }
    />
  );
  return spoilerLevel(statement) > 0 ? (
    <SpoilerBlur
      allowRehide
      defer
      key={JSON.stringify([read.subject.id, read.subject.context, read.subject.revision, statement.id])}
      label={m.subject_spoiler_show({}, o)}
      hideLabel={m.subject_spoiler_hide({}, o)}
    >
      {content}
    </SpoilerBlur>
  ) : (
    content
  );
}
