import type { Locale } from '../paraglide/runtime.js';

/** Short navigation labels; existing editing, release and failure messages retain their owners. */
const en = {
  departure: {
    title: 'Leave Studio?',
    unsaved: 'Unsaved changes in this workspace will be lost when you leave.',
    pending:
      'A request is still running or its result is unknown. Stay to keep the option to retry. The request may still finish after you leave.',
  },
  closeHistory: 'Close history',
  newDraft: 'New draft',
  returnToDocument: 'Return to documents',
  historyHelp:
    'History compares saved versions. Your working draft stays in the editor; copying a version requires a separate confirmation.',
  draftActions: 'Draft actions',
  draftFilter: 'Filter draft titles on this page',
  noMatchingDrafts: 'No drafts on this page match.',
  publication: 'Prepare and publish',
  workDetails: 'About this workspace',
  chapter: 'Chapter draft',
  article: 'Article draft',
  column: 'Column',
};
export const workbenchCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    departure: {
      title: '要離開 Studio 嗎？',
      unsaved: '離開時，此工作區內尚未儲存的變更將會遺失。',
      pending: '請求仍在處理，或結果尚未確認。留在此頁可保留重試的機會。離開後，請求仍可能完成。',
    },
    closeHistory: '關閉歷史記錄',
    newDraft: '新增草稿',
    returnToDocument: '返回文件',
    historyHelp: '歷史記錄比較已儲存的版本。編輯器會保留目前的草稿；複製版本需要另外確認。',
    draftActions: '草稿操作',
    draftFilter: '篩選此頁的草稿標題',
    noMatchingDrafts: '此頁沒有符合的草稿。',
    publication: '準備與發布',
    workDetails: '關於此工作區',
    chapter: '章節草稿',
    article: '文章草稿',
    column: '專欄',
  },
  'zh-Hans': {
    departure: {
      title: '要离开 Studio 吗？',
      unsaved: '离开时，此工作区内尚未保存的变更将会丢失。',
      pending: '请求仍在处理，或结果尚未确认。留在此页可保留重试的机会。离开后，请求仍可能完成。',
    },
    closeHistory: '关闭历史记录',
    newDraft: '新建草稿',
    returnToDocument: '返回文稿',
    historyHelp: '历史记录比较已保存的版本。编辑器会保留当前草稿；复制版本需要另外确认。',
    draftActions: '草稿操作',
    draftFilter: '筛选此页的草稿标题',
    noMatchingDrafts: '此页没有匹配的草稿。',
    publication: '准备与发布',
    workDetails: '关于此工作区',
    chapter: '章节草稿',
    article: '文章草稿',
    column: '专栏',
  },
  ja: {
    departure: {
      title: 'Studio から移動しますか？',
      unsaved: 'このワークスペースから移動すると、保存していない変更は失われます。',
      pending:
        '処理中のリクエストがあるか、結果を確認できていません。再試行するにはこのページに留まってください。移動後もリクエストが完了する場合があります。',
    },
    closeHistory: '履歴を閉じる',
    newDraft: '新しい下書き',
    returnToDocument: '文書に戻る',
    historyHelp: '履歴では保存済みの版を比較します。編集中の下書きは保持され、版をコピーするには別途確認が必要です。',
    draftActions: '下書きの操作',
    draftFilter: 'このページの下書きをタイトルで絞り込む',
    noMatchingDrafts: 'このページに一致する下書きはありません。',
    publication: '公開の準備',
    workDetails: 'このワークスペースについて',
    chapter: '章の下書き',
    article: '記事の下書き',
    column: '連載',
  },
  ko: {
    departure: {
      title: 'Studio에서 나가시겠어요?',
      unsaved: '이 작업 공간에서 나가면 저장하지 않은 변경 사항이 사라집니다.',
      pending:
        '요청이 진행 중이거나 결과를 확인할 수 없습니다. 다시 시도하려면 이 페이지에 머무르세요. 나간 뒤에도 요청이 완료될 수 있습니다.',
    },
    closeHistory: '기록 닫기',
    newDraft: '새 초안',
    returnToDocument: '문서로 돌아가기',
    historyHelp:
      '저장된 버전을 비교합니다. 작성 중인 초안은 편집기에 유지되며 버전을 복사하려면 별도의 확인이 필요합니다.',
    draftActions: '초안 작업',
    draftFilter: '이 페이지의 초안을 제목으로 필터링',
    noMatchingDrafts: '이 페이지에 일치하는 초안이 없습니다.',
    publication: '공개 준비 및 게시',
    workDetails: '이 작업 공간 정보',
    chapter: '장 초안',
    article: '글 초안',
    column: '연재',
  },
  de: {
    departure: {
      title: 'Studio verlassen?',
      unsaved: 'Nicht gespeicherte Änderungen in diesem Arbeitsbereich gehen beim Verlassen verloren.',
      pending:
        'Eine Anfrage läuft noch oder ihr Ergebnis ist unbekannt. Bleib hier, damit du es erneut versuchen kannst. Die Anfrage kann auch nach dem Verlassen abgeschlossen werden.',
    },
    closeHistory: 'Verlauf schließen',
    newDraft: 'Neuer Entwurf',
    returnToDocument: 'Zurück zu den Dokumenten',
    historyHelp:
      'Der Verlauf vergleicht gespeicherte Versionen. Dein Entwurf bleibt im Editor; das Kopieren einer Version erfordert eine eigene Bestätigung.',
    draftActions: 'Entwurfsaktionen',
    draftFilter: 'Entwurfstitel auf dieser Seite filtern',
    noMatchingDrafts: 'Auf dieser Seite gibt es keine passenden Entwürfe.',
    publication: 'Vorbereiten und veröffentlichen',
    workDetails: 'Über diesen Arbeitsbereich',
    chapter: 'Kapitelentwurf',
    article: 'Artikelentwurf',
    column: 'Kolumne',
  },
  fr: {
    departure: {
      title: 'Quitter Studio ?',
      unsaved: 'Les modifications non enregistrées dans cet espace de travail seront perdues si vous quittez la page.',
      pending:
        'Une demande est en cours ou son résultat reste inconnu. Restez sur la page pour pouvoir réessayer. La demande peut encore aboutir après votre départ.',
    },
    closeHistory: 'Fermer l’historique',
    newDraft: 'Nouveau brouillon',
    returnToDocument: 'Revenir aux documents',
    historyHelp:
      'L’historique compare les versions enregistrées. Le brouillon reste dans l’éditeur ; copier une version demande une confirmation distincte.',
    draftActions: 'Actions sur le brouillon',
    draftFilter: 'Filtrer les titres des brouillons sur cette page',
    noMatchingDrafts: 'Aucun brouillon de cette page ne correspond.',
    publication: 'Préparer et publier',
    workDetails: 'À propos de cet espace',
    chapter: 'Brouillon de chapitre',
    article: 'Brouillon d’article',
    column: 'Chronique',
  },
  es: {
    departure: {
      title: '¿Salir de Studio?',
      unsaved: 'Los cambios sin guardar en este espacio de trabajo se perderán al salir.',
      pending:
        'Hay una solicitud en curso o se desconoce su resultado. Quédate para poder volver a intentarlo. La solicitud puede completarse después de que salgas.',
    },
    closeHistory: 'Cerrar historial',
    newDraft: 'Nuevo borrador',
    returnToDocument: 'Volver a los documentos',
    historyHelp:
      'El historial compara versiones guardadas. El borrador permanece en el editor; copiar una versión requiere una confirmación aparte.',
    draftActions: 'Acciones del borrador',
    draftFilter: 'Filtrar los títulos de los borradores de esta página',
    noMatchingDrafts: 'No hay borradores que coincidan en esta página.',
    publication: 'Preparar y publicar',
    workDetails: 'Acerca de este espacio',
    chapter: 'Borrador del capítulo',
    article: 'Borrador del artículo',
    column: 'Columna',
  },
};
