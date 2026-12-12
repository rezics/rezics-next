import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import type { LabelComparison } from './encyclopedia-label-read';
import { EncyclopediaTasks, taskLink, type EncyclopediaSelection } from './encyclopedia-tasks';

function Language({ tag, locale }: { tag: string; locale: string }) {
  const name = languageName(tag, locale);
  return (
    <span className="text-xs text-muted-foreground">
      {name && name !== tag ? `${name} · ` : null}
      <bdi>{tag}</bdi>
    </span>
  );
}

function CompareNames({
  reading,
  position,
  locale,
  current,
}: Pick<EncyclopediaSelection, 'locale' | 'current'> & { reading: LabelComparison; position: number }) {
  const mark = useId();
  const [reviewed, setReviewed] = useState(false);
  const { revision, local, aliases, others, href, editing } = reading;
  const options = { locale };
  const entry = m.gapnewcomer_entry({ number: position }, options);
  const hint = (
    <span className="sr-only">
      {' '}
      {entry} · {m.catalogue_context_new_tab({}, options)}
    </span>
  );
  return (
    <>
      <h4 className="font-medium">
        {entry} · {m.changes_revision({ revision }, options)}
      </h4>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <Language tag={locale} locale={locale} />
          <p>
            {local ? (
              <bdi className="whitespace-pre-wrap font-medium" lang={locale}>
                {local}
              </bdi>
            ) : (
              m.gaplabels_no_local({}, options)
            )}
          </p>
          {aliases.length > 0 && (
            <>
              <p className="mt-1 text-xs text-muted-foreground">{m.changes_aliases({}, options)}</p>
              <ul className="list-disc ps-4">
                {aliases.map((alias) => (
                  <li key={alias}>
                    <bdi className="whitespace-pre-wrap" lang={locale}>
                      {alias}
                    </bdi>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        {others.length ? (
          <ul className="min-w-0 space-y-1 border-s-2 ps-3">
            {others.map(({ language, name }) => (
              <li key={language}>
                <Language tag={language} locale={locale} />
                <p>
                  <bdi className="whitespace-pre-wrap" lang={language}>
                    {name}
                  </bdi>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{m.gaplabels_no_other({}, options)}</p>
        )}
      </div>
      {editing === 'denied' && <p>{m.credit_correction_denied({}, options)}</p>}
      {editing === 'unavailable' && <p>{m.changes_correction_unavailable({}, options)}</p>}
      <div className="flex flex-wrap items-center gap-x-4">
        <a className={taskLink} href={href} target="_blank" rel="noopener noreferrer">
          {editing === 'profile' ? m.catalogue_terms_profile({}, options) : m.wikidesk_read({}, options)}
          {hint}
        </a>
        {editing === 'allowed' && (
          <a className={taskLink} href={`${href}/terms`} target="_blank" rel="noopener noreferrer">
            {m.gaplabels_edit({ language: languageName(locale, locale) ?? locale }, options)}
            {hint}
          </a>
        )}
        {(local || aliases.length > 0 || others.length > 0) && (
          <Field orientation="horizontal" className="w-fit min-w-0 max-w-full gap-2">
            <Checkbox
              id={mark}
              checked={reviewed}
              onCheckedChange={(value) => {
                if (current()) setReviewed(value === true);
              }}
            />
            <FieldLabel className="min-h-11 min-w-0 whitespace-normal" htmlFor={mark}>
              {m.gaplabels_reviewed({}, options)}
              <span className="sr-only"> {entry}</span>
            </FieldLabel>
          </Field>
        )}
      </div>
    </>
  );
}

export function EncyclopediaLabels(selection: EncyclopediaSelection) {
  const { locale, current } = selection;
  const options = { locale };
  return (
    <EncyclopediaTasks<LabelComparison>
      selection={selection}
      headingText={m.gaplabels_title({}, options)}
      scope={m.gaplabels_scope({}, options)}
      action={m.gaplabels_check({}, options)}
      guide={{ when: () => true, text: m.gaplabels_guide({}, options) }}
      read={async (request) => (await import('./encyclopedia-label-read')).readLabelComparison(request)}
    >
      {(reading, position) => <CompareNames reading={reading} position={position} locale={locale} current={current} />}
    </EncyclopediaTasks>
  );
}
