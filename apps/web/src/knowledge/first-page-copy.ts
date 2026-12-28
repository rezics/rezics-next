import { getLocale, type Locale } from '../paraglide/runtime.js';

const en = {
  add: 'Add memos',
  develop: 'Start a page, then choose which saved memos to add. Choose an unshared notebook when you save.',
  advice: 'Write here first. Save or keep a draft file before leaving.',
  select: 'Select up to ten saved memos. You can change their order before adding them.',
  preview:
    'Keep headings, formatting, checklists and REZICS chapter links. Other links become text. Tags and dates stay in Notes.',
  unsupported: 'This memo contains hidden or unsupported content. Choose another memo.',
  large: 'This selection won’t fit on the page. Remove a memo and try again.',
  resume: 'Back to draft',
};
const copy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    add: '加入隨記',
    develop: '先寫一頁，再選擇要加入的隨記。儲存時請選未共用的筆記本。',
    advice: '可以直接開始寫。離開前請儲存筆記或保留草稿檔。',
    select: '最多可選十則已儲存的隨記，加入前可以調整順序。',
    preview: '保留標題、格式、待辦清單和 REZICS 章節連結。其他連結只保留文字。標籤和日期留在原隨記中。',
    unsupported: '這則隨記含有隱藏或不支援的內容。請改選其他隨記。',
    large: '選取的內容超過頁面上限。請少選一則隨記再試。',
    resume: '回到草稿',
  },
  'zh-Hans': {
    add: '添加随记',
    develop: '先写一页，再选择要添加的随记。保存时请选择未共享的笔记本。',
    advice: '可以直接开始写。离开前请保存笔记或保留草稿文件。',
    select: '最多可选十条已保存的随记，添加前可以调整顺序。',
    preview: '保留标题、格式、待办清单和 REZICS 章节链接。其他链接只保留文字。标签和日期留在原随记中。',
    unsupported: '这条随记包含隐藏或不支持的内容。请改选其他随记。',
    large: '所选内容超出页面上限。请少选一条随记后重试。',
    resume: '返回草稿',
  },
  de: {
    add: 'Memos hinzufügen',
    develop:
      'Beginne eine Seite und füge gespeicherte Memos hinzu. Wähle beim Speichern ein nicht freigegebenes Notizbuch.',
    advice: 'Schreib gleich los. Speichere vor dem Verlassen die Notiz oder den Entwurf als Datei.',
    select: 'Wähle bis zu zehn gespeicherte Memos. Du kannst die Reihenfolge vor dem Einfügen ändern.',
    preview:
      'Überschriften, Formatierung, Checklisten und REZICS-Kapitellinks bleiben erhalten. Andere Links werden zu Text. Tags und Datumsangaben bleiben in den Memos.',
    unsupported: 'Verborgener oder nicht unterstützter Inhalt. Wähle ein anderes Memo.',
    large: 'Die Auswahl passt nicht auf die Seite. Wähle ein Memo weniger und versuche es erneut.',
    resume: 'Zurück zum Entwurf',
  },
  es: {
    add: 'Añadir notas',
    develop:
      'Empieza una página y elige las notas guardadas que quieras añadir. Al guardar, selecciona un cuaderno sin compartir.',
    advice: 'Empieza a escribir. Antes de salir, guarda la nota o el borrador en un archivo.',
    select: 'Elige hasta diez notas guardadas. Puedes cambiar el orden antes de añadirlas.',
    preview:
      'Se conservan los encabezados, el formato, las listas de tareas y los enlaces a capítulos de REZICS. Los demás enlaces pasan a texto. Las etiquetas y las fechas quedan en las notas.',
    unsupported: 'Hay contenido oculto o incompatible. Elige otra nota.',
    large: 'La selección no cabe en la página. Quita una nota e inténtalo de nuevo.',
    resume: 'Volver al borrador',
  },
  fr: {
    add: 'Ajouter des mémos',
    develop:
      'Commencez une page et choisissez les mémos à ajouter. Sélectionnez un carnet non partagé au moment d’enregistrer.',
    advice: 'Commencez à écrire. Avant de quitter, enregistrez la note ou gardez le brouillon dans un fichier.',
    select: 'Choisissez jusqu’à dix mémos enregistrés. Vous pouvez changer leur ordre avant de les ajouter.',
    preview:
      'Les titres, la mise en forme, les listes de tâches et les liens vers les chapitres REZICS sont conservés. Les autres liens deviennent du texte. Les étiquettes et dates restent dans les mémos.',
    unsupported: 'Contenu masqué ou incompatible. Choisissez un autre mémo.',
    large: 'La sélection dépasse la capacité de la page. Retirez un mémo et réessayez.',
    resume: 'Retour au brouillon',
  },
  ja: {
    add: 'メモを追加',
    develop: 'まずページを書き、追加するメモを選びます。保存時に共有していないノートブックを選んでください。',
    advice: 'すぐに書き始められます。離れる前にノートを保存するか、下書きをファイルに残してください。',
    select: '保存済みのメモを10件まで選べます。追加する前に順番を変更できます。',
    preview:
      '見出し、書式、チェックリスト、REZICS の章へのリンクを残します。他のリンクは文字だけになり、タグと日付は元のメモに残ります。',
    unsupported: '非表示または未対応の内容があります。別のメモを選んでください。',
    large: 'ページの上限を超えます。選択したメモを減らして、もう一度お試しください。',
    resume: '下書きに戻る',
  },
  ko: {
    add: '메모 추가',
    develop: '페이지를 먼저 작성하고 추가할 메모를 고르세요. 저장할 때 공유하지 않은 노트를 선택하세요.',
    advice: '바로 쓰세요. 떠나기 전에 노트를 저장하거나 초안을 파일로 보관하세요.',
    select: '저장한 메모를 최대 10개까지 고르세요. 추가하기 전에 순서를 바꿀 수 있습니다.',
    preview:
      '제목, 서식, 체크리스트와 REZICS 장 링크는 유지됩니다. 다른 링크는 텍스트로 바뀝니다. 태그와 날짜는 원래 메모에 남습니다.',
    unsupported: '숨겨졌거나 지원하지 않는 내용이 있습니다. 다른 메모를 선택하세요.',
    large: '선택한 내용이 페이지 한도를 넘습니다. 메모를 하나 빼고 다시 시도하세요.',
    resume: '초안으로 돌아가기',
  },
};

export function firstPageCopy(locale: string = getLocale()) {
  return copy[locale as Locale] ?? en;
}
