import type { Locale } from '../paraglide/runtime.js';

type MemoCopy = { sources: string; review: string; start: string; pause: string; full: string };

const messages: Record<Locale, MemoCopy> = {
  en: {
    sources: 'Sources',
    review: 'Edit the new private memo before you save it.',
    start: 'Open in editor',
    pause: 'Set aside draft and open memo',
    full: 'You already have a draft set aside. Save the open memo or discard the draft you set aside first.',
  },
  de: {
    sources: 'Quellen',
    review: 'Du kannst die neue private Notiz vor dem Speichern bearbeiten.',
    start: 'Im Editor öffnen',
    pause: 'Entwurf beiseitelegen und Notiz öffnen',
    full: 'Du hast schon einen Entwurf beiseitegelegt. Speichere zuerst die offene Notiz oder verwirf den beiseitegelegten Entwurf.',
  },
  es: {
    sources: 'Fuentes',
    review: 'Puedes editar la nueva nota privada antes de guardarla.',
    start: 'Abrir en el editor',
    pause: 'Apartar el borrador y abrir la nota',
    full: 'Ya tienes un borrador aparte. Guarda la nota abierta o descarta el borrador que apartaste.',
  },
  fr: {
    sources: 'Sources',
    review: 'Vous pouvez modifier le nouveau mémo privé avant de l’enregistrer.',
    start: 'Ouvrir dans l’éditeur',
    pause: 'Mettre le brouillon de côté et ouvrir le mémo',
    full: 'Vous avez déjà un brouillon de côté. Enregistrez le mémo ouvert ou supprimez le brouillon mis de côté.',
  },
  ja: {
    sources: '出典',
    review: '新しい非公開メモは保存前に編集できます。',
    start: 'エディターで開く',
    pause: '下書きを保留してメモを開く',
    full: '保留中の下書きがあります。先に編集中のメモを保存するか、保留中の下書きを破棄してください。',
  },
  ko: {
    sources: '출처',
    review: '새 비공개 메모를 저장하기 전에 편집할 수 있습니다.',
    start: '편집기에서 열기',
    pause: '초안을 잠시 보관하고 메모 열기',
    full: '이미 잠시 보관한 초안이 있습니다. 먼저 열린 메모를 저장하거나 잠시 보관한 초안을 삭제하세요.',
  },
  'zh-Hans': {
    sources: '来源',
    review: '保存前可以编辑这条新的私密随记。',
    start: '在编辑器中打开',
    pause: '暂放草稿并打开随记',
    full: '已有一份暂放的草稿。请先保存当前随记或丢弃暂放的草稿。',
  },
  'zh-Hant': {
    sources: '來源',
    review: '儲存前可以編輯這則新的私人隨記。',
    start: '在編輯器中開啟',
    pause: '暫放草稿並開啟隨記',
    full: '已有一份暫放的草稿。請先儲存目前的隨記或捨棄暫放的草稿。',
  },
};

export function connectMemoCopy(locale: string) {
  return messages[locale as Locale] ?? messages.en;
}
