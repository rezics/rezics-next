import type { Locale } from '../paraglide/runtime.js';

const en = {
  open: 'Start a blank outline',
  choose: 'Select parents first. Check each phrase for private details. Only the selected text below will carry over.',
  edit: 'Open blank draft',
  hint: 'All tasks start unchecked. Add answers now or leave them blank. Nothing is saved until you create the page.',
  unavailable:
    'For a blank outline, choose a smaller section with up to 64 headings and tasks. Each needs a visible label of up to 160 characters.',
  task: 'Task',
  answer: 'New answer',
};

export const outlineCopy: Record<Locale, typeof en> = {
  en,
  de: {
    open: 'Leere Gliederung beginnen',
    choose:
      'Zuerst übergeordnete Einträge wählen. Jeden Text auf private Angaben prüfen. Nur der unten ausgewählte Wortlaut wird übernommen.',
    edit: 'Leeren Entwurf öffnen',
    hint: 'Alle Aufgaben sind offen. Antworten jetzt ergänzen oder leer lassen. Erst beim Erstellen der Seite wird gespeichert.',
    unavailable:
      'Einen Abschnitt mit bis zu 64 Überschriften und Aufgaben wählen. Jede braucht eine sichtbare Bezeichnung mit höchstens 160 Zeichen.',
    task: 'Aufgabe',
    answer: 'Neue Antwort',
  },
  es: {
    open: 'Empezar un esquema en blanco',
    choose:
      'Elige primero los elementos superiores. Revisa si hay datos privados. Solo se copiará el texto que selecciones aquí.',
    edit: 'Abrir borrador en blanco',
    hint: 'Todas las tareas empiezan sin marcar. Puedes añadir respuestas ahora o dejarlas en blanco. Solo se guarda al crear la página.',
    unavailable:
      'Elige una sección con un máximo de 64 encabezados y tareas. Cada uno necesita una etiqueta visible de hasta 160 caracteres.',
    task: 'Tarea',
    answer: 'Nueva respuesta',
  },
  fr: {
    open: 'Commencer un plan vierge',
    choose:
      'Choisissez d’abord les éléments parents. Vérifiez les détails privés. Seul le texte sélectionné ci-dessous sera repris.',
    edit: 'Ouvrir un brouillon vierge',
    hint: 'Toutes les tâches sont décochées. Ajoutez vos réponses ou laissez les champs vides. Seule la création de la page enregistre le contenu.',
    unavailable:
      'Choisissez une section de 64 titres et tâches au maximum, avec un libellé visible de 160 caractères au plus par élément.',
    task: 'Tâche',
    answer: 'Nouvelle réponse',
  },
  ja: {
    open: '空のアウトラインを作る',
    choose: '親項目から選んでください。各項目に個人情報がないか確認してください。下で選んだ文言だけを引き継ぎます。',
    edit: '空の下書きを開く',
    hint: 'すべてのタスクは未完了です。回答は空欄のままでも構いません。ページを作成するまで保存されません。',
    unavailable: '見出しとタスクが合計64件以内で、各項目に160文字以内の表示名があるセクションを選んでください。',
    task: 'タスク',
    answer: '新しい回答',
  },
  ko: {
    open: '빈 개요 시작',
    choose: '상위 항목부터 선택하세요. 각 문구에 개인 정보가 없는지 확인하세요. 아래에서 선택한 문구만 가져옵니다.',
    edit: '빈 초안 열기',
    hint: '모든 작업은 미완료 상태입니다. 답변은 지금 쓰거나 비워 둘 수 있습니다. 페이지를 만들 때까지 저장되지 않습니다.',
    unavailable: '제목과 작업이 총 64개 이하이고 각 항목에 160자 이하의 표시 문구가 있는 섹션을 선택하세요.',
    task: '작업',
    answer: '새 답변',
  },
  'zh-Hans': {
    open: '开始空白大纲',
    choose: '请先选择上级项目，逐项检查有无隐私信息。只会沿用下面选中的文字。',
    edit: '打开空白草稿',
    hint: '所有任务均未勾选。可以现在填写答案或留空。创建页面时才会保存。',
    unavailable: '请选择标题和任务合计不超过 64 项的章节，每项须有不超过 160 个字符的可见名称。',
    task: '任务',
    answer: '新答案',
  },
  'zh-Hant': {
    open: '開始空白大綱',
    choose: '請先選擇上層項目，逐項檢查有無隱私資訊。只會沿用下方選取的文字。',
    edit: '開啟空白草稿',
    hint: '所有任務均未勾選。可以現在填寫答案或留空。建立頁面時才會儲存。',
    unavailable: '請選擇標題和任務合計不超過 64 項的章節，每項須有不超過 160 個字元的可見名稱。',
    task: '任務',
    answer: '新答案',
  },
};
