import type { Locale } from '../paraglide/runtime.js';

type Copy = { title: string; scope: string; blocked: string; changed: string; full: string };

export const shortcutCopy: Record<Locale, Copy> = {
  en: {
    title: 'Shortcuts',
    scope: 'Choose up to six links for this page and the Products menu in this browser.',
    blocked: 'Allow site storage in this browser to save shortcuts.',
    changed: 'Shortcuts changed in another tab. Close and reopen to see them.',
    full: 'Remove a shortcut to add another.',
  },
  'zh-Hant': {
    title: '捷徑',
    scope: '最多選六個常用連結，顯示在此瀏覽器的本頁和「產品」選單中。',
    blocked: '請允許此網站在瀏覽器中儲存資料，才能儲存捷徑。',
    changed: '其他分頁已修改捷徑，請關閉後重新開啟查看。',
    full: '移除一個捷徑後即可新增。',
  },
  'zh-Hans': {
    title: '快捷入口',
    scope: '最多选择六个常用链接，显示在此浏览器的本页和“产品”菜单中。',
    blocked: '请允许此网站在浏览器中存储数据，才能保存快捷入口。',
    changed: '其他标签页已修改快捷入口，请关闭后重新打开查看。',
    full: '移除一个快捷入口后即可添加。',
  },
  ja: {
    title: 'ショートカット',
    scope: 'このブラウザーで、このページと製品メニューに表示するリンクを6件まで選べます。',
    blocked: '保存するにはブラウザーでサイトデータの保存を許可してください。',
    changed: '別のタブで変更されました。閉じてから開き直してください。',
    full: '追加するにはショートカットを1件削除してください。',
  },
  ko: {
    title: '바로가기',
    scope: '이 브라우저에서 이 페이지와 제품 메뉴에 표시할 링크를 최대 6개까지 선택하세요.',
    blocked: '바로가기를 저장하려면 브라우저에서 사이트 데이터 저장을 허용하세요.',
    changed: '다른 탭에서 바로가기를 변경했습니다. 닫고 다시 여세요.',
    full: '바로가기를 하나 삭제하면 더 추가할 수 있습니다.',
  },
  de: {
    title: 'Kurzbefehle',
    scope: 'Wähle bis zu sechs Links für diese Seite und das Produktmenü in diesem Browser.',
    blocked: 'Erlaube das Speichern von Websitedaten für diese Kurzbefehle.',
    changed: 'In einem anderen Tab gab es Änderungen. Schließe den Dialog und öffne ihn erneut.',
    full: 'Entferne einen Kurzbefehl, um einen weiteren hinzuzufügen.',
  },
  es: {
    title: 'Accesos directos',
    scope: 'Elige hasta seis enlaces para esta página y el menú de productos en este navegador.',
    blocked: 'Permite que este sitio guarde datos en el navegador para guardar los accesos directos.',
    changed: 'Los accesos cambiaron en otra pestaña. Cierra y vuelve a abrir el diálogo.',
    full: 'Quita un acceso directo para añadir otro.',
  },
  fr: {
    title: 'Raccourcis',
    scope: 'Choisissez jusqu’à six liens pour cette page et le menu des produits dans ce navigateur.',
    blocked: 'Autorisez le stockage des données du site pour enregistrer les raccourcis.',
    changed: 'Les raccourcis ont changé dans un autre onglet. Fermez puis rouvrez la fenêtre.',
    full: 'Retirez un raccourci pour en ajouter un autre.',
  },
};
