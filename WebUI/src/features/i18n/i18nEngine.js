/**
 * SM-ED-08 다국어 — 키 추출 · 원문 지문 정규화 · 규칙 검사 · 칸 상태 · 빠짐 점검 · 엑셀 변환 엔진
 * 근거: 09_SM-ED-08_다국어.md (4-1, 4-2, 7장, 8-1) & 다국어_자동번역_보완.md (4-1 ~ 4-4)
 */
import { DEFAULT_SYS_TEXTS, NOTICE_KEYS, RULE_LABELS } from './i18nConstants';

const PLACEHOLDER_REGEX = /\{\{[^}]+\}\}|\{(?:n|min|max)\}/g;
const HTML_TAG_REGEX = /<\/?[a-z][^>]*>/gi;

export const isLangText = (obj) =>
  Boolean(obj && typeof obj === 'object' && !Array.isArray(obj) && typeof obj.ko === 'string');

/**
 * 다국어_자동번역_보완.md 4-3. 원문 지문(src_hash) 정규화
 * 1) NFC 정규화 -> 2) \r\n -> \n -> 3) 공백·탭·줄바꿈 축약 -> 4) 16진수 16자 해시
 */
export function normalizeSourceForHash(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .replace(/\r\n/g, '\n')
    .trim()
    .replace(/[\s\t\n]+/g, ' ');
}

export function computeSrcHash(text) {
  const norm = normalizeSourceForHash(text);
  // 동기 렌더링용 결정적 64-bit FNV-1a 파생 16자 hex (서버 SHA-1 앞 16자와 동일 인터페이스)
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < norm.length; i += 1) {
    const ch = norm.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

/**
 * 설문 정의 객체에서 응답자에게 보이는 번역 대상 칸 전체 수집 (09 4-1 & 보완 4-1)
 * - 원문이 비어 있는 칸과 AI 지시문(cfg.branches[].prompt 등)은 제외
 */
export function collectI18nRows(survey) {
  if (!survey || !survey.def) return [];
  const sourceLang = survey.def.default_lang || 'ko';
  const methods = Array.isArray(survey.methods) ? survey.methods : ['CAWI'];
  const hasAiMethod = methods.includes('AI');
  const rows = [];

  const pushIfValid = ({ key, qid, varName, groupTitle, kind, label, coverageCol, textMap }) => {
    if (!textMap || typeof textMap[sourceLang] !== 'string') return;
    if (!textMap[sourceLang].trim()) return;
    rows.push({
      key,
      qid,
      varName,
      groupTitle,
      kind,
      label,
      coverageCol,
      textMap,
    });
  };

  // 1. 안내문 (nt:*)
  const notices = survey.settings?.notices || {};
  NOTICE_KEYS.forEach(({ key, label, aiOnly }) => {
    if (aiOnly && !hasAiMethod) return;
    pushIfValid({
      key: `nt:${key}`,
      qid: '#nt',
      varName: '안내문',
      groupTitle: '안내문 · 공통 문구 · 시작 · 완료 · 버튼 · 경고창',
      kind: '안내문',
      label,
      coverageCol: 'notice',
      textMap: notices[key],
    });
  });

  // 2. 공통 문구 / 공통 경고창 (sys:*)
  const sysTexts = survey.texts?.sys || {};
  DEFAULT_SYS_TEXTS.forEach(({ key, kind, label }) => {
    pushIfValid({
      key: `sys:${key}`,
      qid: '#nt',
      varName: '공통',
      groupTitle: '안내문 · 공통 문구 · 시작 · 완료 · 버튼 · 경고창',
      kind,
      label,
      coverageCol: 'common',
      textMap: sysTexts[key],
    });
  });

  // 3. 문구 변수 (var:*) — 보완 4-1
  const variables = Array.isArray(survey.def.variables) ? survey.def.variables : [];
  variables.forEach((v) => {
    if (!v?.key) return;
    pushIfValid({
      key: `var:${v.key}/value`,
      qid: '#nt',
      varName: `변수 ${v.key}`,
      groupTitle: '안내문 · 공통 문구 · 시작 · 완료 · 버튼 · 경고창',
      kind: '문구 변수',
      label: `문구 변수 ${v.key}`,
      coverageCol: 'variable',
      textMap: v.value,
    });
    if (hasAiMethod && v.read_as) {
      pushIfValid({
        key: `var:${v.key}/read_as`,
        qid: '#nt',
        varName: `변수 ${v.key}`,
        groupTitle: '안내문 · 공통 문구 · 시작 · 완료 · 버튼 · 경고창',
        kind: '문구 변수',
        label: `문구 변수 ${v.key} 읽는 법`,
        coverageCol: 'variable',
        textMap: v.read_as,
      });
    }
  });

  // 4. 블록 및 문항별 번역 칸 (q:{문항ID}/...)
  const blocks = Array.isArray(survey.def.blocks) ? survey.def.blocks : [];
  blocks.forEach((block) => {
    const questions = Array.isArray(block.questions) ? block.questions : [];
    questions.forEach((q) => {
      const qGroupTitle = `${q.var} · ${q.typeLabel || q.type}`;
      const addQ = (subPath, kind, label, textMap, coverageCol) =>
        pushIfValid({
          key: `q:${q.id}/${subPath}`,
          qid: q.id,
          varName: q.var,
          groupTitle: qGroupTitle,
          kind,
          label,
          coverageCol,
          textMap,
        });

      addQ('title', '문항', '문항', q.title, 'question');
      addQ('desc', '설명', '설명', q.desc, 'question');

      // 미디어 대체 텍스트 (보완 13장 열린 질문 6: 미디어 설명 alt만 포함)
      // TODO(열린 질문 6): 언어별 미디어 파일 교체는 문항 탭 미디어 칸에서 처리
      (q.media || []).forEach((m, idx) => {
        addQ(`media.${idx}.alt`, '설명', `이미지 설명 ${idx + 1}`, m?.alt, 'question');
      });

      // 보기 (ID 기반 키)
      (q.options || []).forEach((opt) => {
        addQ(`options.${opt.id}.text`, '보기', `보기 ${opt.code}`, opt.text, 'option');
      });

      const cfg = q.cfg || {};
      // 보기 그룹
      (cfg.groups || []).forEach((grp) => {
        addQ(`cfg.groups.${grp.id || grp.code}.text`, '보기', `보기 그룹 ${grp.code}`, grp.text, 'option');
      });

      // 척도 라벨 (숫자 오름차순)
      Object.keys(cfg.labels || {})
        .sort((a, b) => Number(a) - Number(b))
        .forEach((k) => {
          addQ(`cfg.labels.${k}`, '척도 · 항목', `척도 ${k}`, cfg.labels[k], 'option');
        });

      addQ('cfg.left', '척도 · 항목', '왼쪽 끝', cfg.left, 'option');
      addQ('cfg.right', '척도 · 항목', '오른쪽 끝', cfg.right, 'option');

      (cfg.rows || []).forEach((r, idx) => {
        addQ(`cfg.rows.${r.id || idx}.text`, '척도 · 항목', `행 ${r.code || idx + 1}`, r.text, 'option');
      });
      (cfg.items || []).forEach((it, idx) => {
        addQ(`cfg.items.${it.id || idx}.text`, '척도 · 항목', `항목 ${it.code || idx + 1}`, it.text, 'option');
      });
      // 보완 4-1: 개인정보 항목은 key 기반
      (cfg.fields || []).forEach((fld, idx) => {
        const fldKey = fld.key || idx;
        addQ(`cfg.fields.${fldKey}.label`, '척도 · 항목', `입력 칸 ${idx + 1}`, fld.label, 'option');
      });
      (cfg.levels || []).forEach((lv, idx) => {
        addQ(`cfg.levels.${idx}`, '척도 · 항목', `수준 ${idx + 1}`, lv, 'option');
      });

      addQ('cfg.prefix', '척도 · 항목', '앞 글자', cfg.prefix, 'option');
      // 보완 4-1: cfg.refuse는 AI Q&A '답하지 못할 때 문구' (구분 '설명')
      addQ('cfg.refuse', '설명', '답하지 못할 때 문구', cfg.refuse, 'option');
      addQ('cfg.done_label', '척도 · 항목', '완료 버튼', cfg.done_label, 'option');

      (q.on_next || []).forEach((rule, idx) => {
        const actLabel = rule.act === 'alert' ? '경고창' : '확인창';
        addQ(`on_next.${idx}.msg`, '확인창 · 경고창', `${actLabel} ${idx + 1}`, rule.msg, 'common');
      });
    });
  });

  return rows;
}

/**
 * 09 7장 규칙 6. 규칙 검사 (LLM 없이 입력마다 즉시 판별)
 * 1) PH_MISMATCH (오류): {{...}} 및 {n}, {min}, {max} 일치 여부
 * 2) TAG_MISMATCH (오류): 서식 태그 개수 일치 여부
 * 3) GLOSSARY (경고): 원문에 용어집 단어가 있을 때 번역에 해당 용어 포함 여부
 * 4) LEN_RATIO (경고): 원문 20자 이상일 때 0.25배 미만 또는 6배 초과 여부
 */
export function validateI18nRules(srcText, targetText, lang, glossary = []) {
  if (!targetText || !targetText.trim()) return [];
  const src = srcText || '';
  const tgt = targetText;
  const issues = [];

  const extractPlaceholders = (str) => (str.match(PLACEHOLDER_REGEX) || []).slice().sort().join('|');
  if (extractPlaceholders(src) !== extractPlaceholders(tgt)) {
    issues.push({ code: 'PH_MISMATCH', ...RULE_LABELS.PH_MISMATCH });
  }

  const srcTags = (src.match(HTML_TAG_REGEX) || []).map((t) => t.toLowerCase()).join('|');
  const tgtTags = (tgt.match(HTML_TAG_REGEX) || []).map((t) => t.toLowerCase()).join('|');
  if (srcTags !== tgtTags) {
    issues.push({ code: 'TAG_MISMATCH', ...RULE_LABELS.TAG_MISMATCH });
  }

  // 용어집 검사
  const hasGlossaryViolation = (glossary || []).some((term) => {
    if (!term?.src || !src.includes(term.src)) return false;
    const expected =
      typeof term.tgt === 'string'
        ? term.tgt
        : term.tgt?.[lang] || term.tgt?.['*'] || '';
    if (!expected || expected.startsWith('(')) return false;
    return !tgt.toLowerCase().includes(expected.toLowerCase());
  });
  if (hasGlossaryViolation) {
    issues.push({ code: 'GLOSSARY', ...RULE_LABELS.GLOSSARY });
  }

  // 길이 비율 검사 (원문 20자 이상일 때만)
  if (src.length >= 20 && (tgt.length < src.length * 0.25 || tgt.length > src.length * 6)) {
    issues.push({ code: 'LEN_RATIO', ...RULE_LABELS.LEN_RATIO });
  }

  return issues;
}

/**
 * 09 4-2 & 보완 4-2. 칸 상태 계산
 * - 빈 칸(empty): 글이 비어 있음
 * - 원문 변경됨(stale): 저장된 src_hash(또는 src_text)가 현재 원문과 다름 (최우선 표시)
 * - 그 외: ok / human / map / diff(score < 90 또는 status === 'diff') / auto
 */
export function resolveCellView(row, lang, cellMetaMap, glossary, sourceLang = 'ko') {
  const srcText = row.textMap?.[sourceLang] || '';
  const text = row.textMap?.[lang] || '';
  const meta = cellMetaMap?.[lang]?.[row.key] || null;

  if (!text.trim()) {
    return {
      text: '',
      status: 'empty',
      isStale: false,
      meta: meta || {},
      rules: [],
      hasRuleError: false,
    };
  }

  const rules = validateI18nRules(srcText, text, lang, glossary);
  const hasRuleError = rules.some((r) => r.level === 'e');
  const currentHash = computeSrcHash(srcText);
  const isStale = Boolean(
    meta &&
    ((meta.src_hash && meta.src_hash !== currentHash) ||
      (!meta.src_hash && meta.src_text != null && meta.src_text !== srcText))
  );

  // TODO(열린 질문 2): 의미 일치 점수 경계 90 · 80 기본값 적용
  let status = 'auto';
  if (isStale) {
    status = 'stale';
  } else if (meta?.status === 'ok') {
    status = 'ok';
  } else if (meta?.status === 'human') {
    status = 'human';
  } else if (meta?.status === 'map') {
    status = meta.score != null && meta.score < 90 ? 'diff' : 'map';
  } else if ((meta?.score != null && meta.score < 90) || meta?.status === 'diff') {
    status = 'diff';
  } else {
    status = 'auto';
  }

  return {
    text,
    status,
    isStale,
    meta: meta || {},
    rules,
    hasRuleError,
  };
}

/**
 * 보완 4-4. 빠짐 점검 셈 규칙 (언어 × 다섯 열 + 원문 변경됨 + 실사 시작 막힘 여부)
 */
export function computeCoverage(rows, targetLangs, cellMetaMap, glossary, sourceLang = 'ko') {
  return targetLangs.map((lang) => {
    const counts = {
      lang,
      question: 0,
      option: 0,
      notice: 0,
      common: 0,
      variable: 0,
      emptyTotal: 0,
      staleTotal: 0,
      filledTotal: 0,
      okTotal: 0,
      diffTotal: 0,
      total: rows.length,
    };

    rows.forEach((row) => {
      const cell = resolveCellView(row, lang, cellMetaMap, glossary, sourceLang);
      if (cell.status === 'empty') {
        counts.emptyTotal += 1;
        const col = row.coverageCol || 'question';
        if (counts[col] !== undefined) {
          counts[col] += 1;
        }
      } else {
        counts.filledTotal += 1;
        if (cell.status === 'stale') counts.staleTotal += 1;
        if (cell.status === 'ok') counts.okTotal += 1;
        if (cell.status === 'diff') counts.diffTotal += 1;
      }
    });

    counts.blocked = counts.emptyTotal > 0;
    counts.percent = counts.total > 0 ? Math.round((counts.filledTotal / counts.total) * 100) : 0;
    return counts;
  });
}

/**
 * 09 8-1 & TC-45. 엑셀 입출력용 {{q:q_sq2}} <-> {{q:SQ2}} 변환 유틸
 */
export function questionIdPlaceholdersToVar(text, questionsById) {
  if (!text) return '';
  return text.replace(/\{\{q:([a-zA-Z0-9_]+)(\.[^}]+)?\}\}/g, (full, qid, suffix = '') => {
    const q = questionsById.get(qid);
    return q ? `{{q:${q.var}${suffix}}}` : full;
  });
}

export function questionVarPlaceholdersToId(text, questionsByVar) {
  if (!text) return '';
  return text.replace(/\{\{q:([^.}]+)(\.[^}]+)?\}\}/g, (full, qVar, suffix = '') => {
    const q = questionsByVar.get(qVar);
    return q ? `{{q:${q.id}${suffix}}}` : full;
  });
}

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * CSV Formula Injection 방어: Excel에서 수식으로 자동 실행될 수 있는 선두 문자(=, +, -, @, \t, \r) 앞에 작은따옴표(')를 붙여 보호
 */
export function sanitizeCsvFormulaCell(value) {
  const str = value == null ? '' : String(value);
  return FORMULA_TRIGGER_REGEX.test(str) ? `'${str}` : str;
}

/**
 * CSV 업로드 시 sanitizeCsvFormulaCell이 붙인 보호용 선두 작은따옴표(')를 원복
 */
export function restoreCsvFormulaCell(value) {
  const str = value == null ? '' : String(value);
  return str.length >= 2 && str[0] === "'" && FORMULA_TRIGGER_REGEX.test(str.slice(1))
    ? str.slice(1)
    : str;
}

/**
 * 09 8-1 & TC-44~45. 엑셀(UTF-8 BOM CSV) 내려받기 문자열 생성
 * 열: 키 · 문항 · 칸 · 원문 (ko) · {lang} · {lang} 상태
 */
export function buildI18nCsvContent(rows, targetLangs, cellMetaMap, glossary, questionsById, statusLabels, sourceLang = 'ko') {
  const escapeCsv = (val) => {
    const str = sanitizeCsvFormulaCell(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = ['키', '문항', '칸', `원문 (${sourceLang})`];
  targetLangs.forEach((lang) => {
    headers.push(lang, `${lang} 상태`);
  });

  const lines = [headers.map(escapeCsv).join(',')];

  rows.forEach((row) => {
    const srcDisplay = questionIdPlaceholdersToVar(row.textMap?.[sourceLang] || '', questionsById);
    const cols = [row.key, row.varName, row.label, srcDisplay];
    targetLangs.forEach((lang) => {
      const cell = resolveCellView(row, lang, cellMetaMap, glossary, sourceLang);
      const tgtDisplay = questionIdPlaceholdersToVar(cell.text, questionsById);
      cols.push(tgtDisplay, statusLabels[cell.status] || cell.status);
    });
    lines.push(cols.map(escapeCsv).join(','));
  });

  // Excel 한글 깨짐 방지를 위한 UTF-8 BOM 포함
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * CSV 파서 (따옴표 내부 줄바꿈/쉼표 지원 — TC-46~TC-50)
 */
export function parseCsvRecords(rawContent) {
  const text = (rawContent || '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  return records.filter((r) => r.some((cell) => cell.trim() !== ''));
}

