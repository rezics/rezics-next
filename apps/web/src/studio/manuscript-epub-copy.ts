import type { Locale } from '../paraglide/runtime.js';

const en = {
  proof: 'EPUB proof',
  title: 'EPUB title',
  scope: 'Empty parts and version notes stay out. Check the text for private notes before sharing.',
  failed: 'Couldn’t create this EPUB. Check the title and text or select fewer chapters. The EPUB limit is 4 MiB.',
};

export const epubCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    proof: 'EPUB 校样',
    title: 'EPUB 书名',
    scope: '不含空分部和版本说明。分享前请检查正文中是否有私人笔记。',
    failed: '无法生成 EPUB。请检查书名和正文或减少章节。EPUB 上限为 4 MiB。',
  },
  'zh-Hant': {
    proof: 'EPUB 校樣',
    title: 'EPUB 書名',
    scope: '不含空的分部和版本說明。分享前請檢查正文中是否有私人筆記。',
    failed: '無法建立 EPUB。請檢查書名和正文或減少章節。EPUB 上限為 4 MiB。',
  },
  ja: {
    proof: 'EPUB 校正用',
    title: 'EPUB の書名',
    scope: '空の部と版の情報は含みません。共有前に本文に個人的なメモがないか確認してください。',
    failed: 'EPUB を作成できません。書名と本文を確認するか、章を減らしてください。上限は 4 MiB です。',
  },
  ko: {
    proof: 'EPUB 교정본',
    title: 'EPUB 제목',
    scope: '빈 부와 버전 정보는 제외됩니다. 공유하기 전에 본문에 개인 메모가 없는지 확인하세요.',
    failed: 'EPUB을 만들 수 없습니다. 제목과 본문을 확인하거나 장 수를 줄이세요. 최대 크기는 4 MiB입니다.',
  },
  de: {
    proof: 'EPUB-Probe',
    title: 'EPUB-Titel',
    scope: 'Leere Teile und Versionsangaben entfallen. Prüfe den Text vor der Weitergabe auf private Notizen.',
    failed: 'EPUB konnte nicht erstellt werden. Prüfe Titel und Text oder wähle weniger Kapitel. Maximal 4 MiB.',
  },
  fr: {
    proof: 'Épreuve EPUB',
    title: 'Titre de l’EPUB',
    scope:
      'Les parties vides et les notes de version sont exclues. Vérifiez les éventuelles notes privées dans le texte avant le partage.',
    failed:
      'Impossible de créer cet EPUB. Vérifiez le titre et le texte ou choisissez moins de chapitres. Limite de 4 Mio.',
  },
  es: {
    proof: 'Prueba EPUB',
    title: 'Título del EPUB',
    scope:
      'Se omiten las partes vacías y los datos de versión. Revisa si hay notas privadas en el texto antes de compartirlo.',
    failed: 'No se pudo crear el EPUB. Revisa el título y el texto o elige menos capítulos. El límite es de 4 MiB.',
  },
};
