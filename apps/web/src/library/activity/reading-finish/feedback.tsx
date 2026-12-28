import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { ReadingFeedbackAction } from '../../reading-signals/action';
import type { SubjectReference } from '../../subject-ref';
import { displayLibraryTitle } from '../../title';
import type { ProgressSessionCore } from '../progress/progress-reads';
import { bookReading } from './target';

type Props = Pick<ProgressSessionCore, 'subjectId' | 'versionSubjectId' | 'versionSubject'> & {
  subject: SubjectReference | ProgressSessionCore['subject'];
};

function namedTarget({ id, type, label }: NonNullable<Props['subject']>) {
  const title = displayLibraryTitle(label, getLocale());
  const text = title.text.trim();
  return text && text !== id ? { id, type, title } : null;
}

export function ReadingFeedbackTarget({ subjectId, subject, versionSubjectId, versionSubject }: Props) {
  if (!subject || subject.id !== subjectId || !bookReading(subject.type)) return null;
  const original = namedTarget(subject);
  if (!original) return null;

  // A progress version is reader-selected. Even an admitted edition does not establish a catalogue relationship.
  const edition =
    versionSubjectId &&
    versionSubjectId !== subjectId &&
    versionSubject &&
    versionSubject.id === versionSubjectId &&
    versionSubject.type === 'bf:Instance'
      ? namedTarget(versionSubject)
      : null;
  const { id, type, title } = edition ?? original;
  const scope = type === 'bf:Instance' ? m.library_entry_target_edition() : m.library_entry_target_work();
  const peers = edition ? [subjectId] : [];
  const name = [scope, shortenIdentifier(id, peers), title.text].join(' · ');
  return (
    <div role="group" aria-label={name} className="grid min-w-0 gap-2 text-sm wrap-anywhere has-[>div:empty]:hidden">
      <p className="text-muted-foreground">
        {edition
          ? m.reading_finish_feedback_version({ title: original.title.text })
          : m.reading_finish_feedback_subject()}
      </p>
      <p className="flex min-w-0 flex-wrap items-center gap-1 font-medium">
        {scope} · <bdi lang={title.lang}>{title.text}</bdi>
        <ResourceIdentifier value={id} peers={peers} label={scope} />
      </p>
      <div>
        <ReadingFeedbackAction subjectId={id} title={name} />
      </div>
    </div>
  );
}
