import type { Locale } from '../paraglide/runtime.js';

const messages: Record<Locale, { shared: string; guard: string }> = {
  en: {
    shared: 'The notebook is shared. Your changes are still in the editor. Check notebook access before saving again.',
    guard:
      'This draft needs an unshared notebook for every save, even after undo. People given access later can read the note.',
  },
  de: {
    shared:
      'Das Notizbuch ist freigegeben. Deine Änderungen bleiben im Editor. Prüfe vor dem erneuten Speichern den Zugriff.',
    guard:
      'Dieser Entwurf kann auch nach dem Rückgängigmachen nur in einem nicht freigegebenen Notizbuch gespeichert werden. Wer später Zugriff erhält, kann die Notiz lesen.',
  },
  es: {
    shared: 'El cuaderno está compartido. Los cambios siguen en el editor. Revisa el acceso antes de volver a guardar.',
    guard:
      'Cada vez que guardes este borrador, incluso tras deshacer, el cuaderno debe estar sin compartir. Quienes reciban acceso después podrán leer la nota.',
  },
  fr: {
    shared:
      'Le carnet est partagé. Vos modifications restent dans l’éditeur. Vérifiez les accès avant d’enregistrer à nouveau.',
    guard:
      'À chaque enregistrement de ce brouillon, même après annulation, le carnet doit être non partagé. Les personnes qui obtiendront un accès pourront lire la note.',
  },
  ja: {
    shared: 'ノートブックは共有中です。変更はエディターに残っています。再保存の前にアクセス権を確認してください。',
    guard:
      '元に戻した後も、この下書きを保存するたびにノートブックが非共有である必要があります。後からアクセス権を付与された人はノートを読めます。',
  },
  ko: {
    shared: '공유 중인 노트북입니다. 변경 사항은 편집기에 남아 있습니다. 다시 저장하기 전에 접근 권한을 확인하세요.',
    guard:
      '실행 취소 후에도 이 초안을 저장할 때마다 노트북이 공유되지 않은 상태여야 합니다. 나중에 접근 권한을 받은 사람은 노트를 읽을 수 있습니다.',
  },
  'zh-Hans': {
    shared: '笔记本已共享。更改仍在编辑器中。再次保存前请检查访问权限。',
    guard: '每次保存此草稿时，笔记本都必须处于未共享状态，撤销后也一样。日后获得访问权限的人可以阅读此笔记。',
  },
  'zh-Hant': {
    shared: '筆記本已共享。變更仍在編輯器中。再次儲存前請檢查存取權限。',
    guard: '每次儲存此草稿時，筆記本都必須處於未共享狀態，復原後也一樣。日後取得存取權限的人可以閱讀此筆記。',
  },
};

export function revisionAudience(locale: string) {
  return messages[locale as Locale] ?? messages.en;
}
