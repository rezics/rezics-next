import type { TemplateCard } from '@rezics/document/template-library';
import { Button } from '@rezics/ui/shadcn/button';
import { Archive } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import { archiveTemplate } from './api';
import { actionClass, templateFailure, useTemplateVisit } from './visit';

export function TemplateArchiveDownload({ card }: { card: TemplateCard }) {
  const visit = useTemplateVisit();
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, show] = useState('');
  useEffect(() => {
    show('');
    setPending(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [card.id, card.revision]);
  if (!card.editable || !visit.signedIn) return null;
  async function download() {
    if (request.current || !visit.current()) return;
    const active = new AbortController();
    request.current = active;
    setPending(true);
    show('');
    try {
      const archive = await archiveTemplate({ id: card.id, revision: card.revision }, active.signal);
      if (request.current !== active || !visit.current()) return;
      if (archive.id !== card.id || archive.revision !== card.revision) throw new Error('Changed template revision');
      const blob = new Blob([JSON.stringify(archive)], { type: 'application/json' });
      downloadLocalBlob(blob, 'rezics-template-' + card.id + '-v' + card.revision + '.json');
    } catch (error) {
      if (request.current === active && visit.current()) show(templateFailure(error));
    } finally {
      if (request.current === active) {
        request.current = null;
        setPending(false);
      }
    }
  }
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      <Button
        variant="ghost"
        size="sm"
        type="button"
        className={actionClass}
        disabled={pending}
        onClick={() => void download()}
      >
        <Archive aria-hidden />
        {pending ? m.candidate_loading() : m.tpl_gallery_archive_download({ revision: card.revision })}
      </Button>
      {failure ? (
        <span role="alert" className="text-sm text-destructive">
          {failure}
        </span>
      ) : null}
    </span>
  );
}
