import type { Locale } from '../paraglide/runtime.js';

const en = {
  keep: 'Keep shortcut',
  hint: 'Notes can reopen one original branch, including words left out here. Only the latest shortcut works, for up to 15 minutes in this tab. Reloading or saving edits ends it.',
  source: 'View draft message',
  back: 'Back to memo',
  clear: 'Remove shortcut',
  changed: 'The saved memo changed. Reopen it to check the latest text.',
};

export const answerCopy: Record<Locale, typeof en> = {
  en,
  de: {
    keep: 'Schnellzugriff behalten',
    hint: 'In Notizen kannst du einen ursprünglichen Zweig samt ausgelassenem Text öffnen. Nur der letzte Schnellzugriff gilt in diesem Tab bis zu 15 Minuten. Er endet beim Neuladen oder Speichern von Änderungen.',
    source: 'Nachricht im Entwurf ansehen',
    back: 'Zurück zur Notiz',
    clear: 'Schnellzugriff entfernen',
    changed: 'Die gespeicherte Notiz hat sich geändert. Öffne sie erneut, um den aktuellen Text zu prüfen.',
  },
  es: {
    keep: 'Guardar acceso directo',
    hint: 'Desde Notas puedes abrir una rama original, incluso el texto omitido aquí. Solo funciona el último acceso directo, hasta 15 minutos en esta pestaña. Caduca al recargar o guardar cambios.',
    source: 'Ver mensaje del borrador',
    back: 'Volver a la nota',
    clear: 'Quitar acceso directo',
    changed: 'La nota guardada ha cambiado. Vuelve a abrirla para consultar el texto actual.',
  },
  fr: {
    keep: 'Garder un raccourci',
    hint: 'Notes peut rouvrir une branche d’origine, y compris le texte omis ici. Seul le dernier raccourci reste actif, au plus 15 minutes dans cet onglet. Recharger la page ou enregistrer des modifications le supprime.',
    source: 'Voir le message du brouillon',
    back: 'Retour à la note',
    clear: 'Supprimer le raccourci',
    changed: 'La note enregistrée a changé. Rouvrez-la pour vérifier le texte actuel.',
  },
  ja: {
    keep: 'ショートカットを残す',
    hint: 'メモから、ここで省いた文章も含めて元の分岐を開けます。最後に選んだショートカットだけがこのタブで最長15分間有効です。再読み込みや変更の保存で無効になります。',
    source: '下書きのメッセージを表示',
    back: 'メモに戻る',
    clear: 'ショートカットを削除',
    changed: '保存済みのメモが変更されました。開き直して最新の内容を確認してください。',
  },
  ko: {
    keep: '바로가기 유지',
    hint: '메모에서 여기서 제외한 내용까지 포함해 원래 대화 분기를 열 수 있습니다. 마지막 바로가기만 이 탭에서 최대 15분간 유효하며 새로고침하거나 변경 사항을 저장하면 사라집니다.',
    source: '초안 메시지 보기',
    back: '메모로 돌아가기',
    clear: '바로가기 삭제',
    changed: '저장된 메모가 변경되었습니다. 다시 열어 최신 내용을 확인하세요.',
  },
  'zh-Hans': {
    keep: '保留快捷入口',
    hint: '可从随记回看原始分支，包括此处省略的文字。本标签页只保留最后一个快捷入口，最长 15 分钟。刷新页面或保存修改后失效。',
    source: '查看草稿消息',
    back: '返回随记',
    clear: '移除快捷入口',
    changed: '已保存的随记发生了更改。请重新打开以查看最新内容。',
  },
  'zh-Hant': {
    keep: '保留捷徑',
    hint: '可從隨記回顧原始分支，包括此處省略的文字。本分頁只保留最後一個捷徑，最長 15 分鐘。重新整理頁面或儲存修改後失效。',
    source: '查看草稿訊息',
    back: '返回隨記',
    clear: '移除捷徑',
    changed: '已儲存的隨記已變更。請重新開啟以查看最新內容。',
  },
};
