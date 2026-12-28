import type { Locale } from '../paraglide/runtime.js';

type Labels = {
  open: string;
  full: string;
  source: string;
  hint: string;
  add: string;
  remove: string;
  apply: string;
  clear: string;
  conflict: string;
  limit: string;
  position: (start: number, end: number) => string;
};

const messages: Record<Locale, Labels> = {
  en: {
    open: 'Choose excerpts',
    full: 'Full text',
    source: 'Pasted text',
    hint: 'Select words or find a phrase. Press Enter to adjust a match with Shift and the arrow keys.',
    add: 'Add excerpt',
    remove: 'Remove excerpt',
    apply: 'Use excerpts',
    clear: 'Clear excerpts',
    conflict: 'These words overlap an excerpt. Select other words or remove that excerpt first.',
    limit: 'This source has 48 excerpts. Remove one to add another.',
    position: (a, b) => `Pasted text · Characters ${a}–${b}`,
  },
  de: {
    open: 'Auszüge wählen',
    full: 'Gesamter Text',
    source: 'Eingefügter Text',
    hint: 'Text markieren oder suchen. Nach der Eingabetaste kannst du den Treffer mit Umschalt und den Pfeiltasten anpassen.',
    add: 'Auszug hinzufügen',
    remove: 'Auszug entfernen',
    apply: 'Auszüge übernehmen',
    clear: 'Auszüge löschen',
    conflict: 'Die Auswahl überschneidet sich mit einem Auszug. Ändere sie oder entferne zuerst den Auszug.',
    limit: 'Diese Quelle hat 48 Auszüge. Entferne zuerst einen.',
    position: (a, b) => `Eingefügter Text · Zeichen ${a}–${b}`,
  },
  es: {
    open: 'Extraer del texto',
    full: 'Texto completo',
    source: 'Texto pegado',
    hint: 'Selecciona palabras o busca una frase. Pulsa Intro para ajustar la selección con Mayús y las flechas.',
    add: 'Añadir fragmento',
    remove: 'Quitar fragmento',
    apply: 'Usar fragmentos',
    clear: 'Borrar fragmentos',
    conflict: 'La selección se solapa con otro fragmento. Cámbiala o quita primero ese fragmento.',
    limit: 'Esta fuente tiene 48 fragmentos. Quita uno para añadir otro.',
    position: (a, b) => `Texto pegado · Caracteres ${a}–${b}`,
  },
  fr: {
    open: 'Choisir des extraits',
    full: 'Texte intégral',
    source: 'Texte collé',
    hint: 'Sélectionnez du texte ou cherchez une phrase. Appuyez sur Entrée pour ajuster la sélection avec Maj et les flèches.',
    add: 'Ajouter un extrait',
    remove: 'Retirer cet extrait',
    apply: 'Utiliser les extraits',
    clear: 'Effacer les extraits',
    conflict: 'La sélection chevauche un extrait. Modifiez-la ou retirez d’abord cet extrait.',
    limit: 'Cette source contient 48 extraits. Retirez-en un pour en ajouter un autre.',
    position: (a, b) => `Texte collé · Caractères ${a} à ${b}`,
  },
  ja: {
    open: '抜粋を選ぶ',
    full: '全文',
    source: '貼り付けたテキスト',
    hint: '文字を選択するか、語句を検索します。Enter キーを押すと、Shift キーと矢印キーで選択範囲を調整できます。',
    add: '抜粋を追加',
    remove: '抜粋を削除',
    apply: '抜粋を使う',
    clear: '抜粋をクリア',
    conflict: '既存の抜粋と重なっています。範囲を変更するか、先に抜粋を削除してください。',
    limit: 'この出典には抜粋が48件あります。追加するには1件削除してください。',
    position: (a, b) => `貼り付けたテキスト · ${a}～${b}文字目`,
  },
  ko: {
    open: '발췌문 선택',
    full: '전체 텍스트',
    source: '붙여넣은 텍스트',
    hint: '텍스트를 선택하거나 문구를 검색하세요. Enter를 누른 후 Shift와 방향키로 선택 범위를 조정할 수 있습니다.',
    add: '발췌문 추가',
    remove: '발췌문 삭제',
    apply: '발췌문 사용',
    clear: '발췌문 모두 삭제',
    conflict: '선택한 범위가 기존 발췌문과 겹칩니다. 범위를 바꾸거나 먼저 해당 발췌문을 삭제하세요.',
    limit: '이 출처에는 발췌문이 48개 있습니다. 하나를 삭제한 후 추가하세요.',
    position: (a, b) => `붙여넣은 텍스트 · ${a}~${b}번째 문자`,
  },
  'zh-Hans': {
    open: '从正文摘录',
    full: '全文',
    source: '粘贴的文本',
    hint: '选中文字或搜索短语。按回车键后，可用 Shift 和方向键调整选区。',
    add: '添加摘录',
    remove: '移除摘录',
    apply: '使用摘录',
    clear: '清空摘录',
    conflict: '所选文字与已有摘录重叠。请调整选区或先移除该摘录。',
    limit: '此来源已有 48 条摘录。请先移除一条再添加。',
    position: (a, b) => `粘贴的文本 · 第 ${a}–${b} 个字符`,
  },
  'zh-Hant': {
    open: '從內文摘錄',
    full: '全文',
    source: '貼上的文字',
    hint: '選取文字或搜尋詞句。按 Enter 後，可用 Shift 和方向鍵調整選取範圍。',
    add: '新增摘錄',
    remove: '移除摘錄',
    apply: '使用摘錄',
    clear: '清空摘錄',
    conflict: '所選文字與現有摘錄重疊。請調整範圍或先移除該摘錄。',
    limit: '此來源已有 48 則摘錄。請先移除一則再新增。',
    position: (a, b) => `貼上的文字 · 第 ${a}–${b} 個字元`,
  },
};

export function excerptLabels(locale: string) {
  return messages[locale as Locale] ?? messages.en;
}
