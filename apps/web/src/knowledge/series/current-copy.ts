import type { Locale } from '../../paraglide/runtime.js';

const en = {
  latest: 'Copy latest link',
  edition: 'Copy this version',
  guide: 'The latest link follows this recommendation. This version keeps the same notes in the same order.',
  missing: 'This notebook could not be found under that name. Check the profile or try again.',
};

export const currentCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    latest: '复制最新版链接',
    edition: '复制本次版本',
    guide: '最新版链接会跟随这条推荐更新。本次版本保留当前选篇和顺序。',
    missing: '未找到这个名称的笔记集。请查看推荐人的主页或重试。',
  },
  'zh-Hant': {
    latest: '複製最新版連結',
    edition: '複製本次版本',
    guide: '最新版連結會隨這則推薦更新。本次版本保留目前的選篇和順序。',
    missing: '找不到這個名稱的筆記集。請查看推薦人的個人檔案或再試一次。',
  },
  de: {
    latest: 'Aktuellen Link kopieren',
    edition: 'Diese Version kopieren',
    guide: 'Der aktuelle Link folgt der Empfehlung. Diese Version behält die Auswahl und Reihenfolge der Notizen bei.',
    missing: 'Unter diesem Namen ist kein Notizbuch verfügbar. Öffne das Profil oder versuche es erneut.',
  },
  fr: {
    latest: 'Copier le lien à jour',
    edition: 'Copier cette version',
    guide: 'Le lien à jour suit la recommandation. Cette version conserve les mêmes notes dans le même ordre.',
    missing: 'Impossible de trouver ce carnet sous ce nom. Consultez le profil ou réessayez.',
  },
  es: {
    latest: 'Copiar enlace actualizado',
    edition: 'Copiar esta versión',
    guide: 'El enlace actualizado sigue la recomendación. Esta versión conserva las mismas notas en el mismo orden.',
    missing: 'No se encontró un cuaderno con este nombre. Consulta el perfil o vuelve a intentarlo.',
  },
  ja: {
    latest: '最新版のリンクをコピー',
    edition: 'この版をコピー',
    guide: '最新版のリンクはおすすめの更新を反映します。この版ではノートとその順番が固定されます。',
    missing: 'この名前のノートブックが見つかりません。プロフィールを確認するか、もう一度お試しください。',
  },
  ko: {
    latest: '최신 링크 복사',
    edition: '이 버전 복사',
    guide: '최신 링크는 추천의 변경 사항을 반영합니다. 이 버전은 현재 노트와 순서를 유지합니다.',
    missing: '이 이름의 노트를 찾을 수 없습니다. 프로필을 확인하거나 다시 시도하세요.',
  },
};
