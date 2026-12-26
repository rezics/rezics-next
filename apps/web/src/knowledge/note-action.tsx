import { Plus } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { usePrivateNoteEntry } from './note-entry';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { useSession } from '../session/query';
import { isKnowledgeId } from './private-knowledge';
import { knowledgeLink } from './workspace';

export function KnowledgeSubjectNoteAction({
  subjectId,
  locale,
  citation,
}: {
  subjectId: string;
  locale: string;
  citation?: string;
}) {
  return useSubjectNoteAction(locale)(subjectId, citation);
}

export function useSubjectNoteAction(locale: string) {
  const session = useSession();
  const canWriteNote = usePrivateNoteEntry();
  return (subjectId: string, citation?: string) => {
    if (!isKnowledgeId(subjectId)) return null;
    const search = { subjectId, ...(citation ? { citation } : {}) };
    const className = `${knowledgeLink} min-h-11 gap-1`;
    const action = (
      <>
        <Plus aria-hidden className="size-4" />
        {citation
          ? m.knowledge_reference_note({}, { locale: locale as never })
          : m.knowledge_private_create_kind({}, { locale: locale as never })}
      </>
    );
    if (session.state === 'signed-out') {
      const path = `/${locale}/knowledge/new?${new URLSearchParams(search)}`;
      return (
        <a href={websiteSignInHref(path)} className={className}>
          {action}
        </a>
      );
    }
    if (session.state !== 'signed-in' || !session.subject || !session.csrfToken || !canWriteNote) return null;
    return (
      <Link to="/knowledge/new" search={search} preload={false} className={className}>
        {action}
      </Link>
    );
  };
}
