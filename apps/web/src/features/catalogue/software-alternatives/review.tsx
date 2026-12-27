import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../candidate-context';
import { comparisonHref, requirementFields } from '../subject-comparison/address';
import { useComparison } from '../subject-comparison/picker';
import { comparisonPresentation } from '../subject-comparison/presentation';
import { requirementChoices } from '../subject-comparison/requirements';
import { ComparisonTable } from '../subject-comparison/table';
import type { Needs } from './finder';
import type { Results } from '../../../search/software-releases';

type Props = {
  id: string;
  locale: string;
  current: () => boolean;
  back: () => void;
  candidate: Results['rows'][number];
  needs: Needs;
  keep: ReactNode;
};

export function Review({ id, locale, current, back, candidate, needs, keep }: Props) {
  const o = { locale: locale as never };
  const route = { left: id, right: candidate.id };
  const { selection, compare, panel, input, preview, remember } = useComparison({
    locale,
    current,
    context: candidateContext,
    reader: null,
    route,
  });
  const pair = selection?.state === 'ready' ? selection.pair : undefined;
  const releases = pair && [pair.left, pair.right].every((record) => record.software && record.fields?.version);
  const exact =
    pair &&
    [...pair.left.facts, ...pair.right.facts].find(
      (fact) => fact.property === requirementFields.license && fact.value.text === needs.license,
    );
  const license =
    pair && exact
      ? requirementChoices(pair, locale, 'license', true)[0]?.options.find((option) => option.key === exact.value.key)
      : undefined;
  const fields = [
    'application',
    'version',
    license ? 'license.' + license.value : 'license',
    'distribution',
    'notes',
    'files',
  ].join('-');
  const mentions = [
    candidate.title.text,
    candidate.description.text,
    ...(pair?.right.facts ?? [])
      .filter((fact) => fact.property === requirementFields.files || fact.property === requirementFields.notes)
      .map((fact) => fact.value.text),
  ];
  const checks = [...new Set([needs.text, needs.system].filter(Boolean))];

  const clues = Map.groupBy(checks, (term) =>
    mentions.find((value) => value.toLowerCase().includes(term.toLowerCase())),
  );
  return (
    <div
      className="grid min-w-0 gap-2 [--shell-header-height:0px] [@media(min-height:32rem)]:[--shell-header-height:3.25rem] [&_thead]:bg-popover"
      ref={panel}
    >
      <div className="z-20 flex flex-wrap justify-between gap-1 bg-popover pb-2 [@media(min-height:32rem)]:sticky top-0">
        <Button type="button" id={input} onClick={back} variant="outline" className="ui-control-sm w-fit">
          <ArrowLeft aria-hidden />
          {m.software_alt_back({}, o)}
        </Button>
        {keep}
      </div>
      {!selection || selection.state === 'loading' ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !pair || !releases || selection.state !== 'ready' ? (
        <div className="space-y-2">
          <p role="alert">{m.subject_compare_failed({}, o)}</p>
          <Button variant="outline" onClick={() => void compare(id, candidate.id, 'control')}>
            {m.subject_section_retry({}, o)}
          </Button>
        </div>
      ) : (
        <>
          {checks.length > 0 && (
            <div className="space-y-1">
              <h3 className="font-semibold">
                {m.software_alt_clues({ title: pair.right.title.text || m.subject_value_unlabelled({}, o) }, o)}
              </h3>
              <dl>
                {[...clues].map(([line, terms]) => (
                  <div key={terms[0]} className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:gap-3">
                    <dt className="font-medium">
                      <bdi>{terms.join(' · ')}</bdi>
                    </dt>
                    <dd dir="auto">{line || m.software_alt_absent({}, o)}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-muted-foreground">{m.software_alt_limits({}, o)}</p>
            </div>
          )}
          {needs.license && !license && <p>{m.software_alt_missing({ license: needs.license }, o)}</p>}
          <ComparisonTable
            presentation={comparisonPresentation(pair, locale, 'all', candidateContext, undefined, fields)}
            returning={selection.returning}
            preview={preview.current}
            remember={remember}
            refresh={(origin) => void compare(id, candidate.id, origin)}
            tools={
              <a
                href={comparisonHref(locale, { ...route, needs: fields })}
                className="ui-touch-target inline-flex items-center gap-1 font-medium text-destination hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                {m.subject_compare_link({}, o)}
                <ArrowUpRight className="size-4" aria-hidden />
                <span className="sr-only">{m.catalogue_context_new_tab({}, o)}</span>
              </a>
            }
          />
        </>
      )}
    </div>
  );
}
