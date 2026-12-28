import type { Locale } from '../../../paraglide/runtime.js';

type Copy = { title: string; scope: string; first: string; last: string; add: string; another: string };

export const privateListCopy = {
  en: {
    title: 'Add to a private list',
    scope: 'Only the post link goes in the list. Opening it still requires group access.',
    first: 'At the start',
    last: 'At the end',
    add: 'Add link',
    another: 'Choose another list',
  },
  'zh-Hans': {
    title: '加入私人清单',
    scope: '清单只保存帖子链接。打开帖子仍需小组访问权限。',
    first: '放在开头',
    last: '放在末尾',
    add: '添加链接',
    another: '选择其他清单',
  },
  'zh-Hant': {
    title: '加入私人清單',
    scope: '清單只會儲存貼文連結。開啟貼文仍需群組存取權。',
    first: '放在開頭',
    last: '放在末尾',
    add: '加入連結',
    another: '選擇其他清單',
  },
  ja: {
    title: '非公開リストに追加',
    scope: 'リストには投稿へのリンクだけが入ります。投稿を開くにはグループへのアクセス権が必要です。',
    first: '先頭に追加',
    last: '末尾に追加',
    add: 'リンクを追加',
    another: '別のリストを選ぶ',
  },
  ko: {
    title: '비공개 목록에 추가',
    scope: '목록에는 게시물 링크만 저장합니다. 게시물을 열려면 그룹 접근 권한이 필요합니다.',
    first: '맨 앞에',
    last: '맨 뒤에',
    add: '링크 추가',
    another: '다른 목록 선택',
  },
  de: {
    title: 'Zu einer privaten Liste hinzufügen',
    scope: 'Die Liste enthält nur den Link zum Beitrag. Zum Öffnen ist weiterhin Gruppenzugang erforderlich.',
    first: 'Am Anfang',
    last: 'Am Ende',
    add: 'Link hinzufügen',
    another: 'Andere Liste wählen',
  },
  fr: {
    title: 'Ajouter à une liste privée',
    scope: 'Seul le lien vers le message sera ajouté. Il faudra toujours avoir accès au groupe pour le lire.',
    first: 'Au début',
    last: 'À la fin',
    add: 'Ajouter le lien',
    another: 'Choisir une autre liste',
  },
  es: {
    title: 'Añadir a una lista privada',
    scope: 'Solo se añade el enlace a la publicación. Para abrirla se sigue necesitando acceso al grupo.',
    first: 'Al principio',
    last: 'Al final',
    add: 'Añadir enlace',
    another: 'Elegir otra lista',
  },
} satisfies Record<Locale, Copy>;
