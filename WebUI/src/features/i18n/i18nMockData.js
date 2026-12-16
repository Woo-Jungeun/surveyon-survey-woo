/**
 * SM-ED-08 다국어 — 시연 기준 설문(s_8c41d2: 2026 숙취해소제 광고효과조사) 및 제작(자동) Mock 응답기
 * 근거: demo/js/pages-lang.js · demo/js/data.js · 09_SM-ED-08_다국어.md · 다국어_자동번역_보완.md
 *
 * // MOCK(제작(자동) 파트 API) — TODO(열린 질문 1): /api/build/surveys/{id}/i18n 및 /api/build-auto/i18n/* 서버 연동 전 시연 데이터 제공
 */
import { DEFAULT_SYS_TEXTS, QUESTION_TYPE_LABELS } from './i18nConstants';
import { collectI18nRows, computeSrcHash } from './i18nEngine';

// 시연 사전(영어 en, 일본어 ja, 중국어 간체 zh + 역번역 차이 사례)
const DEMO_TRANSLATION_DICT = {
  '굿모닝365': {
    en: 'Goodmorning365',
    ja: 'Goodmorning365',
    zh: 'Goodmorning365',
  },
  '브랜드': {
    en: 'brand',
    ja: 'ブランド',
    zh: '品牌',
  },
  '귀하의 성별은 무엇입니까?': {
    en: 'What is your gender?',
    ja: 'あなたの性別をお答えください。',
    zh: '您的性别是？',
  },
  '남성': { en: 'Male', ja: '男性', zh: '男' },
  '여성': { en: 'Female', ja: '女性', zh: '女' },
  '귀하의 만 나이를 입력해 주세요.': {
    en: 'Please enter your age.',
    ja: '満年齢を入力してください。',
    zh: '请输入您的周岁年龄。',
    diff: {
      en: {
        back_text: '나이를 입력해 주세요.',
        score: 88,
        reason:
          "'만 나이'가 'age'로만 옮겨졌습니다. 영어권은 원래 만 나이로 세어 뜻은 같습니다. 확인 후 [검증 끝]으로 두면 됩니다.",
      },
    },
  },
  '최근 6개월 안에 숙취해소제를 구매한 적이 있으십니까?': {
    en: 'Have you purchased a hangover remedy in the past 6 months?',
    ja: '過去6か月以内に二日酔い対策ドリンク・サプリを購入したことがありますか？',
    zh: '最近6个月内，您是否购买过解酒产品？',
  },
  '있다': { en: 'Yes', ja: 'はい', zh: '是' },
  '없다': { en: 'No', ja: 'いいえ', zh: '否' },
  '숙취해소제 하면 가장 먼저 떠오르는 브랜드는 무엇입니까?': {
    en: 'When you think of a hangover remedy, which brand comes to mind first?',
    ja: '二日酔い対策製品と聞いて、最初に思い浮かぶブランドは何ですか？',
    zh: '提到解酒产品，您首先想到的品牌是什么？',
  },
  '다음 중 알고 있는 브랜드를 모두 골라 주세요.': {
    en: 'Please select all the brands you know.',
    ja: '次のうち、知っているブランドをすべて選んでください。',
    zh: '请选择以下您知道的所有品牌。',
  },
  "앞에서 '{{q:q_q1}}'(이)라고 답하셨습니다.": {
    en: "You answered '{{q:q_q1}}' earlier.",
    ja: '先ほど「{{q:q_q1}}」とお答えいただきました。',
    zh: '您之前回答了“{{q:q_q1}}”。',
  },
  '컨디션': { en: 'Condition', ja: 'Condition', zh: 'Condition' },
  '여명808': { en: 'Yeomyung 808', ja: 'Yeomyung 808', zh: 'Yeomyung 808' },
  '헛개수': {
    en: 'Hovenia water',
    ja: 'Hutgaesu',
    zh: 'Hutgaesu',
    diff: {
      en: {
        back_text: '헛개나무 물',
        score: 62,
        reason: "브랜드 이름을 뜻으로 옮겼습니다(헛개나무 물). 용어집에 '헛개수 → Hutgaesu'로 있어 고쳐야 합니다.",
      },
    },
  },
  '모닝케어': { en: 'Morning Care', ja: 'Morning Care', zh: 'Morning Care' },
  '상쾌환': { en: 'Sangkwaehwan', ja: 'Sangkwaehwan', zh: 'Sangkwaehwan' },
  '{{var:BRAND}} 광고를 보신 곳을 모두 골라 주세요.': {
    en: 'Please select all places where you saw the {{var:BRAND}} ad.',
    ja: '{{var:BRAND}}の広告を見た場所をすべて選んでください。',
    zh: '请选择您看到{{var:BRAND}}广告的所有地方。',
  },
  '복수 응답 가능': {
    en: 'Multiple answers allowed',
    ja: '複数回答可',
    zh: '可多选',
  },
  'TV': { en: 'TV', ja: 'テレビ', zh: '电视' },
  '유튜브': { en: 'YouTube', ja: 'YouTube', zh: 'YouTube' },
  'SNS (인스타그램·틱톡)': {
    en: 'Social media (Instagram, TikTok)',
    ja: 'SNS（Instagram・TikTok）',
    zh: '社交媒体（Instagram、TikTok）',
    diff: {
      zh: {
        back_text: '소셜 미디어 (인스타그램, 틱톡)',
        score: 86,
        reason:
          '중국 본토에서는 인스타그램 · 틱톡 대신 웨이보 · 더우인(抖音)을 씁니다. 현지 표현으로 바꿀지 연구원이 확인합니다.',
      },
    },
  },
  'OTT 광고': {
    en: 'Streaming service ads (OTT)',
    ja: '動画配信サービスの広告',
    zh: '流媒体平台广告',
    diff: {
      ja: {
        back_text: '동영상 배신 서비스 광고',
        score: 89,
        reason: "'OTT'를 풀어 썼습니다. 뜻은 같으므로 확인 후 [검증 끝]으로 두면 됩니다.",
      },
    },
  },
  '기타': { en: 'Other', ja: 'その他', zh: '其他' },
  '어디에서 보셨습니까?': {
    en: 'Where did you see it?',
    ja: 'どこでご覧になりましたか？',
    zh: '您是在哪里看到的？',
  },
  '{{q:q_sq2}}세 응답자님께서 보시기에 {{var:BRAND}} 브랜드는 얼마나 호감이 가십니까?': {
    en: 'How favorable is your impression of the {{var:BRAND}} brand?',
    ja: '{{q:q_sq2}}歳のあなたから見て、{{var:BRAND}}ブランドにどのくらい好感を持ちますか？',
    zh: '在{{q:q_sq2}}岁的您看来，您对{{var:BRAND}}品牌的好感程度如何？',
    diff: {
      en: {
        back_text: '{{var:BRAND}} 브랜드에 대한 인상은 얼마나 호감입니까?',
        score: 81,
        reason:
          "원문의 '{{q:q_sq2}}세 응답자님'이 빠졌습니다. 영어는 나이로 부르는 말이 어색해 빼도 되지만, 문구 자리 {{ }}가 빠진 것은 사람이 확인해야 합니다.",
      },
    },
  },
  '전혀 호감이 가지 않는다': {
    en: "I don't like it at all",
    ja: '全く好感が持てない',
    zh: '完全没有好感',
    diff: {
      en: {
        back_text: '전혀 좋아하지 않는다',
        score: 84,
        reason:
          "'호감'(호의적인 느낌)이 'like'(좋아함)로 바뀌어 척도 끝의 세기가 달라졌습니다. 'Not at all favorable'을 권합니다.",
      },
    },
  },
  '매우 호감이 간다': {
    en: 'Very favorable',
    ja: 'とても好感が持てる',
    zh: '非常有好感',
  },
  '{{var:BRAND}} 광고에서 좋았던 점을 말씀해 주세요.': {
    en: 'Please tell us what you liked about the {{var:BRAND}} ad.',
    ja: '{{var:BRAND}}の広告で良かった点を教えてください。',
    zh: '请告诉我们您喜欢{{var:BRAND}}广告的哪些地方。',
  },
  '{{q:q_sq2}}세 응답자님은 앞으로 {{var:BRAND}}를 구매할 의향이 얼마나 있으십니까?': {
    en: 'At {{q:q_sq2}}, how likely are you to purchase {{var:BRAND}} in the future?',
    ja: '{{q:q_sq2}}歳のあなたは、今後{{var:BRAND}}を購入する意向がどのくらいありますか？',
    zh: '{{q:q_sq2}}岁的您今后购买{{var:BRAND}}的意向有多大？',
  },
  '전혀 없다': { en: 'Not at all likely', ja: '全くない', zh: '完全没有' },
  '없는 편이다': { en: 'Unlikely', ja: 'あまりない', zh: '不太有' },
  '보통이다': { en: 'Neutral', ja: 'どちらともいえない', zh: '一般' },
  '있는 편이다': { en: 'Likely', ja: 'ややある', zh: '比较有' },
  '매우 있다': { en: 'Very likely', ja: 'とてもある', zh: '非常有' },
  "'{{q:q_q7.label}}'을(를) 고르신 이유는 무엇입니까?": {
    en: "Why did you choose '{{q:q_q7.label}}'?",
    ja: '「{{q:q_q7.label}}」を選んだ理由は何ですか？',
    zh: '您选择“{{q:q_q7.label}}”的原因是什么？',
  },
  '귀하의 직업은 무엇입니까?': {
    en: 'What is your occupation?',
    ja: 'ご職業は何ですか？',
    zh: '您的职业是什么？',
  },
  '사무직': { en: 'Office worker', ja: '事務職', zh: '办公室职员' },
  '전문직': { en: 'Professional', ja: '専門職', zh: '专业人士' },
  '자영업': { en: 'Self-employed', ja: '自営業', zh: '个体经营' },
  '학생': { en: 'Student', ja: '学生', zh: '学生' },
  '주부': { en: 'Homemaker', ja: '主婦・主夫', zh: '家庭主妇/主夫' },
  '귀댁의 월평균 가구 소득은 어느 정도입니까?': {
    en: 'What is your average monthly household income?',
    ja: 'ご世帯の月平均収入はどのくらいですか？',
    zh: '您家庭的月平均收入是多少？',
  },
  '300만 원 미만': {
    en: 'Less than KRW 3 million',
    ja: '300万ウォン未満',
    zh: '不足300万韩元',
  },
  '300만~600만 원 미만': {
    en: 'KRW 3–6 million',
    ja: '300万～600万ウォン未満',
    zh: '300万至不足600万韩元',
    diff: {
      en: {
        back_text: '300만~600만 원',
        score: 72,
        reason:
          "'미만'이 빠져 600만 원이 두 보기에 함께 걸립니다(경계 값 겹침). 'KRW 3 million to less than 6 million'을 권합니다.",
      },
    },
  },
  '600만 원 이상': {
    en: 'KRW 6 million or more',
    ja: '600万ウォン以上',
    zh: '600万韩元及以上',
  },
  '안녕하세요. 한국리서치입니다.\n{{var:BRAND}} 광고에 대한 의견을 듣고자 합니다. 응답은 약 10분 걸리며, 응답 내용은 통계 목적으로만 사용됩니다.': {
    en: 'Hello, this is Hankook Research.\nWe would like to hear your opinions about the {{var:BRAND}} ad. The survey takes about 10 minutes, and your answers will be used for statistical purposes only.',
    ja: 'こんにちは。韓国リサーチです。\n{{var:BRAND}}の広告についてご意見をお聞かせください。回答には約10分かかります。回答内容は統計目的にのみ使用されます。',
    zh: '您好，这里是韩国Research。\n我们想了解您对{{var:BRAND}}广告的看法。调查约需10分钟，您的回答仅用于统计目的。',
  },
  '응답 내용은 통계 목적으로만 쓰이며, 개인을 알아볼 수 없게 처리합니다.': {
    en: 'Your answers are used only for statistical purposes and are processed so that no individual can be identified.',
    ja: '回答内容は統計目的にのみ使用され、個人が特定できないよう処理されます。',
    zh: '您的回答仅用于统计目的，并将以无法识别个人身份的方式处理。',
  },
  '안녕하세요, 오늘 인터뷰를 진행할 서연입니다. 편하게 답해 주시면 됩니다.': {
    en: "Hello, I'm Seoyeon, and I'll be your interviewer today. Please feel free to answer comfortably.",
    ja: 'こんにちは、本日インタビューを担当するソヨンです。気軽にお答えください。',
    zh: '您好，我是今天负责访谈的瑞妍。请轻松作答即可。',
  },
  '응답해 주셔서 감사합니다. 모든 응답이 저장되었습니다.': {
    en: 'Thank you for your answers. All responses have been saved.',
    ja: 'ご回答ありがとうございました。すべての回答が保存されました。',
    zh: '感谢您的回答。所有回答均已保存。',
  },
  '이번 조사의 대상이 아닙니다. 참여해 주셔서 감사합니다.': {
    en: 'Unfortunately, you are not eligible for this survey. Thank you for your participation.',
    ja: '申し訳ありませんが、今回の調査の対象外です。ご協力ありがとうございました。',
    zh: '很抱歉，您不符合本次调查的条件。感谢您的参与。',
  },
  '해당 그룹의 응답이 모두 모였습니다. 참여해 주셔서 감사합니다.': {
    en: 'We have already collected enough responses from your group. Thank you for your participation.',
    ja: '該当グループの回答はすでに集まりました。ご協力ありがとうございました。',
    zh: '您所在群组的回答已收集完毕。感谢您的参与。',
  },
  '링크가 만료되었거나 조사 기간이 끝났습니다. 문의: 1588-0000': {
    en: 'This link has expired or the survey period has ended. Contact: 1588-0000',
    ja: 'リンクの有効期限が切れたか、調査期間が終了しました。お問い合わせ：1588-0000',
    zh: '链接已失效或调查期已结束。咨询：1588-0000',
  },
  '다음': { en: 'Next', ja: '次へ', zh: '下一步' },
  '이전': { en: 'Back', ja: '戻る', zh: '上一步' },
  '제출': { en: 'Submit', ja: '送信', zh: '提交' },
  '답을 골라 주세요.': {
    en: 'Please select an answer.',
    ja: '回答を選んでください。',
    zh: '请选择答案。',
  },
  '최대 {n}개까지 고를 수 있습니다.': {
    en: 'You can select up to {n} answers.',
    ja: '最大{n}個まで選べます。',
    zh: '最多可选择{n}项。',
  },
  '{min}~{max} 사이 숫자를 넣어 주세요.': {
    en: 'Please enter a number between {min} and {max}.',
    ja: '{min}～{max}の数字を入力してください。',
    zh: '请输入{min}至{max}之间的数字。',
  },
};

/**
 * // MOCK(제작(자동) API) — 자동 번역 + 역번역 점수 시뮬레이터
 */
export function mockAutoTranslateItem(srcKo, targetLang) {
  const entry = DEMO_TRANSLATION_DICT[srcKo];
  if (entry && entry[targetLang]) {
    const diffInfo = entry.diff?.[targetLang];
    return {
      text: entry[targetLang],
      back_text: diffInfo ? diffInfo.back_text : srcKo,
      score: diffInfo ? diffInfo.score : 96 + (srcKo.length % 4),
      reason: diffInfo ? diffInfo.reason : '',
      prompt_ver: 'tr-v1',
      by: '내부 LLM (tr-v1)',
    };
  }
  return {
    text: `[${targetLang}] ${srcKo}`,
    back_text: srcKo,
    score: 95,
    reason: '',
    prompt_ver: 'tr-v1',
    by: '내부 LLM (tr-v1)',
  };
}

/**
 * // MOCK(제작(자동) API) — 역번역 단독 검사 시뮬레이터 ([역번역 검사] 버튼용)
 */
export function mockBackTranslateCheck(srcKo, currentTranslatedText, targetLang, glossary = []) {
  const entry = DEMO_TRANSLATION_DICT[srcKo];
  const presetText = entry?.[targetLang];
  const presetDiff = entry?.diff?.[targetLang];

  // 기본 시연 오역 텍스트 그대로면 기존 차이 점수/사유 반환
  if (presetText && currentTranslatedText.trim() === presetText.trim() && presetDiff) {
    return {
      back_text: presetDiff.back_text,
      score: presetDiff.score,
      reason: presetDiff.reason,
    };
  }

  // 용어집 위반 여부 반영 (09 8-4 ③: GLOSSARY 위반 시 최대 89점)
  const glossaryHit = (glossary || []).find((g) => {
    if (!g?.src || !srcKo.includes(g.src)) return false;
    const expected = typeof g.tgt === 'string' ? g.tgt : g.tgt?.[targetLang] || g.tgt?.['*'] || '';
    if (!expected || expected.startsWith('(')) return false;
    return !currentTranslatedText.toLowerCase().includes(expected.toLowerCase());
  });

  if (glossaryHit) {
    const expected =
      typeof glossaryHit.tgt === 'string'
        ? glossaryHit.tgt
        : glossaryHit.tgt?.[targetLang] || glossaryHit.tgt?.['*'];
    return {
      back_text: srcKo,
      score: 85,
      reason: `용어집 권장 표기('${glossaryHit.src} → ${expected}')와 다른 표현이 사용되었습니다.`,
    };
  }

  return {
    back_text: srcKo,
    score: 96,
    reason: '',
  };
}

/**
 * 시연 설문 s_8c41d2 (2026 숙취해소제 광고효과조사) 초기 상태 생성
 */
export function createInitialDemoSurveyState() {
  const sys = {};
  DEFAULT_SYS_TEXTS.forEach(({ key, defaultKo }) => {
    sys[key] = { ko: defaultKo };
  });

  const survey = {
    id: 's_8c41d2',
    code: 'q260514_02',
    name: '2026 숙취해소제 광고효과 사후 조사',
    status: 'live', // 'draft' | 'live' (실사중 배너 및 문구 수정 안내 검증용 토글 지원)
    rev: 418,
    methods: ['CAWI', 'CAMI', 'AI'],
    langs: ['ko', 'en'],
    texts: { sys },
    settings: {
      notices: {
        start: {
          ko: '안녕하세요. 한국리서치입니다.\n{{var:BRAND}} 광고에 대한 의견을 듣고자 합니다. 응답은 약 10분 걸리며, 응답 내용은 통계 목적으로만 사용됩니다.',
        },
        privacy: {
          ko: '응답 내용은 통계 목적으로만 쓰이며, 개인을 알아볼 수 없게 처리합니다.',
        },
        aiStart: {
          ko: '안녕하세요, 오늘 인터뷰를 진행할 서연입니다. 편하게 답해 주시면 됩니다.',
        },
        complete: {
          ko: '응답해 주셔서 감사합니다. 모든 응답이 저장되었습니다.',
        },
        screenout: {
          ko: '이번 조사의 대상이 아닙니다. 참여해 주셔서 감사합니다.',
        },
        quota: {
          ko: '해당 그룹의 응답이 모두 모였습니다. 참여해 주셔서 감사합니다.',
        },
        closed: {
          ko: '링크가 만료되었거나 조사 기간이 끝났습니다. 문의: 1588-0000',
        },
      },
    },
    def: {
      default_lang: 'ko',
      variables: [
        {
          key: 'BRAND',
          value: { ko: '굿모닝365' },
          read_as: { ko: '브랜드' },
        },
      ],
      blocks: [
        {
          id: 'b_screen',
          name: '스크리닝',
          loop: false,
          questions: [
            {
              id: 'q_sq1',
              var: 'SQ1',
              type: 'single',
              typeLabel: QUESTION_TYPE_LABELS.single,
              short_title: '성별',
              title: { ko: '귀하의 성별은 무엇입니까?' },
              options: [
                { id: 'o_sq1_1', code: 1, text: { ko: '남성' } },
                { id: 'o_sq1_2', code: 2, text: { ko: '여성' } },
              ],
            },
            {
              id: 'q_sq2',
              var: 'SQ2',
              type: 'number',
              typeLabel: QUESTION_TYPE_LABELS.number,
              short_title: '만 나이',
              title: { ko: '귀하의 만 나이를 입력해 주세요.' },
              cfg: { min: 1, max: 120 },
            },
            {
              id: 'q_sq3',
              var: 'SQ3',
              type: 'single',
              typeLabel: QUESTION_TYPE_LABELS.single,
              short_title: '최근 6개월 구매 경험',
              title: { ko: '최근 6개월 안에 숙취해소제를 구매한 적이 있으십니까?' },
              options: [
                { id: 'o_sq3_1', code: 1, text: { ko: '있다' } },
                { id: 'o_sq3_2', code: 2, text: { ko: '없다' } },
              ],
            },
          ],
        },
        {
          id: 'b_aware',
          name: '광고 인지',
          loop: false,
          questions: [
            {
              id: 'q_q1',
              var: 'Q1',
              type: 'short',
              typeLabel: QUESTION_TYPE_LABELS.short,
              short_title: '최초 상기 브랜드',
              title: { ko: '숙취해소제 하면 가장 먼저 떠오르는 브랜드는 무엇입니까?' },
            },
            {
              id: 'q_q2',
              var: 'Q2',
              type: 'multi',
              typeLabel: QUESTION_TYPE_LABELS.multi,
              short_title: '보조 인지 브랜드',
              title: { ko: '다음 중 알고 있는 브랜드를 모두 골라 주세요.' },
              desc: { ko: "앞에서 '{{q:q_q1}}'(이)라고 답하셨습니다." },
              options: [
                { id: 'o_q2_1', code: 1, text: { ko: '굿모닝365' } },
                { id: 'o_q2_2', code: 2, text: { ko: '컨디션' } },
                { id: 'o_q2_3', code: 3, text: { ko: '여명808' } },
                { id: 'o_q2_4', code: 4, text: { ko: '헛개수' } },
                { id: 'o_q2_5', code: 5, text: { ko: '모닝케어' } },
                { id: 'o_q2_6', code: 6, text: { ko: '상쾌환' } },
              ],
            },
            {
              id: 'q_q3',
              var: 'Q3',
              type: 'multi',
              typeLabel: QUESTION_TYPE_LABELS.multi,
              short_title: '광고 접촉 매체',
              title: { ko: '{{var:BRAND}} 광고를 보신 곳을 모두 골라 주세요.' },
              desc: { ko: '복수 응답 가능' },
              options: [
                { id: 'o_q3_1', code: 1, text: { ko: 'TV' } },
                { id: 'o_q3_2', code: 2, text: { ko: '유튜브' } },
                { id: 'o_q3_3', code: 3, text: { ko: 'SNS (인스타그램·틱톡)' } },
                { id: 'o_q3_4', code: 4, text: { ko: 'OTT 광고' } },
                { id: 'o_q3_9', code: 9, text: { ko: '기타' } },
              ],
            },
            {
              id: 'q_q4',
              var: 'Q4',
              type: 'essay',
              typeLabel: QUESTION_TYPE_LABELS.essay,
              short_title: '기타 접촉 경로',
              title: { ko: '어디에서 보셨습니까?' },
            },
          ],
        },
        {
          id: 'b_eval',
          name: '광고 평가',
          loop: false,
          questions: [
            {
              id: 'q_q5',
              var: 'Q5',
              type: 'scale',
              typeLabel: QUESTION_TYPE_LABELS.scale,
              short_title: '브랜드 호감도',
              title: {
                ko: '{{q:q_sq2}}세 응답자님께서 보시기에 {{var:BRAND}} 브랜드는 얼마나 호감이 가십니까?',
              },
              cfg: {
                points: 5,
                labels: {
                  1: { ko: '전혀 호감이 가지 않는다' },
                  5: { ko: '매우 호감이 간다' },
                },
              },
            },
            {
              id: 'q_q6',
              var: 'Q6',
              type: 'ai_probe',
              typeLabel: QUESTION_TYPE_LABELS.ai_probe,
              short_title: '광고 호감 요인',
              title: { ko: '{{var:BRAND}} 광고에서 좋았던 점을 말씀해 주세요.' },
              cfg: {
                // AI 지시문(branches.prompt)은 번역 대상에서 제외됨 (TC-01 검증용)
                branches: [{ key: 'positive', prompt: { ko: '좋았던 이유를 구체적으로 물어본다.' } }],
              },
            },
            {
              id: 'q_q7',
              var: 'Q7',
              type: 'scale',
              typeLabel: QUESTION_TYPE_LABELS.scale,
              short_title: '향후 구매 의향',
              title: {
                ko: '{{q:q_sq2}}세 응답자님은 앞으로 {{var:BRAND}}를 구매할 의향이 얼마나 있으십니까?',
              },
              cfg: {
                points: 5,
                labels: {
                  1: { ko: '전혀 없다' },
                  2: { ko: '없는 편이다' },
                  3: { ko: '보통이다' },
                  4: { ko: '있는 편이다' },
                  5: { ko: '매우 있다' },
                },
              },
            },
            {
              id: 'q_q7_1',
              var: 'Q7-1',
              type: 'essay',
              typeLabel: QUESTION_TYPE_LABELS.essay,
              short_title: '비구매 의향 이유',
              title: { ko: "'{{q:q_q7.label}}'을(를) 고르신 이유는 무엇입니까?" },
            },
          ],
        },
        {
          id: 'b_demo',
          name: '인구통계',
          loop: false,
          questions: [
            {
              id: 'q_dq1',
              var: 'DQ1',
              type: 'dropdown',
              typeLabel: QUESTION_TYPE_LABELS.dropdown,
              short_title: '직업',
              title: { ko: '귀하의 직업은 무엇입니까?' },
              options: [
                { id: 'o_dq1_1', code: 1, text: { ko: '사무직' } },
                { id: 'o_dq1_2', code: 2, text: { ko: '전문직' } },
                { id: 'o_dq1_3', code: 3, text: { ko: '자영업' } },
                { id: 'o_dq1_4', code: 4, text: { ko: '학생' } },
                { id: 'o_dq1_5', code: 5, text: { ko: '주부' } },
                { id: 'o_dq1_9', code: 9, text: { ko: '기타' } },
              ],
            },
            {
              id: 'q_dq2',
              var: 'DQ2',
              type: 'single',
              typeLabel: QUESTION_TYPE_LABELS.single,
              short_title: '월평균 가구 소득',
              title: { ko: '귀댁의 월평균 가구 소득은 어느 정도입니까?' },
              options: [
                { id: 'o_dq2_1', code: 1, text: { ko: '300만 원 미만' } },
                { id: 'o_dq2_2', code: 2, text: { ko: '300만~600만 원 미만' } },
                { id: 'o_dq2_3', code: 3, text: { ko: '600만 원 이상' } },
              ],
            },
          ],
        },
      ],
    },
  };

  const glossary = [
    { id: 'gl_1', src: '굿모닝365', tgt: { '*': 'Goodmorning365' }, note: '브랜드 · 모든 언어 그대로', scope: 'survey' },
    { id: 'gl_2', src: '헛개수', tgt: { '*': 'Hutgaesu' }, note: '브랜드 · 뜻으로 옮기지 않음', scope: 'survey' },
    { id: 'gl_3', src: '여명808', tgt: { '*': 'Yeomyung 808' }, note: '브랜드', scope: 'survey' },
    { id: 'gl_4', src: '숙취해소제', tgt: { en: 'hangover remedy' }, note: '제품 분류', scope: 'org' },
    { id: 'gl_5', src: '응답자님', tgt: { en: '(부르지 않음)' }, note: '영어는 2인칭 you 사용', scope: 'org' },
  ];

  // 영어(en) 초기 시연 데이터 시드 (검증 끝, 사람 고침, 역번역 차이, 원문 변경됨, 빈 칸 2개 포함)
  const rows = collectI18nRows(survey);
  const cellMetaMap = { en: {} };

  rows.forEach((row) => {
    const koText = row.textMap.ko;
    // 시연 빠짐 점검 예시용 빈 칸 2개 유지 (Q7-1 문항 & DQ2 보기 3 '600만 원 이상')
    if (row.key === 'q:q_q7_1/title' || koText === '600만 원 이상') {
      return;
    }

    // Q5 문항: 배포 후 원문이 수정되어 '원문 변경됨(stale)' 상태가 된 시연 사례 (AC-07, TC-26)
    if (row.key === 'q:q_q5/title') {
      const oldKo = '{{q:q_sq2}}세 응답자님께서는 {{var:BRAND}} 브랜드에 얼마나 호감이 가십니까?';
      row.textMap.en = 'At {{q:q_sq2}}, how favorable do you feel toward the {{var:BRAND}} brand?';
      cellMetaMap.en[row.key] = {
        status: 'auto',
        src_text: oldKo,
        src_hash: computeSrcHash(oldKo),
        back_text: oldKo,
        score: 96,
        reason: '',
        by: '내부 LLM (tr-v1)',
        at: '2026-12-10 16:20',
      };
      return;
    }

    const auto = mockAutoTranslateItem(koText, 'en');
    let status = auto.score < 90 ? 'diff' : 'auto';
    let finalText = auto.text;

    if (row.key === 'q:q_q7/title') {
      finalText = 'At {{q:q_sq2}}, how likely are you to purchase {{var:BRAND}} in the future?';
      status = 'human';
    } else if (
      status !== 'diff' &&
      (row.kind === '안내문' ||
        row.key.startsWith('sys:') ||
        /^(귀하의 성별|최근 6개월|숙취해소제 하면|다음 중 알고|남성|여성|있다|없다)/.test(koText))
    ) {
      status = 'ok';
    }

    row.textMap.en = finalText;
    cellMetaMap.en[row.key] = {
      status,
      src_text: koText,
      src_hash: computeSrcHash(koText),
      back_text: status === 'human' ? null : auto.back_text,
      score: status === 'human' ? null : auto.score,
      reason: status === 'human' ? '' : auto.reason,
      by: status === 'ok' ? '김연구원' : status === 'human' ? '박제작' : '내부 LLM (tr-v1)',
      at: '2026-12-12 10:20',
    };
  });

  return {
    survey,
    glossary,
    cellMetaMap,
  };
}

/**
 * // MOCK(제작(자동) A-23 · A-24) — 국가별 설문지 불러오기 매핑 검토 시연 후보 생성 (다국어_자동번역_보완.md 3장 그림 B)
 */
export function buildMockQuestionnaireMappingCandidates(rows, targetLang) {
  const candidates = [];

  rows.forEach((row, idx) => {
    // 1건은 '원문에만 있음'(번역본에 누락된 칸)으로 시연 (TC-42)
    if (row.key === 'q:q_q4/title') {
      candidates.push({
        id: `mp_${idx}`,
        rowKey: row.key,
        varName: row.varName,
        kindLabel: `${row.kind} (${row.label})`,
        srcKo: row.textMap.ko,
        recognizedText: '',
        basis: '원문에만',
        confidence: null,
        matchState: 'source_only',
        autoFillPlanned: false,
        discarded: false,
      });
      return;
    }

    const auto = mockAutoTranslateItem(row.textMap.ko, targetLang);
    // 헛개수는 설문지 번역본에서 올바른 브랜드명 'Hutgaesu'로 인식된 사례 시연
    const recognizedText =
      row.textMap.ko === '헛개수' && targetLang === 'en' ? 'Hutgaesu' : auto.text;

    let basis = '번호';
    let confidence = '높음';
    if (row.key === 'q:q_q7_1/title') {
      basis = 'AI';
      confidence = '낮음';
    } else if (row.kind === '보기' && idx % 5 === 0) {
      basis = '순서';
      confidence = '보통';
    }

    candidates.push({
      id: `mp_${idx}`,
      rowKey: row.key,
      varName: row.varName,
      kindLabel: row.label,
      srcKo: row.textMap.ko,
      recognizedText,
      altTexts: [
        recognizedText,
        `[대안 번역] ${recognizedText}`,
      ],
      basis,
      confidence,
      matchState: 'matched',
      autoFillPlanned: false,
      discarded: false,
    });
  });

  // '번역본에만 있음'(5쪽 추가 문항) 1건 추가 (보완 3장 그림 B)
  candidates.push({
    id: 'mp_extra_doc_only',
    rowKey: null,
    varName: '(5쪽)',
    kindLabel: '문항',
    srcKo: '',
    recognizedText:
      targetLang === 'ja'
        ? 'その他にご意見があればご自由にお書きください。'
        : targetLang === 'zh'
          ? '如果您还有其他意见，请自由填写。'
          : 'Any other comments about this advertisement?',
    altTexts: [],
    basis: '번역본에만',
    confidence: null,
    matchState: 'doc_only',
    autoFillPlanned: false,
    discarded: false,
  });

  return candidates;
}

