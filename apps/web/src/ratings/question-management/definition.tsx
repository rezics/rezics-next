import { ExternalLink } from 'lucide-react';
import { DefinitionTextField } from '../question-definition-field';
import { realmHomePath } from '../../community/realm-destination';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { grainLabel } from '../question-presentation';
import type { QuestionDefinitionInput } from './types';

export { DefinitionTextField };

export function QuestionPublication({ realmId }: { realmId: string }) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3">
        <span className="font-medium">{m.realm_review_realm()}</span>
        <a
          className="inline-flex min-h-9 items-center gap-1 underline underline-offset-4"
          href={`/${getLocale()}${realmHomePath(realmId)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.my_realms_open()}
          <ExternalLink className="size-3.5" aria-hidden />
          <span className="sr-only">{m.catalogue_context_new_tab()}</span>
        </a>
        <ResourceIdentifier full value={realmId} label={m.realm_review_realm()} className="w-full @lg:w-auto" />
      </div>
      <p className="max-w-prose leading-relaxed">{m.realm_question_immutable_notice()}</p>
    </div>
  );
}

export function ScoreChoices({
  scale,
  summary = false,
}: {
  scale: QuestionDefinitionInput['scale'];
  summary?: boolean;
}) {
  const { min, max, displayStep } = scale;
  const count = (max - min) / displayStep + 1;
  const number = new Intl.NumberFormat(getLocale());
  const valid = Number.isSafeInteger(count) && count >= 1 && count <= 21;
  return (
    <>
      {(summary || !valid) && (
        <span className="tabular-nums">
          {m.rating_native_scale({
            min: number.format(min),
            max: number.format(max),
            step: number.format(displayStep),
          })}
        </span>
      )}
      {valid && (
        <ol
          aria-label={m.realm_question_management_units()}
          className="flex w-fit max-w-full flex-wrap gap-y-1 rounded-md bg-muted p-1 text-sm font-medium tabular-nums"
        >
          {Array.from({ length: count }, (_, index) => (
            <li className="min-w-7 px-1 py-0.5 text-center" key={index}>
              {number.format(min + index * displayStep)}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function DefinitionReview({ definition }: { definition: QuestionDefinitionInput }) {
  const { label, grain, meaning, scale } = definition;
  return (
    <div className="space-y-4 border-y py-4">
      <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-2 sm:grid sm:grid-cols-2 sm:gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{m.rw_governance_caption()}</p>
          <h3 className="text-xl font-semibold leading-snug sm:text-2xl">
            <bdi>{label}</bdi>
          </h3>
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{m.realm_question_grain()}</p>
          <p>{grainLabel(grain)}</p>
        </div>
      </div>
      <dl className="space-y-4">
        <div className="space-y-1">
          <dt className="text-sm font-medium text-muted-foreground">{m.realm_question_management_meaning()}</dt>
          <dd className="max-w-prose whitespace-pre-wrap leading-relaxed" dir="auto">
            {meaning}
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-sm font-medium text-muted-foreground">{m.realm_question_management_units()}</dt>
          <dd className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <ScoreChoices scale={scale} summary />
          </dd>
          <dd className="text-sm text-muted-foreground">
            {m.realm_question_scale_direction()} {scale.min === 0 && m.realm_question_management_zero()}
          </dd>
        </div>
      </dl>
    </div>
  );
}
