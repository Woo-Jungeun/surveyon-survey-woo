import React, { useState, useMemo, useRef, useEffect, useCallback, useContext } from 'react';
import { PageContainer, SubSidebar, modalContext } from 'surveyon-common';
import { DropDownList } from '@progress/kendo-react-dropdowns';
import {
  Globe,
  Languages,
  FileSpreadsheet,
  Upload,
  Download,
  Sparkles,
  BookOpen,
  Filter,
  Eye,
  EyeOff,
  X,
  Check,
  CheckCircle2,
  RotateCcw,
  Undo2,
  AlertTriangle,
  Box,
  Repeat,
  RefreshCw,
  FileEdit,
  History,
} from 'lucide-react';
import {
  CELL_STATUS_LABELS,
  STATUS_LEGEND_ORDER,
  STATUS_FILTERS,
  ROW_KIND_FILTERS,
  METHOD_STORAGE_KEY,
  MISSING_TABLE_OPEN_KEY,
  I18N_ERROR_CODES,
  getLangMeta,
} from '../features/i18n/i18nConstants';
import {
  collectI18nRows,
  computeSrcHash,
  resolveCellView,
  computeCoverage,
  validateI18nRules,
  buildI18nCsvContent,
  parseCsvRecords,
  questionVarPlaceholdersToId,
  restoreCsvFormulaCell,
} from '../features/i18n/i18nEngine';
import {
  createInitialDemoSurveyState,
  mockAutoTranslateItem,
  mockBackTranslateCheck,
} from '../features/i18n/i18nMockData';
import HighlightedText from '../features/i18n/components/HighlightedText';
import LangPickerPopover from '../features/i18n/components/LangPickerPopover';
import CoverageBanner from '../features/i18n/components/CoverageBanner';
import GlossaryRulesPanel from '../features/i18n/components/GlossaryRulesPanel';
import CountryQuestionnaireModal from '../features/i18n/components/CountryQuestionnaireModal';
import ExcelImportResultModal from '../features/i18n/components/ExcelImportResultModal';
import '../features/i18n/I18nPage.css';

const formatNowStamp = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const deepCloneState = (obj) => JSON.parse(JSON.stringify(obj));

const I18nPage = () => {
  // [규칙 준수] modal은 useEffect / useCallback 의존성 배열에 절대 넣지 않음 (AI_CODING_RULES.md)
  const modal = useContext(modalContext);

  const initialSeed = useMemo(() => createInitialDemoSurveyState(), []);
  const [survey, setSurvey] = useState(() => deepCloneState(initialSeed.survey));
  const [glossary, setGlossary] = useState(() => deepCloneState(initialSeed.glossary));
  const [cellMetaMap, setCellMetaMap] = useState(() => deepCloneState(initialSeed.cellMetaMap));

  // 사용자별 기억 설정 (번역 방법 · 빠짐 점검 표 펼침 여부)
  const [trMethod, setTrMethod] = useState(() => {
    try {
      return localStorage.getItem(METHOD_STORAGE_KEY) || 'auto';
    } catch {
      return 'auto';
    }
  });
  const [isCoverageTableOpen, setIsCoverageTableOpen] = useState(() => {
    try {
      return localStorage.getItem(MISSING_TABLE_OPEN_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // 화면 UI 상태
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isGlossaryOpen, setIsGlossaryOpen] = useState(false);
  const [isMappingModalOpen, setIsMappingModalOpen] = useState(false);
  const [excelResult, setExcelResult] = useState(null);

  const [hiddenLangs, setHiddenLangs] = useState({});
  const [selectedQuestionId, setSelectedQuestionId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('전체');
  const [kindFilter, setKindFilter] = useState('전체');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [editingCellId, setEditingCellId] = useState(null); // `${row.key}|${lang}`
  const [saveIndicator, setSaveIndicator] = useState(''); // '' | 'saving' | 'saved'

  // 일괄 번역 진행 상태 · 작업 기록 · 되돌리기 스택 · 진행자 동기화 변경 알림
  const [translateJob, setTranslateJob] = useState(null); // { label, done, total }
  const [undoStack, setUndoStack] = useState([]);
  const [activityLogs, setActivityLogs] = useState([
    '10:20 · 김연구원 · 안내문 · 공통 영어 13칸 검증 끝 확인',
  ]);
  const [pendingChangeKind, setPendingChangeKind] = useState(''); // '' | '문구 수정' | '구조 변경'
  const [aiSyncDirtySet, setAiSyncDirtySet] = useState(() => new Set(['en:q_q7']));

  const excelInputRef = useRef(null);
  const tableScrollRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const translateTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (translateTimerRef.current) clearInterval(translateTimerRef.current);
    };
  }, []);

  const sourceLang = survey.def?.default_lang || 'ko';
  const targetLangs = useMemo(
    () => (survey.langs || []).filter((code) => code !== sourceLang),
    [survey.langs, sourceLang]
  );
  const visibleLangs = useMemo(
    () => targetLangs.filter((code) => !hiddenLangs[code]),
    [targetLangs, hiddenLangs]
  );

  // 전체 번역 대상 칸 추출
  const allRows = useMemo(() => collectI18nRows(survey), [survey]);

  // 문항 ID <-> 변수명 맵 (엑셀 입출력 및 문항 목록용)
  const { questionsById, questionsByVar } = useMemo(() => {
    const byId = new Map();
    const byVar = new Map();
    (survey.def?.blocks || []).forEach((b) => {
      (b.questions || []).forEach((q) => {
        byId.set(q.id, q);
        byVar.set(q.var, q);
      });
    });
    return { questionsById: byId, questionsByVar: byVar };
  }, [survey.def]);

  // 언어별 요약 및 빠짐 점검(Coverage) 계산
  const coverageList = useMemo(
    () => computeCoverage(allRows, targetLangs, cellMetaMap, glossary, sourceLang),
    [allRows, targetLangs, cellMetaMap, glossary, sourceLang]
  );

  const hasAnyMissing = useMemo(
    () => coverageList.some((cov) => cov.emptyTotal > 0),
    [coverageList]
  );

  // ① 제작 2차 세부메뉴 (첨부 시연 스크린샷 기준: 설문 편집 / 다국어 / 버전 관리)
  const createSubSidebarItems = useMemo(
    () => [
      {
        key: 'editor',
        label: '설문 편집',
        icon: FileEdit,
        onClick: (item, e) => {
          e.preventDefault();
          modal?.showAlert?.(
            '알림',
            "'설문 편집' 화면은 담당자 배포 URL 확정 후 마스터 테마에서 연결됩니다."
          );
        },
      },
      {
        key: 'languages',
        label: '다국어',
        icon: Languages,
      },
      {
        key: 'version',
        label: '버전 관리',
        icon: History,
        onClick: (item, e) => {
          e.preventDefault();
          modal?.showAlert?.(
            '알림',
            "'버전 관리' 화면은 담당자 배포 URL 확정 후 마스터 테마에서 연결됩니다."
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const subSidebarStatusMap = useMemo(
    () => ({
      languages: hasAnyMissing ? 'warning' : targetLangs.length > 0 ? 'done' : undefined,
    }),
    [hasAnyMissing, targetLangs.length]
  );

  const pushUndoSnapshot = useCallback((currentSurvey, currentMeta, logMsg) => {
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        survey: deepCloneState(currentSurvey),
        cellMetaMap: deepCloneState(currentMeta),
        logMsg,
      },
    ]);
  }, []);

  const appendActivityLog = useCallback((entry) => {
    setActivityLogs((prev) => [`${formatNowStamp()} · ${entry}`, ...prev.slice(0, 14)]);
  }, []);

  // 되돌리기 (09 7장 규칙 13 & TC-38)
  const handleUndo = () => {
    if (undoStack.length === 0 || translateJob) return;
    const last = undoStack[undoStack.length - 1];
    setSurvey(last.survey);
    setCellMetaMap(last.cellMetaMap);
    setUndoStack((prev) => prev.slice(0, -1));
    setEditingCellId(null);
    appendActivityLog(`박제작 · 되돌리기 실행 (${last.logMsg || '이전 상태 복원'})`);
  };

  // 처음 시연 상태로 초기화
  const handleResetDemo = () => {
    if (translateTimerRef.current) clearInterval(translateTimerRef.current);
    const fresh = createInitialDemoSurveyState();
    setSurvey(deepCloneState(fresh.survey));
    setGlossary(deepCloneState(fresh.glossary));
    setCellMetaMap(deepCloneState(fresh.cellMetaMap));
    setHiddenLangs({});
    setSelectedQuestionId('all');
    setStatusFilter('전체');
    setKindFilter('전체');
    setSearchKeyword('');
    setEditingCellId(null);
    setTranslateJob(null);
    setUndoStack([]);
    setPendingChangeKind('');
    setAiSyncDirtySet(new Set(['en:q_q7']));
    appendActivityLog('시연 데이터를 초기 상태로 되돌렸습니다.');
  };

  // 번역 방법 전환 (사람마다 localStorage 기억 — TC-08)
  const handleChangeMethod = (nextMethod) => {
    setTrMethod(nextMethod);
    try {
      localStorage.setItem(METHOD_STORAGE_KEY, nextMethod);
    } catch {
      // ignore storage quota errors
    }
  };

  // 빠짐 점검 표 펼침 토글
  const handleToggleCoverageTable = () => {
    setIsCoverageTableOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MISSING_TABLE_OPEN_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // 언어 더하기 / 빼기 (09 7장 규칙 1 · 2, TC-06 · TC-07)
  const executeRemoveLanguage = (langCode, filledCount) => {
    pushUndoSnapshot(survey, cellMetaMap, `${getLangMeta(langCode).name} 언어 빼기`);
    setSurvey((prev) => ({
      ...prev,
      rev: prev.rev + 1,
      langs: prev.langs.filter((c) => c !== langCode),
    }));
    setHiddenLangs((prev) => {
      const next = { ...prev };
      delete next[langCode];
      return next;
    });
    if (survey.status === 'live') {
      setPendingChangeKind('구조 변경');
    }
    appendActivityLog(
      `박제작 · ${getLangMeta(langCode).name}(${langCode}) 언어 제외${filledCount ? ` (기존 번역 ${filledCount}칸 보존)` : ''}`
    );
  };

  const handleRequestRemoveLanguage = (langCode) => {
    if (langCode === sourceLang) {
      modal?.showErrorAlert?.(
        I18N_ERROR_CODES.E_I18N_LANG,
        '원문 언어는 설문에서 뺄 수 없습니다.'
      );
      return;
    }

    const filledCount = allRows.filter((r) => Boolean((r.textMap?.[langCode] || '').trim())).length;
    const langName = getLangMeta(langCode).name;

    if (filledCount > 0) {
      modal?.showConfirm?.(
        '언어 빼기 확인',
        `${langName}를 빼면 응답자에게 열지 않습니다. 번역 글 ${filledCount}칸은 지우지 않고 남겨 두어 다시 더하면 그대로 보입니다.`,
        {
          btns: [
            { title: '취소' },
            {
              title: '빼기',
              click: () => executeRemoveLanguage(langCode, filledCount),
            },
          ],
        }
      );
      return;
    }

    executeRemoveLanguage(langCode, 0);
  };

  const handleToggleLanguage = (langCode) => {
    if (langCode === sourceLang) return;
    if (survey.langs.includes(langCode)) {
      handleRequestRemoveLanguage(langCode);
      return;
    }
    pushUndoSnapshot(survey, cellMetaMap, `${getLangMeta(langCode).name} 언어 추가`);
    setSurvey((prev) => ({
      ...prev,
      rev: prev.rev + 1,
      langs: [...prev.langs, langCode],
    }));
    if (survey.status === 'live') {
      setPendingChangeKind('구조 변경');
    }
    appendActivityLog(`박제작 · ${getLangMeta(langCode).name}(${langCode}) 언어 추가`);
  };

  // 특정 rowKey에 번역 텍스트를 반영하는 불변 헬퍼
  const updateSurveyRowText = (draftSurvey, rowKey, langCode, newText) => {
    const rowsInDraft = collectI18nRows(draftSurvey);
    const target = rowsInDraft.find((r) => r.key === rowKey);
    if (target) {
      target.textMap[langCode] = newText;
    }
  };

  // 7장 규칙 11: AI 진행자 동기화 이벤트(i18n.cell.changed) 발행 표시 (TC-53, TC-54)
  const notifyAiHostSyncIfNeeded = (row, langCode) => {
    if (!survey.methods?.includes('AI')) return;
    if (row.kind === '문항' || row.kind === '안내문') {
      setAiSyncDirtySet((prev) => {
        const next = new Set(prev);
        next.add(`${langCode}:${row.qid}`);
        return next;
      });
    }
  };

  // 칸 인라인 글 수정 (7장 규칙 4: 사람 고침 전환 + 역번역/점수 초기화 + 0.8초 디바운스 PATCH)
  const handleEditCellText = (row, langCode, nextValue) => {
    const oldValue = row.textMap?.[langCode] || '';
    const srcKo = row.textMap?.[sourceLang] || '';

    const nextSurvey = deepCloneState(survey);
    updateSurveyRowText(nextSurvey, row.key, langCode, nextValue);
    nextSurvey.rev += 1;

    const nextMeta = deepCloneState(cellMetaMap);
    nextMeta[langCode] = nextMeta[langCode] || {};
    nextMeta[langCode][row.key] = {
      status: nextValue.trim() ? 'human' : 'empty',
      src_text: srcKo,
      src_hash: computeSrcHash(srcKo),
      back_text: null,
      score: null,
      reason: '',
      by: '박제작',
      at: `2026-12-15 ${formatNowStamp()}`,
    };

    setSurvey(nextSurvey);
    setCellMetaMap(nextMeta);
    if (survey.status === 'live' && !pendingChangeKind) {
      setPendingChangeKind('문구 수정');
    }
    notifyAiHostSyncIfNeeded(row, langCode);

    // 0.8초 멈춤 뒤 PATCH 저장 확정 시뮬레이션 (TC-19)
    setSaveIndicator('saving');
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      setSaveIndicator('saved');
      const shortOld = oldValue ? oldValue.slice(0, 14) : '(빈 칸)';
      const shortNew = nextValue.trim() ? nextValue.slice(0, 14) : '(빈 칸)';
      appendActivityLog(
        `박제작 · ${row.varName} › ${getLangMeta(langCode).name} ${row.label}: ${shortOld} → ${shortNew}`
      );
    }, 800);
  };

  // [검증 끝] 처리 (7장 규칙 5 & TC-21, TC-27)
  const handleMarkCellOk = (row, langCode) => {
    const srcKo = row.textMap?.[sourceLang] || '';
    pushUndoSnapshot(survey, cellMetaMap, `${row.varName} ${row.label} 검증 끝`);

    setCellMetaMap((prev) => {
      const next = deepCloneState(prev);
      next[langCode] = next[langCode] || {};
      const existing = next[langCode][row.key] || {};
      next[langCode][row.key] = {
        ...existing,
        status: 'ok',
        src_text: srcKo,
        src_hash: computeSrcHash(srcKo),
        by: '박제작',
        at: `2026-12-15 ${formatNowStamp()}`,
      };
      return next;
    });
    setEditingCellId(null);
    appendActivityLog(`박제작 · ${row.varName} › ${getLangMeta(langCode).name} ${row.label} 검증 끝`);
  };

  // [역번역 검사] 단독 실행 (7장 규칙 7 & TC-36)
  const handleRunBackCheck = (row, langCode) => {
    const srcKo = row.textMap?.[sourceLang] || '';
    const currentText = row.textMap?.[langCode] || '';
    if (!currentText.trim()) return;

    const btRes = mockBackTranslateCheck(srcKo, currentText, langCode, glossary);
    setCellMetaMap((prev) => {
      const next = deepCloneState(prev);
      next[langCode] = next[langCode] || {};
      const existing = next[langCode][row.key] || { status: 'human' };
      // 사람 고침 · 검증 끝 상태는 유지하고, 자동 번역 상태일 때만 점수로 auto/diff 재판정
      let nextStatus = existing.status;
      if (existing.status === 'auto' || existing.status === 'diff') {
        nextStatus = btRes.score < 90 ? 'diff' : 'auto';
      }
      next[langCode][row.key] = {
        ...existing,
        status: nextStatus,
        back_text: btRes.back_text,
        score: btRes.score,
        reason: btRes.reason,
      };
      return next;
    });
    appendActivityLog(
      `박제작 · ${row.varName} › ${getLangMeta(langCode).name} 역번역 검사 (의미 일치 ${btRes.score}점)`
    );
  };

  // [다시 번역] 단건 실행 (7장 규칙 8 & TC-35: 사람 고침/검증 끝이면 확인 모달 먼저)
  const executeRetranslateSingle = (row, langCode) => {
    const srcKo = row.textMap?.[sourceLang] || '';
    const auto = mockAutoTranslateItem(srcKo, langCode);
    pushUndoSnapshot(survey, cellMetaMap, `${row.varName} ${row.label} 다시 번역`);

    const nextSurvey = deepCloneState(survey);
    updateSurveyRowText(nextSurvey, row.key, langCode, auto.text);
    nextSurvey.rev += 1;

    const nextMeta = deepCloneState(cellMetaMap);
    nextMeta[langCode] = nextMeta[langCode] || {};
    nextMeta[langCode][row.key] = {
      status: auto.score < 90 ? 'diff' : 'auto',
      src_text: srcKo,
      src_hash: computeSrcHash(srcKo),
      back_text: auto.back_text,
      score: auto.score,
      reason: auto.reason,
      by: auto.by,
      prompt_ver: auto.prompt_ver,
      at: `2026-12-15 ${formatNowStamp()}`,
    };

    setSurvey(nextSurvey);
    setCellMetaMap(nextMeta);
    notifyAiHostSyncIfNeeded(row, langCode);
    appendActivityLog(`내부 LLM · ${row.varName} › ${getLangMeta(langCode).name} ${row.label} 다시 번역`);
  };

  const handleRequestRetranslateSingle = (row, langCode, currentCellStatus) => {
    if (currentCellStatus === 'human' || currentCellStatus === 'ok') {
      modal?.showConfirm?.(
        '다시 번역 확인',
        '사람이 고쳤거나 검증 끝인 글을 자동 번역 결과로 바꿉니다. 계속하시겠습니까?',
        {
          btns: [
            { title: '취소' },
            {
              title: '다시 번역',
              click: () => executeRetranslateSingle(row, langCode),
            },
          ],
        }
      );
      return;
    }
    executeRetranslateSingle(row, langCode);
  };

  // ① [번역하기] 일괄 자동 번역 실행 (7장 규칙 3 & T4: 고른 모든 언어의 빈 칸 · 원문 변경 칸만)
  const handleRunPrimaryAction = () => {
    if (!targetLangs.length) return;
    if (translateJob) {
      modal?.showErrorAlert?.(
        I18N_ERROR_CODES.E_I18N_BUSY,
        '현재 번역 작업이 진행 중입니다. 완료된 뒤 다시 실행해 주세요.'
      );
      return;
    }

    if (trMethod === 'map') {
      setIsMappingModalOpen(true);
      return;
    }

    // 대상 수집: 고른 모든 언어의 empty 또는 stale 칸만 (human / ok / map 유지 — TC-31)
    const queue = [];
    targetLangs.forEach((langCode) => {
      allRows.forEach((row) => {
        const cell = resolveCellView(row, langCode, cellMetaMap, glossary, sourceLang);
        if (cell.status === 'empty' || cell.status === 'stale') {
          queue.push({ rowKey: row.key, srcKo: row.textMap[sourceLang], langCode, qid: row.qid, kind: row.kind });
        }
      });
    });

    if (queue.length === 0) {
      modal?.showAlert?.('알림', '번역할 빈 칸이나 원문이 바뀐 칸이 없습니다.');
      return;
    }

    // 되돌리기 한 번으로 전체 일괄 번역을 복원할 수 있도록 스냅샷 저장 (TC-38)
    const langNamesLabel = targetLangs.map((l) => getLangMeta(l).name).join(' · ');
    pushUndoSnapshot(survey, cellMetaMap, `${langNamesLabel} 자동 번역 ${queue.length}칸`);

    setTranslateJob({ label: `${langNamesLabel} 번역 중`, done: 0, total: queue.length });

    let cursor = 0;
    let diffCount = 0;
    const chunkSize = Math.max(3, Math.ceil(queue.length / 8));

    translateTimerRef.current = setInterval(() => {
      const slice = queue.slice(cursor, cursor + chunkSize);
      cursor += slice.length;

      setSurvey((prevSurvey) => {
        const nextSurvey = deepCloneState(prevSurvey);
        slice.forEach((task) => {
          const auto = mockAutoTranslateItem(task.srcKo, task.langCode);
          updateSurveyRowText(nextSurvey, task.rowKey, task.langCode, auto.text);
        });
        nextSurvey.rev += 1;
        return nextSurvey;
      });

      setCellMetaMap((prevMeta) => {
        const nextMeta = deepCloneState(prevMeta);
        slice.forEach((task) => {
          const auto = mockAutoTranslateItem(task.srcKo, task.langCode);
          if (auto.score < 90) diffCount += 1;
          nextMeta[task.langCode] = nextMeta[task.langCode] || {};
          nextMeta[task.langCode][task.rowKey] = {
            status: auto.score < 90 ? 'diff' : 'auto',
            src_text: task.srcKo,
            src_hash: computeSrcHash(task.srcKo),
            back_text: auto.back_text,
            score: auto.score,
            reason: auto.reason,
            by: auto.by,
            prompt_ver: auto.prompt_ver,
            at: `2026-12-15 ${formatNowStamp()}`,
          };
        });
        return nextMeta;
      });

      setTranslateJob((prev) => (prev ? { ...prev, done: cursor } : null));

      if (cursor >= queue.length) {
        clearInterval(translateTimerRef.current);
        translateTimerRef.current = null;
        setTranslateJob(null);
        if (survey.status === 'live') {
          setPendingChangeKind('문구 수정');
        }
        appendActivityLog(
          `${langNamesLabel} 자동 번역 ${queue.length}칸 (역번역 차이 ${diffCount}칸)`
        );
        modal?.showAlert?.(
          '번역 완료',
          `빈 칸 · 원문이 바뀐 칸 ${queue.length}개를 번역하고 역번역 검사를 마쳤습니다.${diffCount > 0 ? ` (뜻이 벌어진 칸 ${diffCount}개는 노란 점으로 표시했습니다.)` : ''
          } 사람이 고친 칸 · 검증 끝 칸은 그대로 두었습니다.`
        );
      }
    }, 110);
  };

  // 국가별 설문지 매핑 결과 반영 (T5 & 보완 B7: status='map' + 역번역 점수, 남은 칸 자동번역 옵션)
  const handleApplyCountryMapping = ({
    lang,
    fileName,
    matchedItems,
    plannedAutoKeys,
    overwriteHuman,
    autoFillRest,
  }) => {
    pushUndoSnapshot(survey, cellMetaMap, `${getLangMeta(lang).name} 설문지 매핑`);

    const nextSurvey = deepCloneState(survey);
    const nextMeta = deepCloneState(cellMetaMap);
    nextMeta[lang] = nextMeta[lang] || {};
    const rowsInDraft = collectI18nRows(nextSurvey);
    const rowMap = new Map(rowsInDraft.map((r) => [r.key, r]));

    let appliedMapCount = 0;
    let autoFilledCount = 0;

    matchedItems.forEach((item) => {
      const targetRow = rowMap.get(item.rowKey);
      if (!targetRow) return;
      const existingStatus = nextMeta[lang][item.rowKey]?.status;
      if (!overwriteHuman && (existingStatus === 'human' || existingStatus === 'ok')) {
        return;
      }
      const srcKo = targetRow.textMap[sourceLang];
      const btRes = mockBackTranslateCheck(srcKo, item.recognizedText, lang, glossary);
      targetRow.textMap[lang] = item.recognizedText;
      nextMeta[lang][item.rowKey] = {
        status: btRes.score < 90 ? 'diff' : 'map',
        src_text: srcKo,
        src_hash: computeSrcHash(srcKo),
        back_text: btRes.back_text,
        score: btRes.score,
        reason: btRes.reason,
        by: `설문지 매핑 (${fileName})`,
        at: `2026-12-15 ${formatNowStamp()}`,
      };
      appliedMapCount += 1;
    });

    // 개별 [자동번역으로] 예약된 칸 또는 [자동번역으로 남은 칸 채우기] 처리
    const plannedSet = new Set(plannedAutoKeys || []);
    rowsInDraft.forEach((r) => {
      const hasText = Boolean((r.textMap[lang] || '').trim());
      if (plannedSet.has(r.key) || (autoFillRest && !hasText)) {
        const srcKo = r.textMap[sourceLang];
        const auto = mockAutoTranslateItem(srcKo, lang);
        r.textMap[lang] = auto.text;
        nextMeta[lang][r.key] = {
          status: auto.score < 90 ? 'diff' : 'auto',
          src_text: srcKo,
          src_hash: computeSrcHash(srcKo),
          back_text: auto.back_text,
          score: auto.score,
          reason: auto.reason,
          by: auto.by,
          prompt_ver: auto.prompt_ver,
          at: `2026-12-15 ${formatNowStamp()}`,
        };
        autoFilledCount += 1;
      }
    });

    nextSurvey.rev += 1;
    setSurvey(nextSurvey);
    setCellMetaMap(nextMeta);
    setIsMappingModalOpen(false);
    if (survey.status === 'live') {
      setPendingChangeKind('문구 수정');
    }
    appendActivityLog(
      `박제작 · ${getLangMeta(lang).name} 설문지 매핑 ${appliedMapCount}칸 반영${autoFilledCount ? ` + 자동번역 ${autoFilledCount}칸` : ''
      }`
    );
    modal?.showAlert?.(
      '매핑 완료',
      `${getLangMeta(lang).name} 설문지에서 ${appliedMapCount}칸을 반영하고 역번역 검사를 완료했습니다.${autoFilledCount ? ` (남은 ${autoFilledCount}칸은 자동 번역으로 채웠습니다.)` : ''
      }`
    );
  };

  // 엑셀(UTF-8 BOM CSV) 내려받기 (T6: TC-44 ~ TC-45)
  const handleExportExcel = () => {
    if (!targetLangs.length) return;
    const csvContent = buildI18nCsvContent(
      allRows,
      targetLangs,
      cellMetaMap,
      glossary,
      questionsById,
      CELL_STATUS_LABELS,
      sourceLang
    );
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${survey.code}_번역_${targetLangs.join('_')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    appendActivityLog(`박제작 · 번역 표 엑셀 내려받기 (${targetLangs.join(', ')})`);
  };

  // 엑셀(CSV) 올리기 (T6: TC-46 ~ TC-50 + 파일 크기/확장자 검증 및 CSV 수식 이스케이프 원복)
  const handleImportExcelFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.tsv') && !lowerName.endsWith('.txt')) {
      modal?.showErrorAlert?.(
        I18N_ERROR_CODES.E_SCHEMA,
        'CSV(.csv, .tsv) 형식의 번역 파일만 올릴 수 있습니다.'
      );
      return;
    }
    if (file.size === 0) {
      modal?.showErrorAlert?.(I18N_ERROR_CODES.E_SCHEMA, '비어 있는(0 byte) 파일은 올릴 수 없습니다.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      modal?.showErrorAlert?.(
        I18N_ERROR_CODES.E_SCHEMA,
        '번역 업로드 파일 크기는 10MB 이하만 허용됩니다.'
      );
      return;
    }

    try {
      const rawText = await file.text();
      const records = parseCsvRecords(rawText);
      if (records.length < 2) {
        modal?.showErrorAlert?.(I18N_ERROR_CODES.E_SCHEMA, '올린 파일에 번역 데이터 행이 없습니다.');
        return;
      }

      const header = records[0].map((h) => h.trim());
      const keyColIdx = header.findIndex((h) => h === '키' || h.toLowerCase() === 'key');
      if (keyColIdx === -1) {
        modal?.showErrorAlert?.(
          I18N_ERROR_CODES.E_SCHEMA,
          "엑셀 첫 줄에 '키' 열이 없습니다. [엑셀 내려받기]로 받은 양식을 사용해 주세요."
        );
        return;
      }

      // 언어 열 위치 파악 ('en 상태' 열 및 '원문 (ko)' 열은 무시 — TC-47)
      const langCols = [];
      targetLangs.forEach((langCode) => {
        const colIdx = header.findIndex((h) => h === langCode);
        if (colIdx !== -1) {
          langCols.push({ langCode, colIdx });
        }
      });

      if (langCols.length === 0) {
        modal?.showErrorAlert?.(
          I18N_ERROR_CODES.E_I18N_LANG,
          `파일 머리줄에서 현재 선택된 언어 열(${targetLangs.join(', ')})을 찾지 못했습니다.`
        );
        return;
      }

      pushUndoSnapshot(survey, cellMetaMap, `엑셀 올리기 (${file.name})`);

      const nextSurvey = deepCloneState(survey);
      const nextMeta = deepCloneState(cellMetaMap);
      const rowsInDraft = collectI18nRows(nextSurvey);
      const rowByKey = new Map(rowsInDraft.map((r) => [r.key, r]));

      let updatedCount = 0;
      let unchangedCount = 0;
      let ignoredEmptyCount = 0;
      const unknownKeys = [];
      const ruleErrorRows = [];

      records.slice(1).forEach((cols) => {
        const rowKey = (cols[keyColIdx] || '').trim();
        if (!rowKey) return;
        const targetRow = rowByKey.get(rowKey);
        if (!targetRow) {
          unknownKeys.push(rowKey);
          return;
        }

        const srcKo = targetRow.textMap[sourceLang] || '';
        langCols.forEach(({ langCode, colIdx }) => {
          const rawVal = restoreCsvFormulaCell(cols[colIdx] != null ? String(cols[colIdx]) : '');
          // TC-50: 빈 글은 기존 번역을 지우지 않고 무시
          if (!rawVal.trim()) {
            ignoredEmptyCount += 1;
            return;
          }

          // {{q:SQ2}} 변수명 표기를 {{q:q_sq2}} ID 표기로 복원 (TC-45)
          const restoredText = questionVarPlaceholdersToId(rawVal, questionsByVar);
          const currentText = targetRow.textMap[langCode] || '';
          if (restoredText === currentText) {
            unchangedCount += 1;
            return;
          }

          // TC-49: {{ }} 또는 서식 태그 규칙 오류 줄은 반영하지 않고 결과 창에 목록 표시
          const rules = validateI18nRules(srcKo, restoredText, langCode, glossary);
          const fatalErrors = rules.filter((r) => r.level === 'e');
          if (fatalErrors.length > 0) {
            ruleErrorRows.push({
              key: rowKey,
              lang: langCode,
              reason: fatalErrors.map((f) => f.label).join(', '),
            });
            return;
          }

          const btRes = mockBackTranslateCheck(srcKo, restoredText, langCode, glossary);
          targetRow.textMap[langCode] = restoredText;
          nextMeta[langCode] = nextMeta[langCode] || {};
          nextMeta[langCode][rowKey] = {
            status: 'human',
            src_text: srcKo,
            src_hash: computeSrcHash(srcKo),
            back_text: btRes.back_text,
            score: btRes.score,
            reason: btRes.reason,
            by: `박제작 (엑셀: ${file.name})`,
            at: `2026-12-15 ${formatNowStamp()}`,
          };
          updatedCount += 1;
        });
      });

      if (updatedCount > 0) {
        nextSurvey.rev += 1;
        setSurvey(nextSurvey);
        setCellMetaMap(nextMeta);
        if (survey.status === 'live') {
          setPendingChangeKind('문구 수정');
        }
      }

      appendActivityLog(
        `박제작 · 엑셀 올리기 (${updatedCount}칸 바뀜 · 모르는 키 ${unknownKeys.length} · 규칙 오류 ${ruleErrorRows.length})`
      );
      setExcelResult({
        fileName: file.name,
        updatedCount,
        unchangedCount,
        ignoredEmptyCount,
        unknownKeys,
        ruleErrorRows,
      });
    } catch {
      modal?.showErrorAlert?.('ERR_IMPORT', '엑셀 파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  // 용어집 추가 / 삭제 (TC-51: 즉시 규칙 배지 재계산)
  const handleAddGlossaryTerm = (termDraft) => {
    const newTerm = {
      id: `gl_${Date.now()}`,
      ...termDraft,
    };
    setGlossary((prev) => [...prev, newTerm]);
    appendActivityLog(`박제작 · 용어집 추가 (${newTerm.src})`);
  };

  const handleDeleteGlossaryTerm = (termId) => {
    setGlossary((prev) => prev.filter((g) => g.id !== termId));
  };

  // 빠짐 점검 표에서 숫자 클릭 시 큰 표 필터 즉시 이동
  const handleQuickFilterFromCoverage = (langCode, nextStatus, nextKind) => {
    setHiddenLangs((prev) => ({ ...prev, [langCode]: false }));
    setSelectedQuestionId('all');
    setStatusFilter(nextStatus);
    setKindFilter(nextKind);
    setEditingCellId(null);
  };

  // 왼쪽 문항 목록 항목별 빈 칸 / 차이+원문변경 건수 계산 (표에 보이는 언어 기준 — 4장 ⑤)
  const countSidebarBadges = useCallback(
    (subsetRows) => {
      let emptyCnt = 0;
      let attentionCnt = 0;
      visibleLangs.forEach((langCode) => {
        subsetRows.forEach((row) => {
          const c = resolveCellView(row, langCode, cellMetaMap, glossary, sourceLang);
          if (c.status === 'empty') emptyCnt += 1;
          else if (c.status === 'diff' || c.status === 'stale') attentionCnt += 1;
        });
      });
      return { emptyCnt, attentionCnt };
    },
    [visibleLangs, cellMetaMap, glossary, sourceLang]
  );

  // 오른쪽 큰 표 필터링 (문항 선택 + 상태 + 구분 + 검색어 — TC-11 ~ TC-14)
  const filteredRows = useMemo(() => {
    const qLower = searchKeyword.trim().toLowerCase();
    return allRows.filter((row) => {
      if (selectedQuestionId !== 'all' && row.qid !== selectedQuestionId) return false;
      if (kindFilter !== '전체' && row.kind !== kindFilter) return false;
      if (statusFilter !== '전체') {
        const matchesStatus = visibleLangs.some((langCode) => {
          const cell = resolveCellView(row, langCode, cellMetaMap, glossary, sourceLang);
          return CELL_STATUS_LABELS[cell.status] === statusFilter;
        });
        if (!matchesStatus) return false;
      }
      if (qLower) {
        const srcHit = (row.textMap?.[sourceLang] || '').toLowerCase().includes(qLower);
        const tgtHit = visibleLangs.some((langCode) =>
          (row.textMap?.[langCode] || '').toLowerCase().includes(qLower)
        );
        if (!srcHit && !tgtHit) return false;
      }
      return true;
    });
  }, [
    allRows,
    selectedQuestionId,
    kindFilter,
    statusFilter,
    searchKeyword,
    visibleLangs,
    cellMetaMap,
    glossary,
    sourceLang,
  ]);

  const renderSidebarQuestionButton = (qid, codeText, subTitle, subsetRows) => {
    const { emptyCnt, attentionCnt } = countSidebarBadges(subsetRows);
    const isAllClean = visibleLangs.length > 0 && emptyCnt === 0 && attentionCnt === 0;
    const isActive = selectedQuestionId === qid;

    return (
      <button
        key={qid}
        id={`btn-i18n-qnav-${String(qid).replace(/[^a-zA-Z0-9_-]/g, '_')}`}
        type="button"
        className={`i18n-q-item ${isActive ? 'is-active' : ''}`}
        onClick={() => {
          setSelectedQuestionId(qid);
          setEditingCellId(null);
          if (tableScrollRef.current) {
            tableScrollRef.current.scrollTop = 0;
          }
        }}
      >
        <span className="i18n-q-var">{codeText}</span>
        <span className="i18n-q-title">{subTitle}</span>
        {emptyCnt > 0 && (
          <span className="i18n-q-badge is-empty" title="빈 칸 수">
            {emptyCnt}
          </span>
        )}
        {attentionCnt > 0 && (
          <span className="i18n-q-badge is-diff" title="역번역 차이 · 원문 변경 수">
            {attentionCnt}
          </span>
        )}
        {isAllClean && (
          <Check size={14} style={{ color: 'var(--i18n-st-ok)', flexShrink: 0 }} />
        )}
      </button>
    );
  };

  return (
    <PageContainer
      id="sm-ed-08-page-container"
      title="제작 > 다국어"
      infoTooltip="번역할 언어를 고르고 자동 번역(내부 LLM + 역번역 검사) 또는 국가별 설문지 매핑으로 원문 옆 큰 표에서 번역·검수합니다."
      subSidebar={
        <SubSidebar
          id="survey-create-subsidebar"
          title="① 제작"
          items={createSubSidebarItems}
          activeKey="languages"
          statusMap={subSidebarStatusMap}
        />
      }
      contentPadding={true}
      headerActions={
        <>
          <input
            ref={excelInputRef}
            type="file"
            accept=".csv,.tsv,.txt"
            style={{ display: 'none' }}
            onChange={handleImportExcelFile}
          />
          <button
            id="btn-i18n-excel-export"
            type="button"
            className="cmn-btn cmn-btn-secondary"
            disabled={targetLangs.length === 0}
            onClick={handleExportExcel}
            title="시트 열: 키 · 문항 · 칸 · 원문 (ko) · 언어별 글 및 상태"
          >
            <Download size={15} />
            <span>엑셀 내려받기</span>
          </button>
          <button
            id="btn-i18n-excel-import"
            type="button"
            className="cmn-btn cmn-btn-secondary"
            disabled={targetLangs.length === 0}
            onClick={() => excelInputRef.current?.click()}
            title="내려받은 번역 파일에서 수정한 칸만 사람 고침으로 반영합니다"
          >
            <Upload size={15} />
            <span>엑셀 올리기</span>
          </button>
          {survey.methods?.includes('AI') && (
            <button
              id="btn-i18n-ai-host-sync"
              type="button"
              className="cmn-btn cmn-btn-outline"
              onClick={() =>
                modal?.showAlert?.(
                  '진행자 동기화 알림',
                  `현재 AI 진행자 대본·음성 다시 생성이 필요한 항목이 ${aiSyncDirtySet.size}건 있습니다. (AI 진행자 동기화 화면 배포 후 직접 이동합니다 · D158)`
                )
              }
              title="언어별 진행자 음성 · 영상은 진행자 동기화에서 만듭니다"
            >
              <RefreshCw size={15} />
              <span>진행자 동기화{aiSyncDirtySet.size > 0 ? ` (${aiSyncDirtySet.size})` : ''}</span>
            </button>
          )}
        </>
      }
    >
      <div id="sm-ed-08-root" className="i18n-root">
        {/* 실사중 상태 띠 & 작업 기록 / 되돌리기 / 시연 초기화 바 (6장 상태 & TC-30, TC-38, TC-55) */}
        <div id="i18n-status-strip" className="i18n-live-strip">
          {survey.status === 'live' && (
            <>
              <span className="i18n-live-badge">실사중</span>
              <span>
                고친 번역은 <b>수정 배포 후 적용</b>됩니다.
                {pendingChangeKind && (
                  <>
                    {' '}
                    · 배포 대기 변경: <b>{pendingChangeKind}</b>
                  </>
                )}
              </span>
              <span style={{ color: 'var(--ds-border)' }}>|</span>
            </>
          )}
          <span
            style={{
              fontSize: '12px',
              color: 'var(--ds-text-sub)',
              flex: 1,
              minWidth: '180px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
            title={activityLogs.join('\n')}
          >
            최근 기록: {activityLogs[0]}
          </span>

          <button
            id="btn-i18n-undo"
            type="button"
            className="cmn-btn cmn-btn-secondary cmn-btn-sm"
            disabled={undoStack.length === 0 || Boolean(translateJob)}
            onClick={handleUndo}
            title="마지막 편집 또는 일괄 번역을 한 번에 되돌립니다"
          >
            <Undo2 size={13} />
            <span>되돌리기{undoStack.length > 0 ? ` (${undoStack.length})` : ''}</span>
          </button>
          <button
            id="btn-i18n-reset-demo"
            type="button"
            className="cmn-btn cmn-btn-secondary cmn-btn-sm"
            onClick={handleResetDemo}
            title="시연 데이터를 초기 상태로 되돌립니다"
          >
            <RotateCcw size={13} />
            <span>처음 상태로</span>
          </button>
        </div>

        {/* ① 상단 2단계 바: (1) 언어 · (2) 번역 방법 · [번역하기 / 설문지 올리기] */}
        <div id="i18n-top-toolbar" className="i18n-top-card">
          <div className="i18n-step-label">
            <span className="i18n-step-no">1</span>
            <span>언어</span>
          </div>

          <div className="i18n-lang-chips">
            {targetLangs.length === 0 ? (
              <span style={{ fontSize: '12.5px', color: 'var(--ds-text-sub)' }}>
                번역할 언어를 고르세요
              </span>
            ) : (
              targetLangs.map((code) => {
                const meta = getLangMeta(code);
                return (
                  <span key={code} className="i18n-lang-chip">
                    <span>{meta.name}</span>
                    <small>{code}</small>
                  </span>
                );
              })
            )}
            <button
              id="btn-i18n-open-lang-picker"
              type="button"
              className="cmn-btn cmn-btn-outline cmn-btn-sm"
              onClick={() => setIsPickerOpen((prev) => !prev)}
            >
              <Globe size={14} />
              <span>언어 고르기</span>
            </button>
          </div>

          <div className="i18n-v-sep" />

          <div className="i18n-step-label">
            <span className="i18n-step-no">2</span>
            <span>번역 방법</span>
          </div>

          <div className="i18n-method-group" role="radiogroup" aria-label="번역 방법">
            <button
              id="btn-i18n-method-auto"
              type="button"
              role="radio"
              aria-checked={trMethod === 'auto'}
              className={`i18n-method-card ${trMethod === 'auto' ? 'is-active' : ''}`}
              onClick={() => handleChangeMethod('auto')}
            >
              <Languages size={18} className="i18n-method-card__icon" />
              <span>
                <b>자동 번역</b>
                <small>내부 LLM · 기본 · 역번역 검사 함께</small>
              </span>
            </button>

            <button
              id="btn-i18n-method-map"
              type="button"
              role="radio"
              aria-checked={trMethod === 'map'}
              className={`i18n-method-card ${trMethod === 'map' ? 'is-active' : ''}`}
              onClick={() => handleChangeMethod('map')}
            >
              <FileSpreadsheet size={18} className="i18n-method-card__icon" />
              <span>
                <b>국가별 설문지 매핑</b>
                <small>그 나라 설문지(워드 · PDF)를 올려 짝짓기</small>
              </span>
            </button>
          </div>

          <div className="i18n-v-sep" />

          {/* 화면 유일의 채운 주 버튼(Primary CTA — AGENTS.md 4장 준수) */}
          <button
            id="btn-i18n-run-translate"
            type="button"
            className="cmn-btn cmn-btn-primary"
            disabled={targetLangs.length === 0 || Boolean(translateJob)}
            onClick={handleRunPrimaryAction}
            title={
              trMethod === 'map'
                ? '국가별 설문지를 올리고 매핑 검토 창을 엽니다'
                : '빈 칸 · 원문이 바뀐 칸만 번역합니다. 사람이 고친 칸 · 검증 끝 칸은 그대로 둡니다'
            }
          >
            {trMethod === 'map' ? <Upload size={15} /> : <Sparkles size={15} />}
            <span>
              {translateJob
                ? `번역 중… (${translateJob.done}/${translateJob.total})`
                : trMethod === 'map'
                  ? '설문지 올리기'
                  : '번역하기'}
            </span>
          </button>

          {isPickerOpen && (
            <LangPickerPopover
              sourceLang={sourceLang}
              selectedLangs={targetLangs}
              onToggleLang={handleToggleLanguage}
              onClose={() => setIsPickerOpen(false)}
            />
          )}
        </div>

        {/* 일괄 번역 진행 표시 바 (T4: TC-37) */}
        {translateJob && (
          <div id="i18n-translate-progress" className="i18n-progress-banner">
            <b>
              {translateJob.label} {translateJob.done}/{translateJob.total}
            </b>
            <div className="i18n-progress-track">
              <div
                className="i18n-progress-fill"
                style={{
                  width: `${Math.round((translateJob.done / Math.max(1, translateJob.total)) * 100)}%`,
                }}
              />
            </div>
            <span style={{ fontSize: '12px' }}>
              내부 LLM이 번역하고, 번역문을 다시 한국어로 옮겨(역번역) 원문과 뜻이 벌어진 곳을 표시합니다.
            </span>
          </div>
        )}

        {/* ② 언어별 요약 카드 (진행 막대 · 번역/검증/차이/원문변경/빈칸 · 표에서 숨기기 · 언어 빼기) */}
        {coverageList.length > 0 && (
          <div id="i18n-summary-cards" className="i18n-summary-row">
            {coverageList.map((cov) => {
              const meta = getLangMeta(cov.lang);
              const isHidden = Boolean(hiddenLangs[cov.lang]);
              return (
                <div
                  key={cov.lang}
                  id={`i18n-summary-card-${cov.lang}`}
                  className={`i18n-summary-card ${isHidden ? 'is-hidden' : ''}`}
                >
                  <div className="i18n-summary-head">
                    <b>{meta.name}</b>
                    <span style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>
                      {meta.nativeName}
                    </span>
                    <span style={{ flex: 1 }} />
                    <button
                      id={`btn-i18n-hide-lang-${cov.lang}`}
                      type="button"
                      className="i18n-icon-btn"
                      title={isHidden ? '표에 보이기' : '표에서 숨기기'}
                      onClick={() =>
                        setHiddenLangs((prev) => ({ ...prev, [cov.lang]: !prev[cov.lang] }))
                      }
                    >
                      {isHidden ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                    <button
                      id={`btn-i18n-remove-lang-${cov.lang}`}
                      type="button"
                      className="i18n-icon-btn"
                      title="이 언어 빼기"
                      onClick={() => handleRequestRemoveLanguage(cov.lang)}
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="i18n-summary-bar">
                    <i style={{ width: `${cov.percent}%` }} />
                  </div>

                  <div className="i18n-summary-stats">
                    <span>
                      번역 {cov.filledTotal}/{cov.total}
                    </span>
                    <span>·</span>
                    <span>
                      <span className="i18n-dot ok" />
                      검증 {cov.okTotal}
                    </span>
                    {cov.diffTotal > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          <span className="i18n-dot diff" />
                          차이 {cov.diffTotal}
                        </span>
                      </>
                    )}
                    {cov.staleTotal > 0 && (
                      <>
                        <span>·</span>
                        <span>
                          <span className="i18n-dot stale" />
                          원문 변경 {cov.staleTotal}
                        </span>
                      </>
                    )}
                    {cov.emptyTotal > 0 && (
                      <>
                        <span>·</span>
                        <b style={{ color: 'var(--i18n-st-err-tx)' }}>빈 칸 {cov.emptyTotal}</b>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ③ 빠짐 점검 띠 & 펼침형 빠짐 점검 표 */}
        <CoverageBanner
          coverageList={coverageList}
          isOpenTable={isCoverageTableOpen}
          onToggleTable={handleToggleCoverageTable}
          onQuickFilterCoverage={handleQuickFilterFromCoverage}
          onRemoveLang={handleRequestRemoveLanguage}
          onGoInspection={() =>
            modal?.showAlert?.(
              '점검 · 실사 시작 안내',
              hasAnyMissing
                ? `현재 응답자에게 열 언어에 빈 칸이 남아 있어 점검 화면에서 오류(${I18N_ERROR_CODES.E_I18N_MISSING})로 실사 시작을 막습니다.`
                : '모든 언어 번역이 완료되어 점검 · 실사 시작 조건을 통과했습니다.'
            )
          }
        />

        {/* ④ 거르기 바 (상태 · 구분 · 찾기 · 7가지 점 범례 · [용어집 · 번역 규칙]) */}
        <div id="i18n-filter-toolbar" className="i18n-filter-bar">
          <Filter size={15} style={{ color: 'var(--ds-text-sub)' }} />

          <DropDownList
            id="select-i18n-filter-status"
            className="i18n-kendo-dropdown"
            style={{ width: '150px' }}
            data={STATUS_FILTERS.map((st) => ({
              value: st,
              text: st === '전체' ? '상태: 전체' : st,
            }))}
            textField="text"
            dataItemKey="value"
            value={{
              value: statusFilter,
              text: statusFilter === '전체' ? '상태: 전체' : statusFilter,
            }}
            onChange={(e) => setStatusFilter(e.value?.value || '전체')}
            popupSettings={{ animate: false, className: 'i18n-kendo-popup' }}
          />

          <DropDownList
            id="select-i18n-filter-kind"
            className="i18n-kendo-dropdown"
            style={{ width: '166px' }}
            data={ROW_KIND_FILTERS.map((kd) => ({
              value: kd,
              text: kd === '전체' ? '구분: 전체' : kd,
            }))}
            textField="text"
            dataItemKey="value"
            value={{
              value: kindFilter,
              text: kindFilter === '전체' ? '구분: 전체' : kindFilter,
            }}
            onChange={(e) => setKindFilter(e.value?.value || '전체')}
            popupSettings={{ animate: false, className: 'i18n-kendo-popup' }}
          />

          <input
            id="input-i18n-filter-search"
            type="text"
            className="i18n-input"
            style={{ width: '210px' }}
            placeholder="원문 · 번역 찾기"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
          />

          {(statusFilter !== '전체' || kindFilter !== '전체' || searchKeyword.trim() !== '') && (
            <button
              id="btn-i18n-filter-clear"
              type="button"
              className="cmn-btn cmn-btn-secondary cmn-btn-sm"
              onClick={() => {
                setStatusFilter('전체');
                setKindFilter('전체');
                setSearchKeyword('');
              }}
            >
              <span>필터 초기화</span>
            </button>
          )}

          <div className="i18n-legend">
            {STATUS_LEGEND_ORDER.map((stKey) => (
              <span key={stKey}>
                <span className={`i18n-dot ${stKey}`} />
                {CELL_STATUS_LABELS[stKey]}
              </span>
            ))}
          </div>

          <span style={{ flex: 1 }} />

          <button
            id="btn-i18n-toggle-glossary"
            type="button"
            className={`cmn-btn cmn-btn-sm ${isGlossaryOpen ? 'cmn-btn-outline' : 'cmn-btn-secondary'}`}
            onClick={() => setIsGlossaryOpen((prev) => !prev)}
          >
            <BookOpen size={14} />
            <span>용어집 · 번역 규칙</span>
          </button>
        </div>

        {/* 용어집 및 번역 규칙 펼침 패널 */}
        {isGlossaryOpen && (
          <GlossaryRulesPanel
            glossary={glossary}
            onAddTerm={handleAddGlossaryTerm}
            onDeleteTerm={handleDeleteGlossaryTerm}
          />
        )}

        {/* ⑤ 왼쪽 문항 목록 + ⑥·⑦ 오른쪽 원문 옆 다국어 큰 표 */}
        <div id="i18n-main-workspace" className="i18n-workspace">
          {/* ⑤ 왼쪽 문항 네비게이션 */}
          <aside id="i18n-question-list" className="i18n-q-sidebar" aria-label="문항 목록">
            {renderSidebarQuestionButton('all', '전체', `${allRows.length}칸`, allRows)}
            {renderSidebarQuestionButton(
              '#nt',
              '안내문 · 공통',
              '시작 · 완료 · 버튼 · 경고창',
              allRows.filter((r) => r.qid === '#nt')
            )}

            {(survey.def?.blocks || []).map((block) => {
              if (!block.questions?.length) return null;
              return (
                <React.Fragment key={block.id}>
                  <div className="i18n-block-header">
                    {block.loop ? <Repeat size={13} /> : <Box size={13} />}
                    <span>{block.name}</span>
                  </div>
                  {block.questions.map((q) =>
                    renderSidebarQuestionButton(
                      q.id,
                      q.var,
                      q.short_title || (q.title?.[sourceLang] || '').slice(0, 22),
                      allRows.filter((r) => r.qid === q.id)
                    )
                  )}
                </React.Fragment>
              );
            })}
          </aside>

          {/* ⑥ 오른쪽 큰 번역 표 */}
          <section id="i18n-translation-table-panel" className="i18n-table-panel">
            <div ref={tableScrollRef} className="i18n-table-scroll">
              <table id="i18n-translation-matrix" className="i18n-matrix">
                <colgroup>
                  <col style={{ width: '124px' }} />
                  <col style={{ width: '290px' }} />
                  {visibleLangs.map((langCode) => (
                    <col key={langCode} style={{ minWidth: '270px', width: '320px' }} />
                  ))}
                </colgroup>

                <thead>
                  <tr>
                    <th>칸</th>
                    <th>
                      한국어 <small>원문</small>
                    </th>
                    {visibleLangs.map((langCode) => {
                      const meta = getLangMeta(langCode);
                      return (
                        <th key={langCode}>
                          {meta.name} <small>{meta.nativeName}</small>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody>
                  {targetLangs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        style={{
                          padding: '44px 20px',
                          textAlign: 'center',
                          color: 'var(--ds-text-sub)',
                        }}
                      >
                        위에서 번역할 언어를 고르세요.
                      </td>
                    </tr>
                  ) : visibleLangs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        style={{
                          padding: '44px 20px',
                          textAlign: 'center',
                          color: 'var(--ds-text-sub)',
                        }}
                      >
                        모든 언어가 표에서 숨겨져 있습니다. 요약 카드의 눈 아이콘을 눌러 다시 표시하세요.
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2 + visibleLangs.length}
                        style={{
                          padding: '44px 20px',
                          textAlign: 'center',
                          color: 'var(--ds-text-sub)',
                        }}
                      >
                        거르기 조건에 맞는 칸이 없습니다.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row, idx) => {
                      const prevQid = idx > 0 ? filteredRows[idx - 1].qid : null;
                      const showGroupHeader = row.qid !== prevQid;
                      const srcText = row.textMap?.[sourceLang] || '';

                      return (
                        <React.Fragment key={row.key}>
                          {showGroupHeader && (
                            <tr className="i18n-group-row">
                              <td colSpan={2 + visibleLangs.length}>
                                <b>{row.qid === '#nt' ? '안내문 · 공통 문구' : row.varName}</b>
                                {' · '}
                                <span>
                                  {row.qid === '#nt'
                                    ? '시작 · 완료 · 버튼 · 경고창 · 문구 변수'
                                    : row.groupTitle.split(' · ').slice(1).join(' · ')}
                                </span>
                              </td>
                            </tr>
                          )}

                          <tr>
                            <th className="i18n-col-slot">{row.label}</th>
                            <td className="i18n-col-source">
                              <HighlightedText text={srcText} />
                            </td>

                            {visibleLangs.map((langCode) => {
                              const langMeta = getLangMeta(langCode);
                              const cell = resolveCellView(
                                row,
                                langCode,
                                cellMetaMap,
                                glossary,
                                sourceLang
                              );
                              const cellId = `${row.key}|${langCode}`;
                              const isOpen = editingCellId === cellId;
                              const dirAttr = langMeta.rtl ? 'rtl' : undefined;
                              const maxLen = Math.max(srcText.length * 4, 2000);
                              const score = cell.meta?.score;
                              const scoreToneClass =
                                score == null
                                  ? ''
                                  : score >= 90
                                    ? 'is-ok'
                                    : score >= 80
                                      ? 'is-warn'
                                      : 'is-err';

                              if (!isOpen) {
                                return (
                                  <td
                                    key={langCode}
                                    id={`i18n-cell-${row.key}-${langCode}`}
                                    dir={dirAttr}
                                    role="button"
                                    tabIndex={0}
                                    className={`i18n-cell st-${cell.status}`}
                                    title={`${CELL_STATUS_LABELS[cell.status]} · 눌러서 고치기`}
                                    onClick={() => {
                                      setEditingCellId(cellId);
                                      setSaveIndicator('');
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setEditingCellId(cellId);
                                        setSaveIndicator('');
                                      }
                                    }}
                                  >
                                    <span
                                      className={`i18n-dot ${cell.status}`}
                                      title={CELL_STATUS_LABELS[cell.status]}
                                    />
                                    {cell.status === 'empty' ? (
                                      <span className="i18n-empty-ghost">
                                        <HighlightedText text={srcText} />
                                      </span>
                                    ) : (
                                      <span>
                                        <HighlightedText text={cell.text} />
                                      </span>
                                    )}
                                    {cell.rules.map((r) => (
                                      <span
                                        key={r.code}
                                        className={`i18n-rule-badge ${r.level === 'e' ? 'is-error' : 'is-warn'}`}
                                      >
                                        {r.label}
                                      </span>
                                    ))}
                                  </td>
                                );
                              }

                              // ⑦ 열린 인라인 편집 상자
                              return (
                                <td
                                  key={langCode}
                                  id={`i18n-cell-open-${row.key}-${langCode}`}
                                  dir={dirAttr}
                                  className={`i18n-cell is-open st-${cell.status}`}
                                >
                                  <div className="i18n-editor-head" dir="ltr">
                                    <span className={`i18n-dot ${cell.status}`} />
                                    <b>{CELL_STATUS_LABELS[cell.status]}</b>
                                    {cell.meta?.by && (
                                      <span style={{ color: 'var(--ds-text-sub)', fontSize: '11.5px' }}>
                                        {cell.meta.by}
                                        {cell.meta.at ? ` · ${cell.meta.at}` : ''}
                                      </span>
                                    )}
                                    {saveIndicator && (
                                      <span
                                        style={{
                                          fontSize: '11px',
                                          color:
                                            saveIndicator === 'saved'
                                              ? 'var(--i18n-st-ok-tx)'
                                              : 'var(--ds-text-sub)',
                                        }}
                                      >
                                        ({saveIndicator === 'saved' ? '자동 저장됨' : '저장 중…'})
                                      </span>
                                    )}
                                    <span style={{ flex: 1 }} />
                                    <button
                                      type="button"
                                      className="i18n-icon-btn"
                                      title="편집 닫기"
                                      onClick={() => setEditingCellId(null)}
                                    >
                                      <X size={15} />
                                    </button>
                                  </div>

                                  <textarea
                                    id={`textarea-i18n-${row.key}-${langCode}`}
                                    dir={dirAttr}
                                    className="i18n-textarea"
                                    style={{ width: '100%', lineHeight: 1.55, resize: 'vertical' }}
                                    rows={Math.min(
                                      6,
                                      Math.max(2, Math.ceil((cell.text || srcText).length / 36))
                                    )}
                                    maxLength={maxLen}
                                    placeholder={srcText}
                                    value={cell.text}
                                    onChange={(e) => handleEditCellText(row, langCode, e.target.value)}
                                    autoFocus
                                  />

                                  {/* 규칙 검사 배지 안내 */}
                                  {cell.rules.length > 0 && (
                                    <div
                                      dir="ltr"
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        marginTop: '6px',
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      {cell.rules.map((r) => (
                                        <span
                                          key={r.code}
                                          className={`i18n-rule-badge ${r.level === 'e' ? 'is-error' : 'is-warn'}`}
                                          style={{ marginLeft: 0 }}
                                        >
                                          {r.label}
                                        </span>
                                      ))}
                                      <span style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>
                                        문구 자리 &#123;&#123; &#125;&#125; · 서식 태그는 원문 그대로, 용어집 낱말은 용어집대로 씁니다.
                                      </span>
                                    </div>
                                  )}

                                  {/* 원문 변경됨 안내 (12장 표준 문구 & TC-26) */}
                                  {cell.status === 'stale' && (
                                    <div className="i18n-why-box" dir="ltr">
                                      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                                      <span>
                                        <b>원문 변경됨</b> · 번역한 뒤 원문이 &lsquo;
                                        {cell.meta?.src_text || ''}&rsquo;에서 바뀌었습니다.
                                      </span>
                                    </div>
                                  )}

                                  {/* 역번역 · 의미 일치 점수 · 차이 까닭 상자 */}
                                  <div className="i18n-back-box" dir="ltr">
                                    {cell.meta?.back_text != null ? (
                                      <>
                                        <div className="i18n-back-head">
                                          <RotateCcw size={13} />
                                          <span>역번역</span>
                                          <span
                                            style={{
                                              fontWeight: 400,
                                              fontSize: '11.5px',
                                              color: 'var(--ds-text-sub)',
                                            }}
                                          >
                                            번역문을 다시 한국어로 옮긴 글
                                          </span>
                                          {score != null && (
                                            <span className={`i18n-score-pill ${scoreToneClass}`}>
                                              의미 일치 {score}점
                                            </span>
                                          )}
                                        </div>
                                        <div>
                                          <HighlightedText text={cell.meta.back_text} />
                                        </div>
                                        {cell.meta?.reason ? (
                                          <div className="i18n-why-box">
                                            <AlertTriangle
                                              size={14}
                                              style={{ flexShrink: 0, marginTop: '2px' }}
                                            />
                                            <span>
                                              <b>차이 · 까닭</b> {cell.meta.reason}
                                            </span>
                                          </div>
                                        ) : (
                                          score != null && (
                                            <div
                                              style={{
                                                marginTop: '4px',
                                                fontSize: '11.5px',
                                                color: 'var(--ds-text-sub)',
                                              }}
                                            >
                                              원문과 뜻이 같습니다.
                                            </div>
                                          )
                                        )}
                                      </>
                                    ) : (
                                      <div style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
                                        {cell.status === 'empty'
                                          ? '번역하면 역번역 검사를 함께 합니다.'
                                          : '사람이 고친 칸입니다. [역번역 검사]로 뜻이 맞는지 다시 볼 수 있습니다.'}
                                      </div>
                                    )}
                                  </div>

                                  {/* 칸 하단 액션 버튼 3종 ([검증 끝] · [역번역 검사] · [다시 번역]) */}
                                  <div className="i18n-editor-actions" dir="ltr">
                                    <button
                                      id={`btn-i18n-cell-ok-${row.key}-${langCode}`}
                                      type="button"
                                      className="cmn-btn cmn-btn-outline cmn-btn-sm"
                                      disabled={cell.status === 'empty' || cell.hasRuleError}
                                      title={
                                        cell.hasRuleError
                                          ? '{{ }} · 서식 태그 오류를 먼저 고쳐 주세요'
                                          : '사람이 맞다고 확인해 검증 끝(초록 점)으로 표시합니다'
                                      }
                                      onClick={() => handleMarkCellOk(row, langCode)}
                                    >
                                      <CheckCircle2 size={14} />
                                      <span>검증 끝</span>
                                    </button>

                                    <button
                                      id={`btn-i18n-cell-bt-${row.key}-${langCode}`}
                                      type="button"
                                      className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                                      disabled={cell.status === 'empty'}
                                      onClick={() => handleRunBackCheck(row, langCode)}
                                    >
                                      <RotateCcw size={14} />
                                      <span>역번역 검사</span>
                                    </button>

                                    <button
                                      id={`btn-i18n-cell-re-${row.key}-${langCode}`}
                                      type="button"
                                      className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                                      onClick={() =>
                                        handleRequestRetranslateSingle(row, langCode, cell.status)
                                      }
                                    >
                                      <Sparkles size={14} />
                                      <span>다시 번역</span>
                                    </button>
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* 국가별 설문지 불러오기 4단계 창 */}
      <CountryQuestionnaireModal
        isOpen={isMappingModalOpen}
        targetLangs={targetLangs}
        defaultLangCode={visibleLangs[0] || targetLangs[0]}
        rows={allRows}
        cellMetaMap={cellMetaMap}
        onApplyMapping={handleApplyCountryMapping}
        onClose={() => setIsMappingModalOpen(false)}
        onShowAlert={(title, msg) => modal?.showAlert?.(title, msg)}
      />

      {/* 엑셀 올리기 결과 안내 창 */}
      <ExcelImportResultModal
        result={excelResult}
        onClose={() => setExcelResult(null)}
      />
    </PageContainer>
  );
};

export default I18nPage;
