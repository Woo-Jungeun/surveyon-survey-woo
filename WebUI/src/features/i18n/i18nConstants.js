/**
 * SM-ED-08 다국어 — 상수 및 표준 언어/상태/문구 정의
 * 근거: docs/05_설문관리_API_DB/02_제작_수동/개발기획서/09_SM-ED-08_다국어.md
 *       20_화면개발명세/다국어_자동번역_보완.md
 */

export const LANGUAGE_REGIONS = ['전체', '아시아', '유럽', '아메리카', '중동 · 아프리카', '오세아니아'];

// TODO(열린 질문 3): HOpen.project_countrycode API(/api/common/countries?usage=survey_lang) 연동 전 기본 71개 언어 목록 사용
export const SURVEY_LANGUAGES = [
  { code: 'ko', name: '한국어', nativeName: '한국어', region: '아시아', rtl: false },
  { code: 'en', name: '영어 (미국)', nativeName: 'English (US)', region: '아메리카', rtl: false },
  { code: 'en-GB', name: '영어 (영국)', nativeName: 'English (UK)', region: '유럽', rtl: false },
  { code: 'en-AU', name: '영어 (호주)', nativeName: 'English (AU)', region: '오세아니아', rtl: false },
  { code: 'zh', name: '중국어 (간체)', nativeName: '中文(简体)', region: '아시아', rtl: false },
  { code: 'zh-TW', name: '중국어 (번체 · 대만)', nativeName: '中文(繁體)', region: '아시아', rtl: false },
  { code: 'zh-HK', name: '중국어 (번체 · 홍콩)', nativeName: '中文(香港)', region: '아시아', rtl: false },
  { code: 'ja', name: '일본어', nativeName: '日本語', region: '아시아', rtl: false },
  { code: 'vi', name: '베트남어', nativeName: 'Tiếng Việt', region: '아시아', rtl: false },
  { code: 'th', name: '태국어', nativeName: 'ไทย', region: '아시아', rtl: false },
  { code: 'id', name: '인도네시아어', nativeName: 'Bahasa Indonesia', region: '아시아', rtl: false },
  { code: 'ms', name: '말레이어', nativeName: 'Bahasa Melayu', region: '아시아', rtl: false },
  { code: 'tl', name: '필리핀어 (타갈로그)', nativeName: 'Filipino', region: '아시아', rtl: false },
  { code: 'km', name: '크메르어', nativeName: 'ខ្មែរ', region: '아시아', rtl: false },
  { code: 'lo', name: '라오어', nativeName: 'ລາວ', region: '아시아', rtl: false },
  { code: 'my', name: '미얀마어', nativeName: 'မြန်မာ', region: '아시아', rtl: false },
  { code: 'mn', name: '몽골어', nativeName: 'Монгол', region: '아시아', rtl: false },
  { code: 'hi', name: '힌디어', nativeName: 'हिन्दी', region: '아시아', rtl: false },
  { code: 'bn', name: '벵골어', nativeName: 'বাংলা', region: '아시아', rtl: false },
  { code: 'ur', name: '우르두어', nativeName: 'اردو', region: '아시아', rtl: true },
  { code: 'ta', name: '타밀어', nativeName: 'தமிழ்', region: '아시아', rtl: false },
  { code: 'te', name: '텔루구어', nativeName: 'తెలుగు', region: '아시아', rtl: false },
  { code: 'ne', name: '네팔어', nativeName: 'नेपाली', region: '아시아', rtl: false },
  { code: 'si', name: '싱할라어', nativeName: 'සිංහල', region: '아시아', rtl: false },
  { code: 'pa', name: '펀자브어', nativeName: 'ਪੰਜਾਬੀ', region: '아시아', rtl: false },
  { code: 'gu', name: '구자라트어', nativeName: 'ગુજરાતી', region: '아시아', rtl: false },
  { code: 'mr', name: '마라티어', nativeName: 'मराठी', region: '아시아', rtl: false },
  { code: 'kk', name: '카자흐어', nativeName: 'Қазақ', region: '아시아', rtl: false },
  { code: 'uz', name: '우즈베크어', nativeName: 'Oʻzbek', region: '아시아', rtl: false },
  { code: 'ky', name: '키르기스어', nativeName: 'Кыргыз', region: '아시아', rtl: false },
  { code: 'az', name: '아제르바이잔어', nativeName: 'Azərbaycan', region: '아시아', rtl: false },
  { code: 'hy', name: '아르메니아어', nativeName: 'Հայերեն', region: '아시아', rtl: false },
  { code: 'ka', name: '조지아어', nativeName: 'ქართული', region: '아시아', rtl: false },
  { code: 'fr', name: '프랑스어', nativeName: 'Français', region: '유럽', rtl: false },
  { code: 'de', name: '독일어', nativeName: 'Deutsch', region: '유럽', rtl: false },
  { code: 'it', name: '이탈리아어', nativeName: 'Italiano', region: '유럽', rtl: false },
  { code: 'es', name: '스페인어 (스페인)', nativeName: 'Español (ES)', region: '유럽', rtl: false },
  { code: 'pt', name: '포르투갈어 (포르투갈)', nativeName: 'Português (PT)', region: '유럽', rtl: false },
  { code: 'nl', name: '네덜란드어', nativeName: 'Nederlands', region: '유럽', rtl: false },
  { code: 'sv', name: '스웨덴어', nativeName: 'Svenska', region: '유럽', rtl: false },
  { code: 'no', name: '노르웨이어', nativeName: 'Norsk', region: '유럽', rtl: false },
  { code: 'da', name: '덴마크어', nativeName: 'Dansk', region: '유럽', rtl: false },
  { code: 'fi', name: '핀란드어', nativeName: 'Suomi', region: '유럽', rtl: false },
  { code: 'pl', name: '폴란드어', nativeName: 'Polski', region: '유럽', rtl: false },
  { code: 'cs', name: '체코어', nativeName: 'Čeština', region: '유럽', rtl: false },
  { code: 'sk', name: '슬로바키아어', nativeName: 'Slovenčina', region: '유럽', rtl: false },
  { code: 'hu', name: '헝가리어', nativeName: 'Magyar', region: '유럽', rtl: false },
  { code: 'ro', name: '루마니아어', nativeName: 'Română', region: '유럽', rtl: false },
  { code: 'bg', name: '불가리아어', nativeName: 'Български', region: '유럽', rtl: false },
  { code: 'el', name: '그리스어', nativeName: 'Ελληνικά', region: '유럽', rtl: false },
  { code: 'hr', name: '크로아티아어', nativeName: 'Hrvatski', region: '유럽', rtl: false },
  { code: 'sr', name: '세르비아어', nativeName: 'Српски', region: '유럽', rtl: false },
  { code: 'sl', name: '슬로베니아어', nativeName: 'Slovenščina', region: '유럽', rtl: false },
  { code: 'uk', name: '우크라이나어', nativeName: 'Українська', region: '유럽', rtl: false },
  { code: 'ru', name: '러시아어', nativeName: 'Русский', region: '유럽', rtl: false },
  { code: 'lt', name: '리투아니아어', nativeName: 'Lietuvių', region: '유럽', rtl: false },
  { code: 'lv', name: '라트비아어', nativeName: 'Latviešu', region: '유럽', rtl: false },
  { code: 'et', name: '에스토니아어', nativeName: 'Eesti', region: '유럽', rtl: false },
  { code: 'es-MX', name: '스페인어 (중남미)', nativeName: 'Español (LATAM)', region: '아메리카', rtl: false },
  { code: 'pt-BR', name: '포르투갈어 (브라질)', nativeName: 'Português (BR)', region: '아메리카', rtl: false },
  { code: 'fr-CA', name: '프랑스어 (캐나다)', nativeName: 'Français (CA)', region: '아메리카', rtl: false },
  { code: 'ar', name: '아랍어', nativeName: 'العربية', region: '중동 · 아프리카', rtl: true },
  { code: 'he', name: '히브리어', nativeName: 'עברית', region: '중동 · 아프리카', rtl: true },
  { code: 'tr', name: '튀르키예어', nativeName: 'Türkçe', region: '중동 · 아프리카', rtl: false },
  { code: 'fa', name: '페르시아어', nativeName: 'فارسی', region: '중동 · 아프리카', rtl: true },
  { code: 'sw', name: '스와힐리어', nativeName: 'Kiswahili', region: '중동 · 아프리카', rtl: false },
  { code: 'am', name: '암하라어', nativeName: 'አማርኛ', region: '중동 · 아프리카', rtl: false },
  { code: 'zu', name: '줄루어', nativeName: 'isiZulu', region: '중동 · 아프리카', rtl: false },
  { code: 'af', name: '아프리칸스어', nativeName: 'Afrikaans', region: '중동 · 아프리카', rtl: false },
  { code: 'ha', name: '하우사어', nativeName: 'Hausa', region: '중동 · 아프리카', rtl: false },
  { code: 'mi', name: '마오리어', nativeName: 'Te Reo Māori', region: '오세아니아', rtl: false },
];

export const getLangMeta = (code) =>
  SURVEY_LANGUAGES.find((item) => item.code === code) || {
    code,
    name: code,
    nativeName: code,
    region: '',
    rtl: false,
  };

// 4-2. 칸 상태 7가지
export const CELL_STATUS_LABELS = {
  empty: '빈 칸',
  auto: '자동 번역',
  diff: '역번역 차이',
  map: '설문지 매핑',
  human: '사람 고침',
  ok: '검증 끝',
  stale: '원문 변경됨',
};

export const STATUS_LEGEND_ORDER = ['auto', 'diff', 'map', 'human', 'ok', 'stale', 'empty'];

export const STATUS_FILTERS = [
  '전체',
  '빈 칸',
  '자동 번역',
  '역번역 차이',
  '설문지 매핑',
  '사람 고침',
  '검증 끝',
  '원문 변경됨',
];

export const ROW_KIND_FILTERS = [
  '전체',
  '문항',
  '설명',
  '보기',
  '척도 · 항목',
  '확인창 · 경고창',
  '안내문',
  '공통 문구',
  '문구 변수',
  '방법론별',
];

export const QUESTION_TYPE_LABELS = {
  single: '단일 선택',
  multi: '복수 선택',
  rank: '순위',
  dropdown: '드롭다운',
  scale: '척도',
  matrix: '매트릭스',
  nps: 'NPS',
  star: '별점',
  essay: '서술형',
  short: '단답형',
  short_multi: '다중 단답',
  number: '숫자',
  number_unit: '단위형 숫자',
  sum: '합계',
  date: '날짜',
  info: '안내 · 설명',
  media: '미디어',
  upload: '파일 업로드',
  personal: '개인정보',
  ai_probe: 'AI 추가질문',
  ai_qa: 'AI Q&A',
  custom: '커스텀',
};

// TODO(열린 질문 8): 플랫폼 기본 공통 문구(버튼 · 경고창)는 공통 관리자가 관리하고 설문은 texts.sys로 덮어씀
export const DEFAULT_SYS_TEXTS = [
  { key: 'next', defaultKo: '다음', kind: '공통 문구', label: '버튼 · 다음' },
  { key: 'prev', defaultKo: '이전', kind: '공통 문구', label: '버튼 · 이전' },
  { key: 'submit', defaultKo: '제출', kind: '공통 문구', label: '버튼 · 제출' },
  { key: 'req', defaultKo: '답을 골라 주세요.', kind: '확인창 · 경고창', label: '경고창 · 필수 응답' },
  { key: 'max', defaultKo: '최대 {n}개까지 고를 수 있습니다.', kind: '확인창 · 경고창', label: '경고창 · 개수 넘침' },
  { key: 'range', defaultKo: '{min}~{max} 사이 숫자를 넣어 주세요.', kind: '확인창 · 경고창', label: '경고창 · 숫자 범위' },
];

export const NOTICE_KEYS = [
  { key: 'start', label: '시작 · 동의' },
  { key: 'privacy', label: '개인정보 처리 방침' },
  { key: 'aiStart', label: 'AI 진행자 시작 멘트', aiOnly: true },
  { key: 'complete', label: '완료' },
  { key: 'screenout', label: '스크린아웃' },
  { key: 'quota', label: '쿼터풀' },
  { key: 'closed', label: '마감' },
];

export const RULE_LABELS = {
  PH_MISMATCH: { level: 'e', label: '{{ }} 다름' },
  TAG_MISMATCH: { level: 'e', label: '서식 태그 다름' },
  GLOSSARY: { level: 'w', label: '용어집 다름' },
  LEN_RATIO: { level: 'w', label: '길이 차이 큼' },
};

// 8-5. 표준 오류 코드
export const I18N_ERROR_CODES = {
  E_REV_CONFLICT: 'E_REV_CONFLICT',
  E_FIELD_LOCKED: 'E_FIELD_LOCKED',
  E_I18N_LANG: 'E_I18N_LANG',
  E_I18N_BUSY: 'E_I18N_BUSY',
  E_LLM_UNAVAILABLE: 'E_LLM_UNAVAILABLE',
  E_LLM_OUTPUT: 'E_LLM_OUTPUT',
  E_IMPORT_KEY: 'E_IMPORT_KEY',
  E_SCHEMA: 'E_SCHEMA',
  E_I18N_MISSING: 'E_I18N_MISSING',
};

// 8-3. 번역 품질 프롬프트 tr-v1 6대 규칙 안내
export const TRANSLATION_QUALITY_RULES = [
  '문구 자리 {{ }} · 서식 태그 · 보기 코드는 그대로 둡니다',
  '용어집 낱말은 용어집대로 씁니다 (브랜드 · 제품 이름은 뜻으로 옮기지 않음)',
  '존댓말 · 설문 말투로, 그 나라 조사 문장처럼 자연스럽게 씁니다',
  '척도 끝 말의 세기를 원문과 같게 둡니다',
  '숫자 · 단위 · 경계 말(미만 · 이상)을 빼지 않습니다 — 역번역 비교가 검증합니다',
  '그 나라에서 쓰지 않는 이름(서비스 · 단위)은 임의로 바꾸지 않고 표시만 합니다',
];

export const METHOD_STORAGE_KEY = 'build.i18n.method';
export const MISSING_TABLE_OPEN_KEY = 'build.i18n.missing_open';

