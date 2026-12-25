import { ResourceIdentifier } from '../../resource-identifier';
import { languageName } from '../../subject/language';
import { ResourceDetails } from '../../resource-details';
import type { InitialSubject } from './create-subject';
import { m } from '../../paraglide/messages.js';

type EditableSubjectIdentity = Pick<InitialSubject, 'type' | 'labels' | 'descriptions' | 'aliases'> & {
  id: string;
};

export function CorrectionIdentityDetails({ subject, locale }: { subject: EditableSubjectIdentity; locale: string }) {
  const o = { locale: locale as never };
  const descriptions = subject.descriptions ?? {};
  const aliases = subject.aliases ?? {};
  const languages = new Set([...Object.keys(subject.labels), ...Object.keys(descriptions), ...Object.keys(aliases)]);
  const ordered = languages.delete(locale) ? [locale, ...languages] : [...languages];
  return (
    <ResourceDetails label={m.specialist_identity_reference({}, o)} locale={locale}>
      <h3 className="font-semibold">{m.specialist_identity_names({}, o)}</h3>
      <dl className="min-w-0 divide-y divide-border">
        {ordered.map((language) => (
          <div key={language} className="min-w-0 space-y-1 py-3 first:pt-0">
            <dt className="text-sm text-muted-foreground">{languageName(language, locale) ?? language}</dt>
            {subject.labels[language] && (
              <dd lang={language} dir="auto" className="min-w-0 whitespace-pre-wrap font-medium wrap-anywhere">
                {subject.labels[language]}
              </dd>
            )}
            {descriptions[language] && (
              <dd
                lang={language}
                dir="auto"
                className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] text-sm"
              >
                {descriptions[language]}
              </dd>
            )}
            {!!aliases[language]?.length && (
              <dd
                lang={language}
                dir="auto"
                className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] text-sm text-muted-foreground"
              >
                {aliases[language]!.map((alias, index) => (
                  <span key={index}>
                    {index > 0 && ' · '}
                    <bdi>{alias}</bdi>
                  </span>
                ))}
              </dd>
            )}
          </div>
        ))}
      </dl>
      <dl className="grid min-w-0 gap-3 border-t border-border pt-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-sm text-muted-foreground">{m.specialist_identity_subject_id({}, o)}</dt>
          <dd className="min-w-0">
            <ResourceIdentifier value={subject.id} locale={locale} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm text-muted-foreground">{m.specialist_identity_type({}, o)}</dt>
          <dd className="min-w-0">
            <code dir="ltr" className="select-text whitespace-normal break-words [overflow-wrap:anywhere]">
              {subject.type}
            </code>
          </dd>
        </div>
      </dl>
    </ResourceDetails>
  );
}
