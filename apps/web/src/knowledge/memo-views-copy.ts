import { getLocale, type Locale } from '../paraglide/runtime.js';

const copy = {
  en: {
    private: 'Save your filters and sort order to your account. Open a view to see the latest matches.',
    hint: 'Choose filters in Recent memos to save your own view.',
    replace: 'Use the current filters',
    remove: 'Only the view will be removed. Your memos won’t change.',
    invalid: 'Use a name of up to 64 characters.',
    limit: 'You can keep 24 views. Remove one before adding another.',
    changed: 'Saved views changed on another device.',
    uncertain: 'The save is unconfirmed. Retry sends the same change.',
    current: 'On your account',
    proposal: 'Your change',
    matched: 'Your change is already visible on this account.',
    keep: 'Keep current views',
    apply: 'Apply change',
    removeAction: 'Remove view',
    absent: 'View absent',
    failed: "Couldn't save the view.",
    tasks: 'My tasks',
    unpinned: 'Unpinned',
  },
  'zh-Hant': {
    private: '將篩選條件和排序儲存到帳號。每次開啟都會顯示最新的結果。',
    hint: '先在「最近的隨記」設定篩選條件，就能儲存自己的檢視。',
    replace: '改用目前的篩選條件',
    remove: '只會刪除此檢視，隨記內容不會變動。',
    invalid: '名稱最多可用 64 個字元。',
    limit: '最多可儲存 24 個檢視。請先刪除一個再新增。',
    changed: '另一部裝置變更了已儲存的檢視。',
    uncertain: '尚未確認儲存結果。重試將送出同一項變更。',
    current: '帳號目前的內容',
    proposal: '你的變更',
    matched: '此帳號已顯示你的變更。',
    keep: '保留帳號目前的檢視',
    apply: '套用變更',
    removeAction: '移除檢視',
    absent: '沒有這個檢視',
    failed: '無法儲存檢視。',
    tasks: '我的待辦',
    unpinned: '未置頂',
  },
  'zh-Hans': {
    private: '将筛选条件和排序保存到账户。每次打开都会显示最新结果。',
    hint: '在“最近的随记”中选择筛选条件，即可保存自己的视图。',
    replace: '改用当前筛选条件',
    remove: '仅删除此视图，随记内容不会变动。',
    invalid: '名称最多 64 个字符。',
    limit: '最多可保存 24 个视图。请先删除一个再添加。',
    changed: '另一台设备更改了已保存的视图。',
    uncertain: '尚未确认保存结果。重试会发送同一项更改。',
    current: '账号中的当前内容',
    proposal: '你的更改',
    matched: '此账号已显示你的更改。',
    keep: '保留账号中的当前视图',
    apply: '应用更改',
    removeAction: '移除视图',
    absent: '没有此视图',
    failed: '无法保存视图。',
    tasks: '我的待办',
    unpinned: '未置顶',
  },
  ja: {
    private: '絞り込みと並び順をアカウントに保存します。ビューを開くと最新の結果が表示されます。',
    hint: '最近のメモを絞り込むとビューを保存できます。',
    replace: '現在の絞り込み条件を使う',
    remove: 'このビューだけを削除します。メモは残ります。',
    invalid: '名前は64文字以内で入力してください。',
    limit: '保存できるビューは24件です。追加する前に1件削除してください。',
    changed: '別の端末で保存済みビューが変更されました。',
    uncertain: '保存結果は未確認です。再試行すると同じ変更を送信します。',
    current: 'アカウントの現在の内容',
    proposal: '自分の変更',
    matched: 'このアカウントにはすでに変更が反映されています。',
    keep: '現在のビューを維持',
    apply: '変更を適用',
    removeAction: 'ビューを削除',
    absent: '該当するビューなし',
    failed: 'ビューを保存できませんでした。',
    tasks: '自分のタスク',
    unpinned: 'ピン留めなし',
  },
  ko: {
    private: '필터와 정렬 순서를 계정에 저장합니다. 보기를 열면 최신 결과가 표시됩니다.',
    hint: '최근 메모에서 필터를 지정한 뒤 보기를 저장하세요.',
    replace: '현재 필터로 변경',
    remove: '이 보기만 삭제합니다. 메모는 그대로 남습니다.',
    invalid: '이름은 최대 64자까지 입력하세요.',
    limit: '보기는 최대 24개까지 저장할 수 있습니다. 먼저 하나를 삭제하세요.',
    changed: '다른 기기에서 저장된 보기를 변경했어요.',
    uncertain: '저장을 확인하지 못했어요. 다시 시도하면 같은 변경을 보냅니다.',
    current: '현재 계정에 저장된 내용',
    proposal: '내 변경 사항',
    matched: '이미 이 계정에 변경 사항이 표시돼요.',
    keep: '현재 보기 유지',
    apply: '변경 적용',
    removeAction: '보기 삭제',
    absent: '보기 없음',
    failed: '보기를 저장하지 못했습니다.',
    tasks: '내 할 일',
    unpinned: '고정 안 함',
  },
  de: {
    private: 'Filter und Sortierung im Konto speichern. Beim Öffnen zeigt die Ansicht die aktuellen Treffer.',
    hint: 'Wähle in den letzten Notizen Filter aus, um eine Ansicht zu speichern.',
    replace: 'Aktuelle Filter verwenden',
    remove: 'Nur diese Ansicht wird entfernt. Deine Notizen bleiben erhalten.',
    invalid: 'Der Name darf bis zu 64 Zeichen lang sein.',
    limit: 'Du kannst 24 Ansichten speichern. Entferne zuerst eine davon.',
    changed: 'Gespeicherte Ansichten wurden auf einem anderen Gerät geändert.',
    uncertain: 'Speichern unbestätigt. Ein erneuter Versuch sendet dieselbe Änderung.',
    current: 'Im Konto',
    proposal: 'Deine Änderung',
    matched: 'Deine Änderung ist in diesem Konto bereits sichtbar.',
    keep: 'Aktuelle Ansichten behalten',
    apply: 'Änderung übernehmen',
    removeAction: 'Ansicht entfernen',
    absent: 'Ansicht fehlt',
    failed: 'Ansicht konnte nicht gespeichert werden.',
    tasks: 'Meine Aufgaben',
    unpinned: 'Nicht angeheftet',
  },
  fr: {
    private:
      'Enregistrez les filtres et le tri sur votre compte. La vue affiche les résultats à jour à chaque ouverture.',
    hint: 'Filtrez les notes récentes pour enregistrer une vue.',
    replace: 'Utiliser les filtres actuels',
    remove: 'Seule cette vue sera supprimée. Vos notes resteront intactes.',
    invalid: 'Le nom peut comporter jusqu’à 64 caractères.',
    limit: 'Vous avez atteint la limite de 24 vues. Supprimez-en une pour continuer.',
    changed: 'Les vues enregistrées ont changé sur un autre appareil.',
    uncertain: 'Enregistrement non confirmé. Un nouvel essai renvoie la même modification.',
    current: 'Dans votre compte',
    proposal: 'Votre modification',
    matched: 'Votre modification est déjà visible sur ce compte.',
    keep: 'Garder les vues actuelles',
    apply: 'Appliquer la modification',
    removeAction: 'Retirer la vue',
    absent: 'Vue absente',
    failed: 'Impossible d’enregistrer la vue.',
    tasks: 'Mes tâches',
    unpinned: 'Non épinglé',
  },
  es: {
    private:
      'Guarda los filtros y el orden en tu cuenta. Cada vez que abras la vista verás los resultados actualizados.',
    hint: 'Filtra las notas recientes para guardar una vista.',
    replace: 'Usar los filtros actuales',
    remove: 'Solo se eliminará la vista. Tus notas se conservarán.',
    invalid: 'El nombre puede tener hasta 64 caracteres.',
    limit: 'Puedes guardar 24 vistas. Elimina una antes de añadir otra.',
    changed: 'Las vistas guardadas cambiaron en otro dispositivo.',
    uncertain: 'No se confirmó el guardado. Al reintentar se envía el mismo cambio.',
    current: 'En tu cuenta',
    proposal: 'Tu cambio',
    matched: 'Tu cambio ya aparece en esta cuenta.',
    keep: 'Mantener las vistas actuales',
    apply: 'Aplicar cambio',
    removeAction: 'Quitar vista',
    absent: 'Vista ausente',
    failed: 'No se pudo guardar la vista.',
    tasks: 'Mis tareas',
    unpinned: 'Sin fijar',
  },
} satisfies Record<
  Locale,
  Record<
    | 'private'
    | 'hint'
    | 'replace'
    | 'remove'
    | 'invalid'
    | 'limit'
    | 'changed'
    | 'uncertain'
    | 'failed'
    | 'current'
    | 'proposal'
    | 'matched'
    | 'keep'
    | 'apply'
    | 'removeAction'
    | 'absent'
    | 'tasks'
    | 'unpinned',
    string
  >
>;

export function memoViewCopy(locale = getLocale()) {
  return copy[locale];
}
