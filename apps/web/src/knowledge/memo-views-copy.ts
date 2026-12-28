import { getLocale, type Locale } from '../paraglide/runtime.js';

const copy = {
  en: {
    private: 'Save your filters and sort order to your account. Open a view to see the latest matches.',
    hint: 'Choose filters in Recent memos to save your own view.',
    replace: 'Use the current filters',
    remove: 'Only the view will be removed. Your memos won’t change.',
    invalid: 'Use a name of up to 64 characters.',
    limit: 'You can keep 24 views. Remove one before adding another.',
    changed: 'Your views changed on another device. Refresh before editing.',
    uncertain: 'We couldn’t confirm this change. Retry it or refresh to see what was saved.',
    failed: "Couldn't save the view.",
    saved: 'View saved',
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
    changed: '另一部裝置已變更檢視。請先重新整理再編輯。',
    uncertain: '無法確認剛才的變更。請重試或重新整理以查看儲存結果。',
    failed: '無法儲存檢視。',
    saved: '已儲存檢視',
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
    changed: '其他设备已更改视图。请先刷新再编辑。',
    uncertain: '无法确认刚才的更改。请重试或刷新以查看保存结果。',
    failed: '无法保存视图。',
    saved: '已保存视图',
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
    changed: '別の端末でビューが変更されました。更新してから編集してください。',
    uncertain: '変更を確認できませんでした。再試行するか、更新して結果を確認してください。',
    failed: 'ビューを保存できませんでした。',
    saved: 'ビューを保存しました',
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
    changed: '다른 기기에서 보기가 변경되었습니다. 새로 고친 뒤 편집하세요.',
    uncertain: '변경 여부를 확인하지 못했습니다. 다시 시도하거나 새로 고쳐 결과를 확인하세요.',
    failed: '보기를 저장하지 못했습니다.',
    saved: '보기를 저장했습니다',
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
    changed: 'Die Ansichten haben sich auf einem anderen Gerät geändert. Aktualisiere sie vor der Bearbeitung.',
    uncertain: 'Die Änderung ließ sich nicht bestätigen. Versuche es erneut oder lade die Ansichten neu.',
    failed: 'Ansicht konnte nicht gespeichert werden.',
    saved: 'Ansicht gespeichert',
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
    changed: 'Les vues ont été modifiées sur un autre appareil. Actualisez-les avant de les modifier.',
    uncertain: 'Impossible de confirmer la modification. Réessayez ou actualisez pour vérifier le résultat.',
    failed: 'Impossible d’enregistrer la vue.',
    saved: 'Vue enregistrée',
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
    changed: 'Las vistas cambiaron en otro dispositivo. Actualiza la lista antes de editarla.',
    uncertain: 'No pudimos confirmar el cambio. Vuelve a intentarlo o actualiza la lista para comprobarlo.',
    failed: 'No se pudo guardar la vista.',
    saved: 'Vista guardada',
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
    | 'saved'
    | 'tasks'
    | 'unpinned',
    string
  >
>;

export function memoViewCopy(locale = getLocale()) {
  return copy[locale];
}
