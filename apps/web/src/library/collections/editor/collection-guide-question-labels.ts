import type { Locale } from '../../../paraglide/runtime.js';

export const questionLabels = {
  en: {
    review: 'Review question saved in this browser',
    scope: 'Only add your own question. It will be visible if you share the new list.',
    append: 'Add to my note',
    added: 'Added to your draft',
    changed: 'The browser save changed. Reopen the preview to check it.',
  },
  'zh-Hant': {
    review: '查看此瀏覽器儲存的問題',
    scope: '只加入你自己的問題。分享新清單時，其他人也會看到問題。',
    append: '加入我的筆記',
    added: '已加入草稿',
    changed: '瀏覽器儲存的內容已變更。請重新開啟預覽確認。',
  },
  'zh-Hans': {
    review: '查看此浏览器保存的问题',
    scope: '只添加你自己的问题。分享新清单时，其他人也能看到问题。',
    append: '添加到我的笔记',
    added: '已添加到草稿',
    changed: '浏览器保存的内容已改变。请重新打开预览查看。',
  },
  ja: {
    review: 'このブラウザに保存した質問を確認',
    scope: '自分の質問だけを追加してください。新しいリストを共有すると、質問も公開されます。',
    append: '自分のメモに追加',
    added: '下書きに追加しました',
    changed: 'ブラウザの保存内容が変わりました。プレビューを開き直して確認してください。',
  },
  ko: {
    review: '이 브라우저에 저장된 질문 확인',
    scope: '본인의 질문만 추가하세요. 새 목록을 공유하면 질문도 다른 사람에게 보입니다.',
    append: '내 메모에 추가',
    added: '초안에 추가했습니다',
    changed: '브라우저에 저장된 내용이 바뀌었습니다. 미리보기를 다시 열어 확인하세요.',
  },
  fr: {
    review: 'Voir la question enregistrée dans ce navigateur',
    scope: 'Ajoutez uniquement votre propre question. Elle sera visible si vous partagez la nouvelle liste.',
    append: 'Ajouter à ma note',
    added: 'Question ajoutée au brouillon',
    changed: 'La sauvegarde du navigateur a changé. Rouvrez l’aperçu pour la vérifier.',
  },
  de: {
    review: 'Im Browser gespeicherte Frage ansehen',
    scope: 'Füge nur deine eigene Frage hinzu. Wenn du die neue Liste teilst, ist auch die Frage sichtbar.',
    append: 'An meine Notiz anhängen',
    added: 'Zum Entwurf hinzugefügt',
    changed: 'Der Eintrag im Browser hat sich geändert. Öffne die Vorschau erneut, um ihn zu prüfen.',
  },
  es: {
    review: 'Ver la pregunta guardada en este navegador',
    scope: 'Añade solo tu propia pregunta. Si compartes la nueva lista, la pregunta también será visible.',
    append: 'Añadir a mi nota',
    added: 'Pregunta añadida al borrador',
    changed: 'Lo guardado en el navegador ha cambiado. Vuelve a abrir la vista previa para revisarlo.',
  },
} satisfies Record<Locale, Record<string, string>>;
