import { getLocale, type Locale } from '../paraglide/runtime.js';

const en = {
  start: 'Plan next week',
  heading: 'Weekly plan',
  note: 'What will you focus on?',
  choose: 'Choose open tasks to copy. Parent tasks and surrounding notes stay in the originals.',
  preview: 'Each box is a new task. Dates show when the source memos were written. Edit the plan before saving.',
  limit: 'Shorten your plan or choose fewer tasks. The draft fits 64,000 characters and 1,000 lines.',
  changed: 'Choose again from the updated memo. Your other choices are kept.',
  discard: 'Discard your plan?',
};

const copy: Record<Locale, typeof en> = {
  en,
  de: {
    start: 'Nächste Woche planen',
    heading: 'Wochenplan',
    note: 'Worauf möchtest du dich konzentrieren?',
    choose: 'Wähle offene Aufgaben zum Kopieren. Übergeordnete Aufgaben und umgebende Notizen bleiben im Original.',
    preview:
      'Jedes Kästchen ist eine neue Aufgabe. Die Daten stammen aus den ursprünglichen Memos. Passe den Plan vor dem Speichern an.',
    limit: 'Kürze den Plan oder wähle weniger Aufgaben. Der Entwurf fasst 64.000 Zeichen und 1.000 Zeilen.',
    changed: 'Wähle im geänderten Memo erneut aus. Die übrige Auswahl bleibt erhalten.',
    discard: 'Plan verwerfen?',
  },
  es: {
    start: 'Planificar la próxima semana',
    heading: 'Plan semanal',
    note: '¿En qué te centrarás?',
    choose:
      'Elige las tareas pendientes que quieres copiar. Las tareas superiores y las notas de contexto quedan en el original.',
    preview:
      'Cada casilla es una tarea nueva. Las fechas corresponden a las notas originales. Puedes editar el plan antes de guardarlo.',
    limit: 'Acorta el plan o elige menos tareas. El borrador admite 64 000 caracteres y 1000 líneas.',
    changed: 'Vuelve a elegir en la nota actualizada. Se mantienen las demás selecciones.',
    discard: '¿Descartar el plan?',
  },
  fr: {
    start: 'Planifier la semaine suivante',
    heading: 'Plan de la semaine',
    note: 'Quelle sera votre priorité ?',
    choose:
      'Choisissez les tâches en cours à copier. Les tâches parentes et le contexte restent dans les mémos d’origine.',
    preview:
      'Chaque case correspond à une nouvelle tâche. Les dates sont celles des mémos d’origine. Vous pouvez modifier le plan avant de l’enregistrer.',
    limit:
      'Raccourcissez le plan ou choisissez moins de tâches. Le brouillon accepte 64 000 caractères et 1 000 lignes.',
    changed: 'Refaites votre choix dans le mémo modifié. Les autres choix sont conservés.',
    discard: 'Abandonner le plan ?',
  },
  ja: {
    start: '翌週の計画を立てる',
    heading: '週間計画',
    note: '何に集中しますか？',
    choose: 'コピーする未完了のタスクを選んでください。親タスクや前後の文章は元のメモに残ります。',
    preview:
      'チェックボックスごとに新しいタスクが作られます。日付は元のメモの作成日時です。保存前に計画を編集できます。',
    limit: '計画を短くするか、タスクを減らしてください。下書きは64,000文字、1,000行までです。',
    changed: '更新されたメモから選び直してください。他の選択は保持されます。',
    discard: '計画を破棄しますか？',
  },
  ko: {
    start: '다음 주 계획 세우기',
    heading: '주간 계획',
    note: '무엇에 집중할까요?',
    choose: '복사할 미완료 작업을 선택하세요. 상위 작업과 주변 내용은 원본 메모에 남습니다.',
    preview:
      '각 확인란은 새 작업입니다. 날짜는 원본 메모를 작성한 시점입니다. 저장하기 전에 계획을 수정할 수 있습니다.',
    limit: '계획을 줄이거나 작업을 더 적게 선택하세요. 초안은 최대 64,000자, 1,000줄입니다.',
    changed: '수정된 메모에서 다시 선택하세요. 다른 선택 항목은 유지됩니다.',
    discard: '계획을 버릴까요?',
  },
  'zh-Hans': {
    start: '规划下一周',
    heading: '每周计划',
    note: '你想重点做什么？',
    choose: '选择要复制的未完成任务。上级任务和上下文保留在原随记中。',
    preview: '每个复选框都是新任务。日期为原随记的记录时间。保存前可以编辑计划。',
    limit: '请缩短计划或少选一些任务。草稿上限为 64,000 个字符和 1,000 行。',
    changed: '请从更新后的随记中重新选择。其他选择会保留。',
    discard: '放弃计划？',
  },
  'zh-Hant': {
    start: '規劃下一週',
    heading: '每週計畫',
    note: '你想專注在哪些事？',
    choose: '選取要複製的未完成任務。上層任務與前後文會留在原隨記中。',
    preview: '每個核取方塊都是新任務。日期為原隨記的記錄時間。儲存前可編輯計畫。',
    limit: '請縮短計畫或減少任務。草稿上限為 64,000 個字元及 1,000 行。',
    changed: '請從更新後的隨記重新選取。其他選擇會保留。',
    discard: '放棄計畫？',
  },
};
export function weekPlanCopy() {
  return copy[getLocale()];
}
