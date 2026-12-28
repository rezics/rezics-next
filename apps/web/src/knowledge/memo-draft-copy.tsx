import { documentText, type DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { FileText } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { hasMemoSpoiler } from './memo-import-text';
import type { OrganizationDraft } from './memo-organization';
import { CopyDelivery } from './memo-visitor-delivery';
import { knowledgeControl } from './workspace';

type Labels = Record<'open' | 'paused' | 'unfinished' | 'notice', string>;
const labels: Record<Locale, Labels> = {
  en: {
    open: 'Current draft',
    paused: 'Paused draft',
    unfinished: 'Unfinished tag',
    notice: 'Keep this copy private. Making a copy won’t save a memo or confirm an earlier save.',
  },
  de: {
    open: 'Aktueller Entwurf',
    paused: 'Beiseitegelegter Entwurf',
    unfinished: 'Unfertiges Tag',
    notice: 'Bewahre die Kopie privat auf. Sie speichert kein Memo und bestätigt keinen früheren Speichervorgang.',
  },
  es: {
    open: 'Borrador actual',
    paused: 'Borrador apartado',
    unfinished: 'Etiqueta sin terminar',
    notice: 'Mantén esta copia en privado. Crear una copia no guarda la nota ni confirma un guardado anterior.',
  },
  fr: {
    open: 'Brouillon actuel',
    paused: 'Brouillon mis de côté',
    unfinished: 'Étiquette inachevée',
    notice:
      'Gardez cette copie en lieu sûr. Elle n’enregistre pas le mémo et ne confirme aucun enregistrement précédent.',
  },
  ja: {
    open: '編集中の下書き',
    paused: '保留中の下書き',
    unfinished: '入力途中のタグ',
    notice: 'コピーは非公開で保管してください。コピーしてもメモは保存されず、前回の保存結果も確認できません。',
  },
  ko: {
    open: '현재 초안',
    paused: '보관한 초안',
    unfinished: '입력 중인 태그',
    notice: '사본은 비공개로 보관하세요. 사본을 만들어도 메모가 저장되거나 이전 저장이 확인되지는 않습니다.',
  },
  'zh-Hans': {
    open: '当前草稿',
    paused: '暂放的草稿',
    unfinished: '未完成的标签',
    notice: '请妥善保管这份私人副本。制作副本不会保存备忘录，也不能确认上次是否保存成功。',
  },
  'zh-Hant': {
    open: '目前的草稿',
    paused: '暫放的草稿',
    unfinished: '未完成的標籤',
    notice: '請妥善保管這份私人副本。製作副本不會儲存備忘錄，也無法確認上次是否儲存成功。',
  },
};

type Source = {
  body: DocumentSnapshot;
  organization: OrganizationDraft;
  current: () => boolean;
  side: 'open' | 'paused';
};

// A human-readable copy of one editor snapshot. Never serialize a head, save intent or retry binding.
function PlainCopy({ body, organization, current, side }: Source) {
  const copy = useMemo(() => {
    const { pinned, input, tags } = organization;
    const lines = [
      (pinned ? '☑ ' : '☐ ') + m.notes_workspace_pinned(),
      m.notes_workspace_tags(),
      ...(tags.length ? tags.map((tag) => '• ' + tag) : ['—']),
    ];
    if (input) lines.push(labels[getLocale()].unfinished + ' · ' + input);
    // Keep the writing in view even when twelve labels fill the review on a phone.
    const text = [documentText(body), '', ...lines].join('\n');
    return {
      state: 'ready' as const,
      text,
      bytes: new TextEncoder().encode(text),
      filename: `draft-${side}-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`,
      mediaType: 'text/plain;charset=utf-8',
    };
  }, [body, organization, side]);
  return <CopyDelivery result={copy} json={false} current={current} />;
}

export function MemoDraftCopy(source: Source) {
  const { body, side, current } = source;
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const copy = labels[getLocale()];
  const title = copy[side];
  return (
    <>
      <Button
        ref={button}
        variant="outline"
        className={knowledgeControl}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!current()) return;
          setRevealed(false);
          setOpen(true);
        }}
      >
        <FileText aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={copy.notice}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => button.current ?? false}
      >
        {open && current() && (
          <div className="space-y-3 text-sm">
            <p>{m.notes_visitor_format()}</p>
            {!revealed && hasMemoSpoiler(body.doc) ? (
              <Button className={knowledgeControl} onClick={() => current() && setRevealed(true)}>
                {m.notes_export_spoilers()}
              </Button>
            ) : (
              <PlainCopy {...source} />
            )}
          </div>
        )}
      </ResponsiveDialog>
    </>
  );
}
