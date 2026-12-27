import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../candidate-context';
import { comparisonHref, requirementFields } from '../subject-comparison/address';
import { useComparison } from '../subject-comparison/picker';
import { comparisonPresentation } from '../subject-comparison/presentation';
import { requirementChoices } from '../subject-comparison/requirements';
import { ComparisonTable } from '../subject-comparison/table';
import type { Needs } from './finder';
import type { Results } from './search';

type Props = {
  id: string;
  locale: string;
  current: () => boolean;
  back: () => void;
  candidate: Results['rows'][number];
  needs: Needs;
};

export function Review({ id, locale, current, back, candidate, needs }: Props) {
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
  const license =
    pair && needs.license
      ? requirementChoices(pair, locale, 'license', true)[0]?.options.find((option) => option.label === needs.license)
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

  return (
    <div className="grid min-w-0 gap-3 [--shell-header-height:0px]" ref={panel}>
      <Button type="button" id={input} onClick={back} variant="outline" className="ui-control-sm w-fit">
        <ArrowLeft aria-hidden />
        {m.software_alt_back({}, o)}
      </Button>
      {!selection || selection.state === 'loading' ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !releases || selection.state !== 'ready' ? (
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
              <ul>
                {checks.map((term) => {
                  const line = mentions.find((value) => value.toLowerCase().includes(term.toLowerCase()));
                  return (
                    <li key={term} className="flex flex-wrap gap-x-3 py-1">
                      <bdi className="font-medium">{term}</bdi>
                      <bdi className="min-w-40 flex-1">{line || m.software_alt_absent({}, o)}</bdi>
                    </li>
                  );
                })}
              </ul>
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
