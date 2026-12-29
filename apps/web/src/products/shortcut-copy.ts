import type { Locale } from '../paraglide/runtime.js';

type Copy = {
  title: string;
  pinned: string;
  scope: string;
  guest: string;
  repair: string;
  unavailable: string;
  blocked: string;
  changed: string;
  full: string;
};

export const shortcutCopy: Record<Locale, Copy> = {
  en: {
    pinned: 'In your shortcuts',
    title: 'Shortcuts',
    guest: 'Choose up to six links for this page and the Products menu in this browser.',
    scope: 'Choose up to six links for this page and the Products menu.',
    blocked: 'Allow site storage in this browser to save shortcuts.',
    changed: 'Shortcuts changed. Close and reopen to see the latest menu.',
    unavailable: 'Unavailable shortcuts',
    repair: 'Some shortcuts are unavailable. Saving keeps only the links shown.',
    full: 'Remove a shortcut to add another.',
  },
  'zh-Hant': {
    pinned: '已加入捷徑',
    title: '捷徑',
    guest: '最多選六個常用連結，顯示在此瀏覽器的本頁和「產品」選單中。',
    scope: '最多選六個連結，顯示在本頁和「產品」選單中。',
    blocked: '請允許此網站在瀏覽器中儲存資料，才能儲存捷徑。',
    changed: '捷徑已變更，請關閉後重新開啟以查看最新選單。',
    unavailable: '部分捷徑無法使用',
    repair: '部分捷徑無法使用。儲存後只會保留顯示的連結。',
    full: '移除一個捷徑後即可新增。',
  },
  'zh-Hans': {
    pinned: '已加入快捷入口',
    title: '快捷入口',
    guest: '最多选择六个常用链接，显示在此浏览器的本页和“产品”菜单中。',
    scope: '最多选择六个链接，显示在本页和“产品”菜单中。',
    blocked: '请允许此网站在浏览器中存储数据，才能保存快捷入口。',
    changed: '快捷入口已更改，请关闭后重新打开以查看最新菜单。',
    unavailable: '部分快捷入口不可用',
    repair: '部分快捷入口不可用。保存后仅保留显示的链接。',
    full: '移除一个快捷入口后即可添加。',
  },
  ja: {
    pinned: 'ショートカットに追加済み',
    title: 'ショートカット',
    guest: 'このブラウザーで、このページと製品メニューに表示するリンクを6件まで選べます。',
    scope: 'このページと製品メニューに表示するリンクを6件まで選べます。',
    blocked: '保存するにはブラウザーでサイトデータの保存を許可してください。',
    changed: 'ショートカットが変更されました。閉じてから開き直してください。',
    unavailable: '利用できないショートカット',
    repair: '一部のショートカットは利用できません。保存すると、表示中のリンクだけが残ります。',
    full: '追加するにはショートカットを1件削除してください。',
  },
  ko: {
    pinned: '바로가기에 추가됨',
    title: '바로가기',
    guest: '이 브라우저에서 이 페이지와 제품 메뉴에 표시할 링크를 최대 6개까지 선택하세요.',
    scope: '이 페이지와 제품 메뉴에 표시할 링크를 최대 6개까지 선택하세요.',
    blocked: '바로가기를 저장하려면 브라우저에서 사이트 데이터 저장을 허용하세요.',
    changed: '바로가기가 변경되었습니다. 최신 메뉴를 보려면 닫고 다시 여세요.',
    unavailable: '사용할 수 없는 바로가기',
    repair: '일부 바로가기를 사용할 수 없습니다. 저장하면 표시된 링크만 남습니다.',
    full: '바로가기를 하나 삭제하면 더 추가할 수 있습니다.',
  },
  de: {
    pinned: 'In deinen Kurzbefehlen',
    title: 'Kurzbefehle',
    guest: 'Wähle bis zu sechs Links für diese Seite und das Produktmenü in diesem Browser.',
    scope: 'Wähle bis zu sechs Links für diese Seite und das Produktmenü.',
    blocked: 'Erlaube das Speichern von Websitedaten für diese Kurzbefehle.',
    changed: 'Die Kurzbefehle haben sich geändert. Schließe den Dialog und öffne ihn erneut.',
    unavailable: 'Nicht verfügbare Kurzbefehle',
    repair: 'Einige Kurzbefehle sind nicht verfügbar. Beim Speichern bleiben nur die angezeigten Links erhalten.',
    full: 'Entferne einen Kurzbefehl, um einen weiteren hinzuzufügen.',
  },
  es: {
    pinned: 'En tus accesos directos',
    title: 'Accesos directos',
    guest: 'Elige hasta seis enlaces para esta página y el menú de productos en este navegador.',
    scope: 'Elige hasta seis enlaces para esta página y el menú de productos.',
    blocked: 'Permite que este sitio guarde datos en el navegador para guardar los accesos directos.',
    changed: 'Los accesos han cambiado. Cierra y vuelve a abrir el diálogo para ver el menú actualizado.',
    unavailable: 'Accesos directos no disponibles',
    repair: 'Algunos accesos ya no están disponibles. Solo se guardarán los enlaces visibles.',
    full: 'Quita un acceso directo para añadir otro.',
  },
  fr: {
    pinned: 'Dans vos raccourcis',
    title: 'Raccourcis',
    guest: 'Choisissez jusqu’à six liens pour cette page et le menu des produits dans ce navigateur.',
    scope: 'Choisissez jusqu’à six liens pour cette page et le menu des produits.',
    blocked: 'Autorisez le stockage des données du site pour enregistrer les raccourcis.',
    changed: 'Les raccourcis ont changé. Fermez puis rouvrez la fenêtre pour voir le menu à jour.',
    unavailable: 'Raccourcis indisponibles',
    repair: 'Certains raccourcis sont indisponibles. Seuls les liens affichés seront conservés à l’enregistrement.',
    full: 'Retirez un raccourci pour en ajouter un autre.',
  },
};
