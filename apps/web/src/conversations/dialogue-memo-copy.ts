import type { Locale } from '../paraglide/runtime.js';

const en = {
  review: 'Review memo',
  lead: 'My opening note (optional)',
  hint: 'Only checked messages go to your private Notes. Numbers refer to the original conversation. Check the text for names and URLs.',
  saved: 'Private memo saved',
  retry: 'Retry same save',
  large: 'This selection doesn’t fit a memo. Include fewer messages or use TXT.',
};

export const dialogueMemoCopy: Record<Locale, typeof en> = {
  en,
  de: {
    review: 'Notiz prüfen',
    lead: 'Meine Einleitung (optional)',
    hint: 'Nur markierte Nachrichten kommen in deine privaten Notizen. Die Nummern stammen aus dem Originalgespräch. Prüfe den Text auf Namen und URLs.',
    saved: 'Private Notiz gespeichert',
    retry: 'Erneut speichern',
    large: 'Die Auswahl ist zu groß für eine Notiz. Wähle weniger Nachrichten oder nutze TXT.',
  },
  es: {
    review: 'Revisar nota',
    lead: 'Mi introducción (opcional)',
    hint: 'Solo los mensajes marcados se guardarán en tus notas privadas. Los números corresponden a la conversación original. Revisa si hay nombres o URL en el texto.',
    saved: 'Nota privada guardada',
    retry: 'Reintentar el mismo guardado',
    large: 'La selección no cabe en una nota. Elige menos mensajes o usa TXT.',
  },
  fr: {
    review: 'Vérifier la note',
    lead: 'Mon introduction (facultatif)',
    hint: 'Seuls les messages cochés iront dans vos notes privées. Les numéros renvoient à la conversation d’origine. Vérifiez les noms et les URL dans le texte.',
    saved: 'Note privée enregistrée',
    retry: 'Réessayer le même enregistrement',
    large: 'Cette sélection est trop longue pour une note. Sélectionnez moins de messages ou utilisez le format TXT.',
  },
  ja: {
    review: 'メモを確認',
    lead: '自分の前書き（任意）',
    hint: 'チェックしたメッセージだけを非公開のメモに保存します。番号は元の会話に対応します。本文に名前や URL が残っていないか確認してください。',
    saved: '非公開のメモを保存しました',
    retry: '同じ内容で保存を再試行',
    large: 'メモに収まりません。メッセージを減らすか、TXT をお使いください。',
  },
  ko: {
    review: '메모 검토',
    lead: '내 머리말(선택 사항)',
    hint: '체크한 메시지만 비공개 메모에 저장됩니다. 번호는 원본 대화 기준입니다. 본문에 이름이나 URL이 있는지 확인하세요.',
    saved: '비공개 메모를 저장했습니다',
    retry: '같은 내용으로 저장 재시도',
    large: '메모에 담기에는 너무 깁니다. 메시지를 줄이거나 TXT를 사용하세요.',
  },
  'zh-Hans': {
    review: '预览随记',
    lead: '我的引言（可选）',
    hint: '只有勾选的消息会存入私人随记。编号对应原对话，请检查正文中的姓名和网址。',
    saved: '已保存私人随记',
    retry: '重试本次保存',
    large: '所选内容超过随记容量。请减少消息或使用 TXT。',
  },
  'zh-Hant': {
    review: '預覽隨記',
    lead: '我的引言（選填）',
    hint: '只有勾選的訊息會存入私人隨記。編號對應原始對話，請檢查內文中的姓名和網址。',
    saved: '已儲存私人隨記',
    retry: '重試這次儲存',
    large: '選取的內容超過隨記容量。請減少訊息或使用 TXT。',
  },
};
