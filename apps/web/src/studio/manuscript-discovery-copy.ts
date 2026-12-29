import type { Locale } from '../paraglide/runtime.js';

const en = {
  settings: 'Full title lookup settings',
  explain: 'If you allow it, anyone can find this opening by its full title until you republish it.',
  enable: 'Allow full title lookup',
  disable: 'Turn off full title lookup',
  linkAccess: (opening: string, review: string) =>
    `Even with lookup off, anyone with the link can read the opening while it’s public. To end public access, choose “${opening}” → “${review}”.`,
  on: 'Full title lookup is on. New listings can take a moment to appear.',
  off: 'Full title lookup is off.',
  linked: 'This opening has references. Only openings without references can be listed here.',
  reload: 'Couldn’t confirm the setting. Check again before making a change.',
  catalogue: 'Check this title in Books',
};

export const manuscriptDiscoveryCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    settings: '按书名查找设置',
    explain: '开启后，任何人都能用完整书名找到这个开篇。重新发布开篇后会自动关闭。',
    enable: '允许按完整书名查找',
    disable: '关闭按完整书名查找',
    linkAccess: (opening, review) =>
      `关闭查找后，只要开篇仍公开，读者就能通过原链接阅读。要停止公开阅读，请选择“${opening}” → “${review}”。`,
    on: '已允许按完整书名查找，稍后就能看到结果。',
    off: '已关闭按书名查找。',
    linked: '这个开篇已有引用。这里只列出没有引用的开篇。',
    reload: '暂时无法确认设置。请重新查看后再操作。',
    catalogue: '在图书目录中核对书名',
  },
  'zh-Hant': {
    settings: '依書名查找設定',
    explain: '開啟後，任何人都能用完整書名找到這個開篇。重新發布開篇後會自動關閉。',
    enable: '允許依完整書名查找',
    disable: '關閉依完整書名查找',
    linkAccess: (opening, review) =>
      `關閉查找後，只要開篇仍公開，讀者就能透過原連結閱讀。若要停止公開閱讀，請選擇「${opening}」→「${review}」。`,
    on: '已允許依完整書名查找，稍後就能看到結果。',
    off: '已關閉依書名查找。',
    linked: '這個開篇已有引用。這裡只列出沒有引用的開篇。',
    reload: '暫時無法確認設定。請重新查看後再操作。',
    catalogue: '在圖書目錄中核對書名',
  },
  ja: {
    settings: '書名で冒頭を探せるようにする',
    explain: 'オンにすると、書名全体を入力して誰でもこの冒頭を見つけられます。冒頭を再公開するとオフになります。',
    enable: '書名の完全一致での検索を許可',
    disable: '書名の完全一致での検索をオフにする',
    linkAccess: (opening, review) =>
      `検索をオフにしても、冒頭の公開中はリンクから引き続き読めます。公開を停止するには「${opening}」→「${review}」を選びます。`,
    on: '書名で検索できます。反映まで少し時間がかかることがあります。',
    off: '書名での検索はオフです。',
    linked: '参照先があるため、この冒頭はここには掲載できません。',
    reload: '設定を確認できませんでした。変更前にもう一度確認してください。',
    catalogue: '書籍目録で書名を確認',
  },
  ko: {
    settings: '제목으로 머리말 찾기 설정',
    explain: '켜면 누구나 전체 제목으로 이 머리말을 찾을 수 있습니다. 머리말을 다시 게시하면 설정이 꺼집니다.',
    enable: '전체 제목 검색 허용',
    disable: '전체 제목 검색 끄기',
    linkAccess: (opening, review) =>
      `검색을 꺼도 머리말이 공개된 동안에는 링크로 계속 읽을 수 있습니다. 공개를 중단하려면 ‘${opening}’ → ‘${review}’를 선택하세요.`,
    on: '전체 제목 검색을 허용했습니다. 반영까지 잠시 걸릴 수 있습니다.',
    off: '제목 검색이 꺼져 있습니다.',
    linked: '참조가 있는 머리말은 여기에 표시할 수 없습니다.',
    reload: '설정을 확인할 수 없습니다. 변경하기 전에 다시 확인하세요.',
    catalogue: '도서 목록에서 제목 확인',
  },
  de: {
    settings: 'Einleitung über den Titel finden lassen',
    explain:
      'Nach der Freigabe ist diese Einleitung über den vollständigen Titel auffindbar. Bei erneuter Veröffentlichung endet die Freigabe.',
    enable: 'Suche nach vollständigem Titel erlauben',
    disable: 'Suche nach vollständigem Titel deaktivieren',
    linkAccess: (opening, review) =>
      `Auch bei deaktivierter Titelsuche bleibt die Einleitung über den Link lesbar, solange sie öffentlich ist. Um den öffentlichen Zugriff zu beenden, wählen Sie „${opening}“ → „${review}“.`,
    on: 'Titelsuche aktiv. Der Eintrag erscheint eventuell erst in Kürze.',
    off: 'Titelsuche deaktiviert.',
    linked: 'Diese Einleitung enthält Verweise. Hier erscheinen nur Einleitungen ohne Verweise.',
    reload: 'Einstellung nicht bestätigt. Prüfen Sie sie vor einer Änderung erneut.',
    catalogue: 'Titel im Buchkatalog prüfen',
  },
  fr: {
    settings: 'Permettre la recherche par titre',
    explain:
      'Si vous activez cette option, toute personne connaissant le titre complet pourra trouver cette introduction. Une nouvelle publication désactive cette option.',
    enable: 'Autoriser la recherche par titre complet',
    disable: 'Désactiver la recherche par titre complet',
    linkAccess: (opening, review) =>
      `Même si la recherche est désactivée, le lien permet de lire l’introduction tant qu’elle est publique. Pour mettre fin à l’accès public, choisissez « ${opening} » → « ${review} ».`,
    on: 'Recherche par titre activée. L’affichage peut prendre un instant.',
    off: 'Recherche par titre désactivée.',
    linked: 'Cette introduction contient des références. Seules celles sans référence peuvent figurer ici.',
    reload: 'Réglage non confirmé. Vérifiez-le avant toute modification.',
    catalogue: 'Vérifier le titre dans le catalogue',
  },
  es: {
    settings: 'Permitir que encuentren la introducción por título',
    explain:
      'Si lo permites, cualquiera podrá encontrar esta introducción con el título completo. Volver a publicarla desactiva esta opción.',
    enable: 'Permitir la búsqueda por título completo',
    disable: 'Desactivar la búsqueda por título completo',
    linkAccess: (opening, review) =>
      `Aunque desactives la búsqueda, el enlace permite leer la introducción mientras sea pública. Para cerrar el acceso público, elige «${opening}» → «${review}».`,
    on: 'Búsqueda por título activada. Puede tardar un momento en aparecer.',
    off: 'Búsqueda por título desactivada.',
    linked: 'Esta introducción tiene referencias. Aquí solo se incluyen las que no tienen referencias.',
    reload: 'No se pudo confirmar el ajuste. Vuelve a consultarlo antes de hacer cambios.',
    catalogue: 'Comprobar el título en el catálogo',
  },
};
