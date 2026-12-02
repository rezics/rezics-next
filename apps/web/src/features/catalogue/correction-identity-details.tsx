import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { InitialSubject } from './create-subject';
import { m } from '../../paraglide/messages.js';

type EditableSubjectIdentity = Pick<InitialSubject, 'type' | 'labels' | 'descriptions' | 'aliases'> & {
  id: string;
};

export function CorrectionIdentityDetails({ subject, locale }: { subject: EditableSubjectIdentity; locale: string }) {
  const o = { locale: locale as never };
  const descriptions = subject.descriptions ?? {};
  const aliases = subject.aliases ?? {};
  return (
    <>
      <details className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] space-y-3">
        <NativeDisclosureSummary className="min-h-7 cursor-pointer whitespace-normal break-words [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.specialist_identity_names({}, o)}
        </NativeDisclosureSummary>
        <dl className="mt-3 min-w-0 space-y-3">
          {Array.from(
            new Set([...Object.keys(subject.labels), ...Object.keys(descriptions), ...Object.keys(aliases)]),
          ).map((language) => (
            <div key={language} className="min-w-0">
              <dt className="text-sm text-muted-foreground">{language}</dt>
              <dd lang={language} className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">
                {subject.labels[language]}
              </dd>
              {descriptions[language] && (
                <dd
                  lang={language}
                  className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] text-sm"
                >
                  {descriptions[language]}
                </dd>
              )}
              {!!aliases[language]?.length && (
                <dd
                  lang={language}
                  className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] text-sm text-muted-foreground"
                >
                  {aliases[language]!.join(' · ')}
                </dd>
              )}
            </div>
          ))}
        </dl>
      </details>
      <details className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere] space-y-3 border-t border-border pt-4">
        <NativeDisclosureSummary className="min-h-7 cursor-pointer whitespace-normal break-words [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {m.specialist_identity_reference({}, o)}
        </NativeDisclosureSummary>
        <dl className="mt-3 min-w-0 space-y-3">
          <div className="min-w-0">
            <dt className="text-sm text-muted-foreground">{m.specialist_identity_subject_id({}, o)}</dt>
            <dd className="min-w-0">
              <code dir="ltr" className="select-text whitespace-normal break-words [overflow-wrap:anywhere]">
                {subject.id}
              </code>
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
      </details>
    </>
  );
}
