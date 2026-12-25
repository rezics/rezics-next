import { useLayoutEffect, useMemo, useRef } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { Button } from '@rezics/ui/shadcn/button';
import { BookOpen, Copy, Ellipsis, Link2, MessagesSquare, Plus } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { subjectHref, subjectViewHref } from '../../../subject/subject-href';
import { stepAt, stepLocator } from '../../../subject/step-locator';
import { CopyDiscussionLink } from '../../../threads/copy-discussion-link';
import { AddQuote } from '../../catalogue/quotation/add-quote';
import { blankQuote } from '../../catalogue/quotation/create';
import { contextHref } from '../context-navigation';
import { statementDocument } from '../documents';
import { DocumentValue } from '../document-value';
import { isRecord, pageText, type Related, type Stmt, type Subject } from '../shared';
import { subjectPublicationHref } from '../subject-community-navigation';
import { withSubjectVisitReturn } from '../subject-visit-navigation';
import { publicPublicationStatements, type PublicationDefinitions } from '../subject-metadata';
import { instructionBlocks, type Instruction } from './steps';

type Place = {
  id: string;
  label: string;
  locale: string;
  context: string;
  realm?: string | undefined;
  supports: (property: string) => boolean;
};
type Target = { property: string; id: string; label: string; statement: string };

function stepTargets(subject: Subject, related: Related, locale: string) {
  const targets = new Map<string, Target[]>();
  for (const property of ['rezics:recipeStep', 'rezics:relatedRecipe', 'schema:citation']) {
    for (const row of publicPublicationStatements(subject, property, undefined, locale)) {
      const positions = row.qualifiers.filter((q) => q.property.id === 'rezics:chapterLocator');
      const location =
        positions.length === 1 && positions[0]!.value.type === 'value' && stepLocator(positions[0]!.value.content);
      const id = row.value.content;
      if (!location || row.value.type !== 'value' || typeof id !== 'string' || !Object.hasOwn(related, id)) continue;
      if (
        (property === 'rezics:recipeStep' && related[id]?.type !== 'rezics:RecipeStep') ||
        (property === 'rezics:relatedRecipe' && related[id]?.type !== 'schema:Recipe')
      )
        continue;
      const label = pageText(related[id]?.labels ?? {}, locale).text;
      if (!label) continue;
      const entries = targets.get(location) ?? [];
      entries.push({ property, id, label, statement: row.id });
      targets.set(location, entries);
    }
  }
  return targets;
}

const action =
  'ui-touch-target flex min-h-8 min-w-0 items-center gap-2 rounded-md px-2 text-start text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';

function StepActions({
  place,
  step,
  links,
  active,
}: {
  place: Place;
  step: Instruction;
  links: Target[] | undefined;
  active: boolean;
}) {
  const { id, label, locale, realm, context } = place;
  const o = { locale: locale as never };
  const href = contextHref(subjectHref(place, locale).href, realm) + '#' + step.locator;
  const title = m.recipe_step_title({ number: String(step.ordinal) }, o);
  const canEdit = context === PAGE_GLOBAL_CONTEXT && !realm;
  const promoted = links?.some((link) => link.property === 'rezics:recipeStep');
  const link = (property: string) =>
    subjectViewHref(
      place,
      locale,
      'relation-edit',
      new URLSearchParams({ property, locator: step.locator, via: href }).toString(),
    );
  const trigger = useRef<HTMLButtonElement>(null);
  const copy = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (active && trigger.current && document.activeElement === document.body) {
      trigger.current.focus({ preventScroll: true });
      trigger.current.closest('[data-block-id]')?.scrollIntoView?.({ block: 'center' });
    }
  }, [active]);
  return (
    <>
      <Popover>
        <PopoverTrigger
          render={<Button type="button" size="sm" variant="ghost" ref={trigger} />}
          className="ui-touch-target ms-1 inline-flex scroll-mt-36 items-center rounded-full px-1.5 align-middle text-muted-foreground target:bg-accent data-[active]:bg-accent"
          data-active={active ? '' : undefined}
          data-slot="recipe-step"
          id={step.locator}
          aria-label={title}
        >
          <Ellipsis aria-hidden className="size-4" />
        </PopoverTrigger>
        <PopoverContent className="max-h-[75dvh] max-w-[calc(100vw-2rem)] gap-1 overflow-y-auto p-2" align="end">
          <PopoverTitle className="px-2 py-1">{title}</PopoverTitle>
          <a
            className={action}
            href={subjectPublicationHref({
              subjectId: id,
              locale,
              placeId: realm ?? PAGE_GLOBAL_CONTEXT,
              kind: 'discussion',
              returnTo: href,
            })}
          >
            <MessagesSquare aria-hidden className="size-4 shrink-0" />
            {m.recipe_step_discuss({}, o)}
          </a>
          <CopyDiscussionLink
            href={href}
            copyOnly
            triggerRef={copy}
            renderMenu={(entries) => {
              const item = entries[0];
              return item?.type === 'item' ? (
                <button ref={copy} type="button" className={action} onClick={item.onSelect} disabled={item.disabled}>
                  <Copy aria-hidden className="size-4 shrink-0" />
                  {item.label}
                </button>
              ) : null;
            }}
          />
          {canEdit && (
            <>
              <AddQuote
                id={id}
                locale={locale}
                returnTo={href}
                title={label}
                subjectType="schema:Recipe"
                selection={() => ({ ...blankQuote(step.language), text: step.text, section: step.locator })}
              />
              <div className="mt-1 grid border-t pt-1">
                {place.supports('schema:citation') && (
                  <a className={action} href={link('schema:citation')}>
                    <BookOpen aria-hidden className="size-4 shrink-0" />
                    {m.recipe_step_cite({}, o)}
                  </a>
                )}
                {place.supports('rezics:relatedRecipe') && (
                  <a className={action} href={link('rezics:relatedRecipe')}>
                    <Link2 aria-hidden className="size-4 shrink-0" />
                    {m.recipe_step_related({}, o)}
                  </a>
                )}
                {!promoted && place.supports('rezics:recipeStep') && (
                  <a className={action} href={link('rezics:recipeStep')}>
                    <Plus aria-hidden className="size-4 shrink-0" />
                    {m.recipe_step_promote({}, o)}
                  </a>
                )}
              </div>
            </>
          )}
        </PopoverContent>
      </Popover>
      {links?.map((target) => (
        <a
          key={target.statement}
          className="ui-touch-target ms-2 inline-flex items-center gap-1 text-sm text-destination underline underline-offset-4"
          href={withSubjectVisitReturn(contextHref(subjectHref(target, locale).href, realm), href, locale)}
        >
          <Link2 aria-hidden className="size-3.5 shrink-0" />
          <bdi>{target.label}</bdi>
        </a>
      ))}
    </>
  );
}

export function RecipeInstructions({
  row,
  subject,
  related,
  locale,
  realm,
  address,
  documents,
  definitions,
}: {
  row: Stmt | undefined;
  subject: Subject;
  definitions: PublicationDefinitions;
  related: Related;
  locale: string;
  realm?: string | undefined;
  address?: string | undefined;
  documents?: unknown;
}) {
  const o = { locale: locale as never };
  const active = stepAt(address);
  const document = row && statementDocument(subject.id, row, documents);
  const content = row?.value.content;
  const language = isRecord(content) && typeof content.language === 'string' ? content.language : undefined;
  const steps = useMemo(
    () => (document && language ? instructionBlocks(document, language) : new Map<string, Instruction>()),
    [document, language],
  );
  const targets = useMemo(() => stepTargets(subject, related, locale), [subject, related, locale]);
  const supports = (property: string) =>
    !!definitions.types[subject.type]?.properties.includes(property) &&
    !!definitions.properties[property]?.qualifiers.includes('rezics:chapterLocator');
  const place = {
    id: subject.id,
    supports,
    label: pageText(subject.labels, locale).text,
    locale,
    context: subject.context,
    realm,
  };
  const missing = active && ![...steps.values()].some((step) => step.locator === active);
  return (
    <>
      {missing && (
        <p id={active} role="status" className="text-sm text-muted-foreground">
          {m.recipe_step_missing({}, o)}
        </p>
      )}
      {document ? (
        <DocumentValue
          document={document}
          lang={language}
          locale={locale}
          labels={{
            documentSpoiler: m.thread_reveal_spoiler({}, o),
            spoilerShow: '',
            cover: { withheld: '', reveal: '', credit: '', via: '' },
          }}
          renderTextBlockEnd={(id) => {
            const step = steps.get(id);
            return step ? (
              <StepActions
                key={step.locator}
                place={place}
                step={step}
                links={targets.get(step.locator)}
                active={active === step.locator}
              />
            ) : null;
          }}
        />
      ) : row ? (
        <span>{m.candidate_value_unavailable({}, o)}</span>
      ) : null}
    </>
  );
}
