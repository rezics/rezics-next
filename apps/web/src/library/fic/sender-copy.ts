import type { Locale } from '../../paraglide/runtime.js';

export const senderCopy = {
  en: {
    name: 'Recommender or group',
    scope:
      'Search current names on the recommendations you saved. Each page checks up to 12 links. Only you see this search.',
    unavailable: 'Links I couldn’t check',
    empty: 'No matches on this page',
    checked: 'Recommendations checked',
  },
  'zh-Hans': {
    name: '推荐人或小组',
    scope: '按你保存的推荐查找当前名字。每页最多核对 12 个链接，搜索内容仅自己可见。',
    unavailable: '暂时无法核对的链接',
    empty: '本页没有符合的推荐',
    checked: '已核对的推荐',
  },
  'zh-Hant': {
    name: '推薦人或小組',
    scope: '依你儲存的推薦查找目前的名稱。每頁最多核對 12 個連結，搜尋內容僅自己可見。',
    unavailable: '暫時無法核對的連結',
    empty: '本頁沒有符合的推薦',
    checked: '已核對的推薦',
  },
  ja: {
    name: '推薦した人またはグループ',
    scope:
      '保存した推薦を現在の名前で検索します。1 ページで最大 12 件のリンクを確認します。検索内容は自分だけに表示されます。',
    unavailable: '確認できなかったリンク',
    empty: 'このページに一致する推薦はありません',
    checked: '確認した推薦',
  },
  ko: {
    name: '추천인 또는 그룹',
    scope: '저장한 추천에서 현재 이름을 찾습니다. 페이지당 링크를 최대 12개 확인하며, 검색 내용은 나만 볼 수 있습니다.',
    unavailable: '확인하지 못한 링크',
    empty: '이 페이지에 일치하는 추천이 없습니다',
    checked: '확인한 추천',
  },
  de: {
    name: 'Name oder Gruppe',
    scope:
      'Suche in deinen gespeicherten Empfehlungen nach aktuellen Namen. Pro Seite werden bis zu 12 Links geprüft. Nur du siehst die Suche.',
    unavailable: 'Nicht prüfbare Links',
    empty: 'Keine Treffer auf dieser Seite',
    checked: 'Geprüfte Empfehlungen',
  },
  fr: {
    name: 'Personne ou groupe',
    scope:
      'Recherchez les noms actuels dans vos recommandations enregistrées. Chaque page vérifie jusqu’à 12 liens. Vous seul voyez la recherche.',
    unavailable: 'Liens non vérifiés',
    empty: 'Aucun résultat sur cette page',
    checked: 'Recommandations vérifiées',
  },
  es: {
    name: 'Persona o grupo',
    scope:
      'Busca por nombre actual en tus recomendaciones guardadas. Cada página verifica hasta 12 enlaces. Solo tú ves la búsqueda.',
    unavailable: 'Enlaces sin verificar',
    empty: 'Sin resultados en esta página',
    checked: 'Recomendaciones revisadas',
  },
} satisfies Record<Locale, Record<string, string>>;
