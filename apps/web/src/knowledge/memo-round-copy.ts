import { getLocale, type Locale } from '../paraglide/runtime.js';

const en = {
  scope: 'For a fresh checklist, choose a memo with tasks.',
  help: 'Select parents first. Only the selected wording carries over, so check for private details. All tasks start unchecked.',
  invalid:
    'Choose a checklist outside quotes and other lists, up to 64 tasks and 6 levels. Each task needs a visible label of up to 160 characters.',
  draft: 'New checklist. Edit the tasks, then save. The memo is saved today.',
};

const copy: Record<Locale, typeof en> = {
  en,
  de: {
    scope: 'Für eine neue Checkliste wähle ein Memo mit Aufgaben.',
    help: 'Wähle zuerst die übergeordneten Aufgaben. Prüfe den ausgewählten Wortlaut auf private Angaben. Nur dieser Text wird übernommen. Alle Aufgaben sind offen.',
    invalid:
      'Wähle eine Checkliste außerhalb von Zitaten und anderen Listen mit bis zu 64 Aufgaben auf höchstens 6 Ebenen. Jede Aufgabe braucht einen sichtbaren Titel mit bis zu 160 Zeichen.',
    draft: 'Neue Checkliste. Bearbeite die Aufgaben und speichere das Memo. Es erhält das heutige Datum.',
  },
  es: {
    scope: 'Para empezar otra lista de tareas, elige una nota con tareas.',
    help: 'Elige primero las tareas principales. Solo se copia el texto elegido. Comprueba si contiene datos privados. Todas las tareas empiezan sin marcar.',
    invalid:
      'Elige una lista fuera de citas y otras listas, con hasta 64 tareas y 6 niveles. Cada tarea necesita un título visible de hasta 160 caracteres.',
    draft: 'Lista nueva. Edita las tareas y guarda la nota. Se guardará con la fecha de hoy.',
  },
  fr: {
    scope: 'Pour créer une nouvelle liste, choisissez un mémo avec des tâches.',
    help: 'Choisissez les tâches parentes en premier. Seul le texte choisi sera repris. Vérifiez les détails privés. Toutes les cases seront décochées.',
    invalid:
      'Choisissez une liste hors des citations et autres listes, avec au plus 64 tâches et 6 niveaux. Chaque tâche doit avoir un libellé visible de 160 caractères maximum.',
    draft: 'Nouvelle liste. Modifiez les tâches puis enregistrez le mémo. Il portera la date du jour.',
  },
  ja: {
    scope: '新しいチェックリストにはタスクのあるメモを選んでください。',
    help: '親タスクから選びます。選んだ文言だけが引き継がれるので、個人情報が含まれていないか確認してください。すべて未完了で始まります。',
    invalid:
      '引用や別のリストの中にない、64 件・6 階層以内のチェックリストを選んでください。各タスクに 160 文字以内の表示可能な名前が必要です。',
    draft: '新しいチェックリストです。タスクを編集して保存してください。メモは今日の日付で保存されます。',
  },
  ko: {
    scope: '새 체크리스트를 만들려면 할 일이 있는 메모를 선택하세요.',
    help: '상위 항목부터 선택하세요. 선택한 문구만 복사되므로 개인 정보가 있는지 확인하세요. 모든 항목이 미완료 상태로 시작됩니다.',
    invalid:
      '인용문이나 다른 목록 밖에 있는 6단계 이하, 최대 64개의 할 일이 있는 체크리스트를 선택하세요. 각 항목에 160자 이내의 보이는 이름이 필요합니다.',
    draft: '새 체크리스트입니다. 할 일을 편집한 다음 저장하세요. 메모는 오늘 날짜로 저장됩니다.',
  },
  'zh-Hans': {
    scope: '要新建清单，请选择有任务的随记。',
    help: '先选上级任务。只会沿用所选文字，请检查是否包含隐私信息。所有任务都将从未勾选状态开始。',
    invalid: '请选择不在引用或其他列表中的清单，最多 64 项任务、6 层。每项任务需要一个不超过 160 个字符的可见名称。',
    draft: '新清单。请编辑任务后保存。随记将以今天的日期保存。',
  },
  'zh-Hant': {
    scope: '若要建立新清單，請選擇有任務的隨記。',
    help: '請先選上層任務。只會沿用所選文字，請檢查是否包含隱私資訊。所有任務都會從未勾選的狀態開始。',
    invalid: '請選擇不在引文或其他列表中的清單，最多 64 項任務、6 層。每項任務需要一個不超過 160 個字元的可見名稱。',
    draft: '新清單。請編輯任務後儲存。隨記會以今天的日期儲存。',
  },
};

export function roundCopy() {
  return copy[getLocale()];
}
