import bindings from './scene-concepts.json';

/** Codes identify vocabulary entries. Only the deployment's reviewed bindings identify Subjects. */
type Labels = {
  en: string;
  'zh-Hans': string;
  'zh-Hant': string;
  ja: string;
  de: string;
  es: string;
  fr: string;
  ko: string;
};
const labels = (
  en: string,
  hans: string,
  hant: string,
  ja: string,
  de: string,
  es: string,
  fr: string,
  ko: string,
): Labels => ({
  en,
  'zh-Hans': hans,
  'zh-Hant': hant,
  ja,
  de,
  es,
  fr,
  ko,
});

export const sceneGroups = {
  mood: labels('Mood', '情绪', '情緒', '感情', 'Stimmung', 'Estado de ánimo', 'Émotion', '감정'),
  atmosphere: labels('Atmosphere', '氛围', '氛圍', '雰囲気', 'Atmosphäre', 'Ambiente', 'Atmosphère', '분위기'),
  scene: labels('Setting', '场景', '場景', '舞台', 'Schauplatz', 'Escenario', 'Décor', '배경'),
  narrative: labels(
    'Story moment',
    '叙事情境',
    '敘事情境',
    '物語の場面',
    'Erzählmoment',
    'Momento narrativo',
    'Moment du récit',
    '이야기 속 장면',
  ),
  instrument: labels('Instrument', '乐器', '樂器', '楽器', 'Instrument', 'Instrumento', 'Instrument', '악기'),
  style: labels(
    'Musical style',
    '音乐风格',
    '音樂風格',
    '音楽ジャンル',
    'Musikstil',
    'Estilo musical',
    'Style musical',
    '음악 스타일',
  ),
  energy: labels('Energy', '强度', '強度', '強さ', 'Intensität', 'Intensidad', 'Intensité', '강도'),
  vocals: labels('Vocals', '人声', '人聲', 'ボーカル', 'Gesang', 'Voces', 'Voix', '보컬'),
  creation: labels(
    'Creation method',
    '创作方式',
    '創作方式',
    '制作方法',
    'Entstehungsweise',
    'Método de creación',
    'Méthode de création',
    '창작 방식',
  ),
};

export type SceneGroup = keyof typeof sceneGroups;

export type SceneConcept = {
  group: SceneGroup;
  code: string;
  labels: Labels;
  property: 'schema:keywords' | 'schema:genre';
};

const entry =
  (group: SceneGroup) =>
  (code: string, ...names: Parameters<typeof labels>): SceneConcept => ({
    group,
    code,
    labels: labels(...names),
    property: group === 'style' ? 'schema:genre' : 'schema:keywords',
  });

const mood = entry('mood');
const atmosphere = entry('atmosphere');
const scene = entry('scene');
const narrative = entry('narrative');
const instrument = entry('instrument');
const style = entry('style');
const energy = entry('energy');
const vocals = entry('vocals');
const creation = entry('creation');

export const sceneVocabulary: readonly SceneConcept[] = [
  mood('warm', 'Warm', '温暖', '溫暖', '温かい', 'Warm', 'Cálido', 'Chaleureux', '따뜻함'),
  mood(
    'hopeful',
    'Hopeful',
    '充满希望',
    '充滿希望',
    '希望に満ちた',
    'Hoffnungsvoll',
    'Esperanzado',
    'Plein d’espoir',
    '희망참',
  ),
  mood('lighthearted', 'Lighthearted', '轻松', '輕鬆', '軽快', 'Unbeschwert', 'Despreocupado', 'Insouciant', '경쾌함'),
  mood('sad', 'Sad', '悲伤', '悲傷', '悲しい', 'Traurig', 'Triste', 'Triste', '슬픔'),
  mood('uneasy', 'Uneasy', '不安', '不安', '不安', 'Unruhig', 'Inquieto', 'Inquiet', '불안함'),
  mood('lonely', 'Lonely', '孤独', '孤獨', '孤独', 'Einsam', 'Solitario', 'Solitaire', '외로움'),
  mood('tense', 'Tense', '紧张', '緊張', '緊張感', 'Angespannt', 'Tenso', 'Tendu', '긴장감'),
  mood('tender', 'Tender', '温柔', '溫柔', '優しい', 'Zärtlich', 'Tierno', 'Tendre', '다정함'),
  mood('reflective', 'Reflective', '沉思', '沉思', '内省的', 'Nachdenklich', 'Reflexivo', 'Méditatif', '사색적'),
  mood('nostalgic', 'Nostalgic', '怀旧', '懷舊', '懐かしい', 'Nostalgisch', 'Nostálgico', 'Nostalgique', '그리움'),
  atmosphere('sacred', 'Sacred', '神圣', '神聖', '神聖', 'Sakral', 'Sagrado', 'Sacré', '성스러움'),
  atmosphere('dreamlike', 'Dreamlike', '梦幻', '夢幻', '幻想的', 'Traumhaft', 'Onírico', 'Onirique', '몽환적'),
  atmosphere('eerie', 'Eerie', '诡异', '詭異', '不気味', 'Unheimlich', 'Siniestro', 'Inquiétant', '으스스함'),
  atmosphere('epic', 'Epic', '史诗', '史詩', '壮大', 'Episch', 'Épico', 'Épique', '웅장함'),
  atmosphere('peaceful', 'Peaceful', '宁静', '寧靜', '穏やか', 'Friedlich', 'Apacible', 'Paisible', '평화로움'),
  atmosphere(
    'mysterious',
    'Mysterious',
    '神秘',
    '神秘',
    '神秘的',
    'Geheimnisvoll',
    'Misterioso',
    'Mystérieux',
    '신비로움',
  ),
  atmosphere('oppressive', 'Oppressive', '压抑', '壓抑', '重苦しい', 'Bedrückend', 'Opresivo', 'Oppressant', '답답함'),
  scene('church', 'Church', '教堂', '教堂', '教会', 'Kirche', 'Iglesia', 'Église', '교회'),
  scene('dusk', 'Dusk', '黄昏', '黃昏', '夕暮れ', 'Abenddämmerung', 'Anochecer', 'Crépuscule', '해 질 녘'),
  scene('forest', 'Forest', '森林', '森林', '森', 'Wald', 'Bosque', 'Forêt', '숲'),
  scene(
    'rainy-night',
    'Rainy night',
    '雨夜',
    '雨夜',
    '雨の夜',
    'Regennacht',
    'Noche lluviosa',
    'Nuit pluvieuse',
    '비 오는 밤',
  ),
  scene('ruins', 'Ruins', '废墟', '廢墟', '廃墟', 'Ruinen', 'Ruinas', 'Ruines', '폐허'),
  scene('city', 'City', '城市', '城市', '都市', 'Stadt', 'Ciudad', 'Ville', '도시'),
  scene('ocean', 'Ocean', '海洋', '海洋', '海', 'Ozean', 'Océano', 'Océan', '바다'),
  narrative('reunion', 'Reunion', '重逢', '重逢', '再会', 'Wiedersehen', 'Reencuentro', 'Retrouvailles', '재회'),
  narrative('farewell', 'Farewell', '告别', '告別', '別れ', 'Abschied', 'Despedida', 'Adieux', '작별'),
  narrative('battle', 'Battle', '战斗', '戰鬥', '戦闘', 'Schlacht', 'Batalla', 'Bataille', '전투'),
  narrative(
    'revelation',
    'Revelation',
    '揭示真相',
    '揭示真相',
    '真相の発覚',
    'Enthüllung',
    'Revelación',
    'Révélation',
    '진실이 드러나는 순간',
  ),
  narrative('exploration', 'Exploration', '探索', '探索', '探索', 'Erkundung', 'Exploración', 'Exploration', '탐험'),
  narrative('dialogue', 'Dialogue', '对话', '對話', '会話', 'Dialog', 'Diálogo', 'Dialogue', '대화'),
  narrative('chase', 'Chase', '追逐', '追逐', '追跡', 'Verfolgungsjagd', 'Persecución', 'Poursuite', '추격'),
  instrument('piano', 'Piano', '钢琴', '鋼琴', 'ピアノ', 'Klavier', 'Piano', 'Piano', '피아노'),
  instrument(
    'pipe-organ',
    'Pipe organ',
    '管风琴',
    '管風琴',
    'パイプオルガン',
    'Pfeifenorgel',
    'Órgano de tubos',
    'Orgue à tuyaux',
    '파이프 오르간',
  ),
  instrument('violin', 'Violin', '小提琴', '小提琴', 'バイオリン', 'Violine', 'Violín', 'Violon', '바이올린'),
  instrument('guitar', 'Guitar', '吉他', '吉他', 'ギター', 'Gitarre', 'Guitarra', 'Guitare', '기타'),
  instrument('flute', 'Flute', '长笛', '長笛', 'フルート', 'Flöte', 'Flauta', 'Flûte', '플루트'),
  instrument(
    'synthesizer',
    'Synthesizer',
    '合成器',
    '合成器',
    'シンセサイザー',
    'Synthesizer',
    'Sintetizador',
    'Synthétiseur',
    '신시사이저',
  ),
  style(
    'ambient',
    'Ambient',
    '氛围音乐',
    '氛圍音樂',
    'アンビエント',
    'Ambient',
    'Música ambiental',
    'Ambient',
    '앰비언트',
  ),
  style(
    'orchestral',
    'Orchestral',
    '管弦乐',
    '管弦樂',
    '管弦楽',
    'Orchestermusik',
    'Música orquestal',
    'Musique orchestrale',
    '관현악',
  ),
  style('lo-fi', 'Lo-fi', '低保真音乐', '低傳真音樂', 'ローファイ', 'Lo-Fi', 'Lo-fi', 'Lo-fi', '로파이'),
  style(
    'electronic',
    'Electronic',
    '电子音乐',
    '電子音樂',
    '電子音楽',
    'Elektronische Musik',
    'Música electrónica',
    'Musique électronique',
    '전자 음악',
  ),
  style('folk', 'Folk', '民谣', '民謠', 'フォーク', 'Folk', 'Folk', 'Folk', '포크'),
  style('jazz', 'Jazz', '爵士乐', '爵士樂', 'ジャズ', 'Jazz', 'Jazz', 'Jazz', '재즈'),
  energy(
    'very-low',
    'Very low energy',
    '强度极低',
    '強度極低',
    '非常に穏やか',
    'Sehr geringe Intensität',
    'Intensidad muy baja',
    'Très faible intensité',
    '매우 낮은 강도',
  ),
  energy(
    'low',
    'Low energy',
    '低强度',
    '低強度',
    '控えめ',
    'Geringe Intensität',
    'Intensidad baja',
    'Faible intensité',
    '낮은 강도',
  ),
  energy(
    'moderate',
    'Moderate energy',
    '中等强度',
    '中等強度',
    '中程度',
    'Mittlere Intensität',
    'Intensidad media',
    'Intensité moyenne',
    '중간 강도',
  ),
  energy(
    'high',
    'High energy',
    '高强度',
    '高強度',
    '激しい',
    'Hohe Intensität',
    'Intensidad alta',
    'Forte intensité',
    '높은 강도',
  ),
  energy(
    'very-high',
    'Very high energy',
    '强度极高',
    '強度極高',
    '非常に激しい',
    'Sehr hohe Intensität',
    'Intensidad muy alta',
    'Très forte intensité',
    '매우 높은 강도',
  ),
  vocals(
    'instrumental',
    'Instrumental',
    '无人声',
    '無人聲',
    'ボーカルなし',
    'Ohne Gesang',
    'Sin voces',
    'Sans voix',
    '보컬 없음',
  ),
  vocals('solo', 'Solo vocals', '独唱', '獨唱', '独唱', 'Sologesang', 'Voz solista', 'Voix solo', '독창'),
  vocals('choir', 'Choir', '合唱', '合唱', '合唱', 'Chor', 'Coro', 'Chœur', '합창'),
  vocals(
    'wordless',
    'Wordless vocals',
    '无词吟唱',
    '無詞吟唱',
    '歌詞のない歌声',
    'Wortloser Gesang',
    'Voces sin letra',
    'Chant sans paroles',
    '가사 없는 보컬',
  ),
  creation(
    'human',
    'Human-created',
    '人工创作',
    '人工創作',
    '人による制作',
    'Von Menschen geschaffen',
    'Creación humana',
    'Création humaine',
    '사람이 창작',
  ),
  creation(
    'assisted',
    'AI-assisted',
    'AI 辅助创作',
    'AI 輔助創作',
    'AIを補助に使用',
    'Mit KI-Unterstützung',
    'Creación asistida por IA',
    'Création assistée par IA',
    'AI 보조 창작',
  ),
  creation(
    'generated',
    'AI-generated',
    'AI 生成',
    'AI 生成',
    'AI生成',
    'KI-generiert',
    'Generado por IA',
    'Génération par IA',
    'AI 생성',
  ),
];

export const sceneConceptIds: Readonly<Record<string, string>> = bindings.concepts;
