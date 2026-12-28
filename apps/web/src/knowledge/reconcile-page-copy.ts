import type { Locale } from '../paraglide/runtime.js';

const en = {
  scope:
    'Start from the current save. Choose the wording for each change, then review and edit the draft before saving.',
  mine: 'With my change',
  both: 'Keep both changes',
  passage: 'The dotted underline shows which part you’re choosing.',
};

export const reconcilePageCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    scope: '以目前儲存的版本為底，逐一選擇要保留的文字。儲存前還能預覽和編輯草稿。',
    mine: '套用我的修改',
    both: '保留兩處修改',
    passage: '虛線標示的部分是這次要選擇的文字。',
  },
  'zh-Hans': {
    scope: '以当前保存的版本为基础，逐处选择要保留的文字。保存前还可以预览和编辑草稿。',
    mine: '应用我的修改',
    both: '保留两处修改',
    passage: '虚线标出的是这次要选择的文字。',
  },
  de: {
    scope:
      'Wähle für jede Änderung den Wortlaut. Grundlage ist die aktuelle Fassung. Du kannst den Entwurf vor dem Speichern prüfen und bearbeiten.',
    mine: 'Mit meiner Änderung',
    both: 'Beide Änderungen behalten',
    passage: 'Die gepunktete Linie markiert den Text, über den du entscheidest.',
  },
  es: {
    scope:
      'Parte de la versión guardada actual. Elige el texto de cada cambio y revisa o edita el borrador antes de guardar.',
    mine: 'Con mi cambio',
    both: 'Conservar ambos cambios',
    passage: 'El subrayado de puntos marca el texto que estás eligiendo.',
  },
  fr: {
    scope:
      'Partez de la version enregistrée actuelle. Choisissez le texte à conserver pour chaque modification. Vous pourrez relire et modifier le brouillon avant de l’enregistrer.',
    mine: 'Avec ma modification',
    both: 'Garder les deux modifications',
    passage: 'Le texte à choisir est souligné en pointillés.',
  },
  ja: {
    scope: '現在保存されている版をもとに、変更箇所ごとに残す文面を選びます。保存前に下書きを確認、編集できます。',
    mine: '自分の変更を反映',
    both: '両方の変更を残す',
    passage: '点線の下線は、文面を選ぶ箇所を示します。',
  },
  ko: {
    scope:
      '현재 저장된 버전을 바탕으로 변경된 부분마다 남길 문구를 선택하세요. 저장하기 전에 초안을 검토하고 수정할 수 있습니다.',
    mine: '내 변경 사항 적용',
    both: '두 변경 사항 모두 유지',
    passage: '점선 밑줄은 문구를 선택할 부분을 나타냅니다.',
  },
};
