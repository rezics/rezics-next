import { ChoiceField } from '@rezics/ui/choice-field';
import { ArrowRightLeft, MessagesSquare } from 'lucide-react';
import { lazy, Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { useSession } from '../../../session/query';
import { PageHeading, ProductHeading } from '../../../shell/page-heading';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import { FicLink } from '../fic-link';
import { candidateContext } from '../candidate-context';
import { CopyLink } from '../../../media/copy-link';
import { comparisonHref, type ComparisonSearch, type ComparisonView } from './address';
import { ComparisonPanels } from './edition-panels';
import { ComparisonExport } from './export';
import { comparisonPresentation, comparisonViews } from './presentation';
import { ComparisonFinder } from './finder';
import { Reload, useComparison } from './picker';
import { RequirementsEditor } from './requirements-editor';
import { ComparisonSetup } from './setup';
import { storyTaskNames } from './story-names';
import { ComparisonTable } from './table';

const ComparisonResearch = lazy(() => import('./research-visit'));
const StoryComparison = lazy(() => import('./endings/workspace'));

export { comparisonSearch } from './address';

type Props = {
  locale: string;
  search: ComparisonSearch;
  changing: boolean;
  navigate: (next: ComparisonSearch, replace: boolean) => Promise<void>;
};

function StartOver({ locale }: { locale: string }) {
  return (
    <a
      className="ui-touch-target inline-flex items-center text-sm font-medium text-destination underline-offset-4 hover:underline focus-visible:underline"
      href={comparisonHref(locale)}
    >
      {m.subject_compare_reset({}, { locale: locale as never })}
    </a>
  );
}

export function InvalidComparison({ locale }: { locale: string }) {
  const o = { locale: locale as never };
  return (
    <div className="max-w-prose space-y-3">
      <PageHeading className="text-2xl sm:text-3xl">{m.not_found_heading({}, o)}</PageHeading>
      <p>{m.subject_compare_bad_address({}, o)}</p>
      <StartOver locale={locale} />
    </div>
  );
}

export function ComparisonPage(props: Props) {
  const session = useSession();
  const { locale, search } = props;
  if (search.left && search.left === search.right) {
    const o = { locale: locale as never };
    return (
      <div className="max-w-prose space-y-3">
        <PageHeading className="text-2xl sm:text-3xl">{m.subject_compare_title({}, o)}</PageHeading>
        <p>{m.subject_compare_equal({}, o)}</p>
        <div className="flex flex-wrap gap-4">
          <Button
            type="button"
            className="ui-control"
            onClick={() => {
              if (search.left)
                void props.navigate({ left: search.left, ...(search.view && { view: search.view }) }, true);
            }}
          >
            {m.subject_compare_change_second({}, o)}
          </Button>
          <StartOver locale={locale} />
        </div>
      </div>
    );
  }
  if (session.state === 'unknown') return <p role="status">{m.candidate_loading({}, { locale: locale as never })}</p>;
  if (session.state === 'unavailable' || (session.state === 'signed-in' && !session.subject))
    return <Reload locale={locale} />;
  return <Observed {...props} viewer={session.state === 'signed-in' ? (session.subject ?? null) : null} />;
}

function Observed({ viewer, ...props }: Props & { viewer: string | null }) {
  const lifetime = useSubjectCommunityReading({
    source: props.locale,
    descriptor: props.locale,
    reader: viewer,
  });
  if (!lifetime.available) return <Reload locale={props.locale} />;
  if (props.search.story) {
    const { search, locale, changing, navigate } = props;
    const pending = <p role="status">{m.candidate_loading({}, { locale: locale as never })}</p>;
    if (changing) return pending;
    return (
      <Suspense fallback={pending}>
        <StoryComparison
          key={[lifetime.key, search.left, search.right].join('.')}
          locale={locale as Locale}
          owner={viewer}
          current={lifetime.isCurrent}
          mode={props.search.story}
          search={search}
          navigate={navigate}
        />
      </Suspense>
    );
  }
  return <Reading key={lifetime.key} {...props} current={lifetime.isCurrent} />;
}

function Reading({ locale, search, navigate, current, changing }: Props & { current: () => boolean }) {
  const o = { locale: locale as never };
  const { left, right, view = 'all', needs } = search;
  const { selection, compare, panel, input, preview, remember } = useComparison({
    locale,
    current,
    context: candidateContext,
    reader: null,
    route: search,
    // A suggestion can be personal. Admit both anonymous readings before changing the public address.
    onAdmit: (id, other) =>
      id !== left || other !== right ? navigate({ ...search, left: id, right: other }, false) : undefined,
  });
  const finderId = useId();
  const href = comparisonHref(locale, search);
  const [research, openResearch] = useState<string>();
  const ask = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  useLayoutEffect(() => {
    if (research && (changing || research !== href)) openResearch(undefined);
    if (returning.current && !research && ask.current) {
      returning.current = false;
      ask.current.focus();
    }
  }, [changing, href, research, selection]);
  if (changing) return <p role="status">{m.candidate_loading({}, o)}</p>;
  const ready = selection?.state === 'ready' && selection.pair.left.id === left && selection.pair.right.id === right;
  const presentation = ready
    ? comparisonPresentation(selection.pair, locale, view, candidateContext, undefined, needs)
    : undefined;
  const failed = selection?.state === 'failed';
  const setup = !left || !right;
  const viewChoice = (
    <ChoiceField<ComparisonView>
      id={input}
      aria-label={m.subject_compare_view({}, o)}
      className={
        ready && (selection.pair.left.fields || selection.pair.right.fields)
          ? 'max-w-full flex-[1_1_10rem] sm:max-w-xs'
          : 'max-w-full flex-1 sm:max-w-xs'
      }
      wrap
      items={comparisonViews(locale)}
      value={view}
      onValueChange={(next) => {
        const pair = { ...(left && { left }), ...(right && { right }) };
        if (current()) void navigate({ ...pair, ...(next === 'all' ? {} : { view: next }) }, true);
      }}
    />
  );

  function change(side: 'left' | 'right') {
    const label = side === 'left' ? m.subject_compare_change_first({}, o) : m.subject_compare_change_second({}, o);
    const title = ready ? selection.pair[side].title : undefined;
    const first = failed ? selection.id : left;
    const second = failed ? selection.other : right;
    if (!first || !second) return null;
    return (
      <Dialog>
        <DialogTrigger render={<Button className="ui-control-sm" type="button" variant="outline" aria-label={label} />}>
          {failed ? label : m.subject_compare_change({}, o)}
        </DialogTrigger>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>{label}</DialogTitle>
          {title?.text && (
            <DialogDescription className="wrap-anywhere" lang={title.lang}>
              {title.text}
            </DialogDescription>
          )}
          <ComparisonFinder
            label={label}
            input={finderId + side}
            locale={locale}
            current={current}
            exclude={[side === 'left' ? second : first]}
            choose={(choice) =>
              void compare(
                side === 'left' ? choice.id : first,
                side === 'right' ? choice.id : second,
                undefined,
                choice,
              )
            }
          />
          <DialogClose render={<Button type="button" className="ui-control w-fit" variant="outline" />}>
            {m.action_cancel({}, o)}
          </DialogClose>
        </DialogContent>
      </Dialog>
    );
  }

  if (research === href && left && right) {
    return (
      <Suspense fallback={<p role="status">{m.candidate_loading({}, o)}</p>}>
        <ComparisonResearch
          presentation={presentation}
          failed={failed}
          current={current}
          refresh={() => void compare(left, right)}
          close={() => {
            returning.current = true;
            openResearch(undefined);
          }}
        />
      </Suspense>
    );
  }
  const actions = presentation && (
    <>
      <CopyLink key={href} href={href} />
      <ComparisonExport key={href + '.export'} presentation={presentation} current={current} />
      {presentation.records.every((record) => record.source) &&
        presentation.sections.some(({ rows }) =>
          rows.some(({ left, right }) => left.some((fact) => fact.assertion) || right.some((fact) => fact.assertion)),
        ) && (
          <Button
            ref={ask}
            type="button"
            size="sm"
            variant="outline"
            className="ui-control"
            onClick={() => current() && openResearch(href)}
          >
            <MessagesSquare aria-hidden />
            {m.ai_handoff_comparison_action({}, o)}
          </Button>
        )}
    </>
  );
  const editions = presentation?.records.every((record) => record.edition);
  return (
    <div className="min-w-0 space-y-4 wrap-anywhere" ref={panel}>
      {setup && !selection ? (
        <ProductHeading product="compare" />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeading className="text-2xl sm:text-3xl">{m.subject_compare_title({}, o)}</PageHeading>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            {failed && <StartOver locale={locale} />}
            {!editions && actions}
          </div>
        </div>
      )}
      {setup && !selection && (
        <ComparisonSetup
          key={[left, right].join('.')}
          locale={locale}
          current={current}
          search={search}
          view={viewChoice}
          submit={(first, second) => void compare(first, second, 'control')}
        />
      )}
      {(!setup || selection) && (
        <p role="status" className={ready ? 'sr-only' : undefined}>
          {ready
            ? m.subject_compare_ready({}, o)
            : failed
              ? m.subject_compare_failed({}, o)
              : m.candidate_loading({}, o)}
        </p>
      )}
      {failed && (
        <div className="flex flex-wrap gap-3">
          <Button
            id={input}
            type="button"
            className="ui-control"
            onClick={() => void compare(selection.id, selection.other, 'control')}
          >
            {m.subject_section_retry({}, o)}
          </Button>
          {change('left')}
          {change('right')}
        </div>
      )}
      {ready && presentation && left && right && (
        <ComparisonPanels presentation={presentation} actions={actions}>
          <ComparisonTable
            returning={selection.returning}
            preview={preview.current}
            remember={remember}
            refresh={(origin) => void compare(left, right, origin)}
            change={(side) => {
              const entry = selection.pair[side];
              return (
                <>
                  {change(side)}
                  {entry.typeId && (
                    <FicLink
                      id={entry.id}
                      type={entry.typeId}
                      context={candidateContext}
                      locale={locale}
                      inline
                      title={entry.title.text}
                    />
                  )}
                </>
              );
            }}
            presentation={presentation}
            tools={
              <>
                {!needs && viewChoice}
                <RequirementsEditor
                  input={input}
                  locale={locale}
                  needs={needs}
                  pair={selection.pair}
                  apply={(next) => {
                    if (current()) void navigate({ ...search, needs: next }, true);
                  }}
                />
                {needs && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control-sm h-auto max-w-full whitespace-normal"
                    onClick={() => {
                      if (current())
                        void navigate({ left, right, view }, true).then(() => document.getElementById(input)?.focus());
                    }}
                  >
                    {m.subject_compare_need_back(
                      { view: comparisonViews(locale).find((item) => item.value === view)!.label },
                      o,
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  className="ui-control-sm"
                  variant="outline"
                  onClick={() => void compare(right, left, 'control')}
                >
                  <ArrowRightLeft aria-hidden />
                  {m.subject_compare_swap({}, o)}
                </Button>
              </>
            }
          />
        </ComparisonPanels>
      )}
      {(ready || (setup && !selection)) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-2">
          {(['find', 'routes'] as const).map((story) => (
            <a
              key={story}
              className="ui-touch-target inline-flex items-center text-sm font-medium text-destination underline-offset-4 hover:underline"
              href={comparisonHref(locale, { story, ...(left && { left }), ...(right && { right }) })}
            >
              {storyTaskNames[locale as Locale][story]}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
