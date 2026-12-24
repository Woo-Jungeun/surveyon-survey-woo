import React, { useState, useMemo, useRef } from 'react';
import { DropDownList } from '@progress/kendo-react-dropdowns';
import { Upload, X, FileText, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { getLangMeta } from '../i18nConstants';
import { buildMockQuestionnaireMappingCandidates } from '../i18nMockData';
import HighlightedText from './HighlightedText';

/**
 * 다국어_자동번역_보완.md 3장 그림 B & 09 T5.
 * 국가별 설문지 불러오기 4단계 창 (① 언어 · 설문지 → ② 인식 → ③ 매핑 검토 → ④ 겹침 확인 및 넣기)
 */
const CountryQuestionnaireModal = ({
  isOpen,
  targetLangs = [],
  defaultLangCode,
  rows = [],
  cellMetaMap = {},
  onApplyMapping,
  onClose,
  onShowAlert,
}) => {
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(1);
  const [selectedLang, setSelectedLang] = useState(defaultLangCode || targetLangs[0] || 'en');
  const [selectedFile, setSelectedFile] = useState(null);
  const [progressPage, setProgressPage] = useState(0);
  const [candidates, setCandidates] = useState([]);
  const [badgeFilter, setBadgeFilter] = useState('all'); // 'all' | 'matched' | 'low' | 'source_only' | 'doc_only'
  const [onlyReviewNeeded, setOnlyReviewNeeded] = useState(false);
  const [autoFillRestPending, setAutoFillRestPending] = useState(false);
  const [pickingRowForDocOnlyId, setPickingRowForDocOnlyId] = useState(null);

  const langMeta = getLangMeta(selectedLang);
  const langDropdownItems = useMemo(
    () =>
      targetLangs.map((code) => {
        const m = getLangMeta(code);
        return { value: code, text: `${m.name} (${code})` };
      }),
    [targetLangs]
  );

  const handleFileChange = (file) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.pdf')) {
      onShowAlert?.('알림', '워드(.docx) 또는 PDF(.pdf) 형식의 설문지 파일만 올릴 수 있습니다.');
      return;
    }
    if (/\.(exe|bat|cmd|ps1|sh|aspx|asp|jsp|php|js|vbs|msi)\.(docx|pdf)$/i.test(lower)) {
      onShowAlert?.('알림', '실행 스크립트 이중 확장자가 포함된 의심 파일은 올릴 수 없습니다.');
      return;
    }
    if (file.size === 0) {
      onShowAlert?.('알림', '비어 있는(0 byte) 파일은 올릴 수 없습니다.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      onShowAlert?.('알림', '설문지 파일 크기는 20MB 이하만 올릴 수 있습니다.');
      return;
    }
    setSelectedFile({ name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)) });
  };

  const handleSelectDemoSample = () => {
    setSelectedFile({
      name: `2026_Hangover_Survey_${selectedLang.toUpperCase()}_Final.docx`,
      sizeKb: 428,
      isDemoSample: true,
    });
  };

  // ② 인식 단계 진행 시뮬레이션 (// MOCK(제작(자동) A-24 · A-23))
  const startRecognition = () => {
    if (!selectedFile) {
      onShowAlert?.('알림', '먼저 국가별 설문지 파일(.docx · .pdf)을 선택해 주세요.');
      return;
    }
    setStep(2);
    setProgressPage(6);
    setTimeout(() => setProgressPage(16), 280);
    setTimeout(() => {
      setProgressPage(24);
      const mockList = buildMockQuestionnaireMappingCandidates(rows, selectedLang);
      setCandidates(mockList);
      setStep(3);
    }, 620);
  };

  // 요약 집계
  const summary = useMemo(() => {
    const activeMatched = candidates.filter((c) => c.matchState === 'matched' && !c.discarded);
    const byNum = activeMatched.filter((c) => c.basis === '번호').length;
    const byOrder = activeMatched.filter((c) => c.basis === '순서').length;
    const byAi = activeMatched.filter((c) => c.basis === 'AI').length;
    const byHuman = activeMatched.filter((c) => c.basis === '사람').length;
    const lowConf = activeMatched.filter((c) => c.confidence === '낮음').length;
    const sourceOnly = candidates.filter((c) => c.matchState === 'source_only').length;
    const docOnly = candidates.filter((c) => c.matchState === 'doc_only' && !c.discarded).length;
    return {
      matchedCount: activeMatched.length,
      byNum,
      byOrder,
      byAi,
      byHuman,
      lowConf,
      sourceOnly,
      docOnly,
    };
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((item) => {
      if (onlyReviewNeeded) {
        const needsReview =
          item.confidence === '낮음' ||
          item.matchState === 'source_only' ||
          item.matchState === 'doc_only';
        if (!needsReview) return false;
      }
      if (badgeFilter === 'matched') return item.matchState === 'matched' && !item.discarded;
      if (badgeFilter === 'low') return item.matchState === 'matched' && item.confidence === '낮음';
      if (badgeFilter === 'source_only') return item.matchState === 'source_only';
      if (badgeFilter === 'doc_only') return item.matchState === 'doc_only';
      return true;
    });
  }, [candidates, badgeFilter, onlyReviewNeeded]);

  // 사람 고침 · 검증 끝 칸과 겹치는 개수 계산 (TC-41)
  const overlappingHumanRows = useMemo(() => {
    const langMetaCells = cellMetaMap?.[selectedLang] || {};
    return candidates.filter((c) => {
      if (c.matchState !== 'matched' || c.discarded || !c.rowKey) return false;
      const st = langMetaCells[c.rowKey]?.status;
      return st === 'human' || st === 'ok';
    });
  }, [candidates, cellMetaMap, selectedLang]);

  const handleSwapAlternative = (candId) => {
    setCandidates((prev) =>
      prev.map((c) => {
        if (c.id !== candId) return c;
        const nextText =
          c.altTexts && c.altTexts[1] && c.recognizedText === c.altTexts[0]
            ? c.altTexts[1]
            : c.altTexts?.[0] || c.recognizedText;
        return {
          ...c,
          recognizedText: nextText,
          basis: '사람',
          confidence: '높음',
        };
      })
    );
  };

  const handleToggleSourceOnlyAuto = (candId) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === candId ? { ...c, autoFillPlanned: !c.autoFillPlanned } : c))
    );
  };

  const handleToggleDiscardDocOnly = (candId) => {
    setCandidates((prev) =>
      prev.map((c) => (c.id === candId ? { ...c, discarded: !c.discarded } : c))
    );
  };

  const handleAssignDocOnlyToRow = (candId, targetRowKey) => {
    const targetRow = rows.find((r) => r.key === targetRowKey);
    if (!targetRow) return;
    setCandidates((prev) =>
      prev
        .filter((c) => !(c.matchState === 'source_only' && c.rowKey === targetRowKey))
        .map((c) =>
          c.id === candId
            ? {
                ...c,
                rowKey: targetRow.key,
                varName: targetRow.varName,
                kindLabel: targetRow.label,
                srcKo: targetRow.textMap.ko,
                basis: '사람',
                confidence: '높음',
                matchState: 'matched',
                discarded: false,
              }
            : c
        )
    );
    setPickingRowForDocOnlyId(null);
  };

  const requestApply = (autoFillRest) => {
    setAutoFillRestPending(autoFillRest);
    if (overlappingHumanRows.length > 0) {
      setStep(4);
      return;
    }
    executeApply(true, autoFillRest);
  };

  const executeApply = (overwriteHuman, autoFillRest) => {
    const matchedItems = candidates.filter(
      (c) => c.matchState === 'matched' && !c.discarded && c.rowKey
    );
    const plannedAutoKeys = candidates
      .filter((c) => c.matchState === 'source_only' && c.autoFillPlanned && c.rowKey)
      .map((c) => c.rowKey);

    onApplyMapping({
      lang: selectedLang,
      fileName: selectedFile?.name || 'uploaded.docx',
      matchedItems,
      plannedAutoKeys,
      overwriteHuman,
      autoFillRest,
    });
  };

  const unmatchedRows = rows.filter(
    (r) => !candidates.some((c) => c.matchState === 'matched' && !c.discarded && c.rowKey === r.key)
  );
  const pickableRowItems = useMemo(
    () =>
      (unmatchedRows.length ? unmatchedRows : rows).map((r) => ({
        value: r.key,
        text: `${r.varName} · ${r.label}`,
      })),
    [unmatchedRows, rows]
  );

  if (!isOpen) return null;

  return (
    <div id="i18n-country-mapping-modal" className="i18n-modal-backdrop" role="dialog" aria-modal="true">
      <div className="i18n-modal-dialog">
        <div className="i18n-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={18} style={{ color: 'var(--primary-color)' }} />
            <b style={{ fontSize: '15px' }}>국가별 설문지 불러오기</b>
          </div>
          <button
            id="btn-i18n-map-modal-close"
            type="button"
            className="i18n-icon-btn"
            onClick={onClose}
            title="닫기"
          >
            <X size={18} />
          </button>
        </div>

        {/* 상단 4단계 표시줄 */}
        <div className="i18n-modal-steps">
          {[
            [1, '① 언어 · 설문지'],
            [2, '② 인식'],
            [3, '③ 매핑 검토'],
            [4, '④ 넣기'],
          ].map(([num, title], idx) => (
            <React.Fragment key={num}>
              {idx > 0 && <span style={{ color: 'var(--ds-text-sub)' }}>───</span>}
              <span
                className={`i18n-modal-step ${step === num ? 'is-active' : step > num ? 'is-done' : ''}`}
                onClick={() => {
                  if (num === 1 && step === 3) setStep(1);
                }}
              >
                {title}
              </span>
            </React.Fragment>
          ))}
        </div>

        {/* 단계별 본문 */}
        <div className="i18n-modal-body">
          {step === 1 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <b style={{ fontSize: '13px' }}>대상 언어</b>
                <DropDownList
                  id="select-i18n-map-lang"
                  className="i18n-kendo-dropdown"
                  style={{ width: '220px' }}
                  data={langDropdownItems}
                  textField="text"
                  dataItemKey="value"
                  value={
                    langDropdownItems.find((item) => item.value === selectedLang) ||
                    langDropdownItems[0] ||
                    null
                  }
                  onChange={(e) => {
                    if (e.value?.value) setSelectedLang(e.value.value);
                  }}
                  popupSettings={{ animate: false, className: 'i18n-kendo-popup' }}
                />
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.pdf"
                style={{ display: 'none' }}
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />

              <div
                id="dropzone-i18n-questionnaire"
                className="i18n-dropzone"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0]);
                }}
              >
                <Upload size={26} style={{ color: 'var(--primary-color)' }} />
                <b style={{ fontSize: '13.5px' }}>
                  여기에 워드(.docx) · PDF(.pdf) 파일을 놓거나 눌러서 고르세요 (20MB · 60쪽까지)
                </b>
                <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
                  설문지만 올려 주세요. 응답자 개인정보가 든 파일은 올리지 않습니다.
                </span>
                {selectedFile && (
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '5px 12px',
                      borderRadius: '999px',
                      background: 'var(--ds-surface)',
                      border: '1px solid var(--primary-border)',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: 'var(--primary-hover)',
                    }}
                  >
                    선택됨: {selectedFile.name} ({selectedFile.sizeKb} KB)
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
                  파일이 없을 때 시연 동작을 바로 확인하려면 오른쪽 샘플 설문지 버튼을 누르세요.
                </span>
                <button
                  id="btn-i18n-map-demo-file"
                  type="button"
                  className="cmn-btn cmn-btn-outline cmn-btn-sm"
                  onClick={handleSelectDemoSample}
                >
                  <span>시연용 {langMeta.name} 샘플 설문지 선택</span>
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <div style={{ padding: '40px 20px', textAlign: 'center' }}>
              <b style={{ fontSize: '14px', display: 'block', marginBottom: '12px' }}>
                설문지를 읽는 중 ({progressPage}/24쪽) → 현재 문항과 짝 짓는 중 …
              </b>
              <div
                style={{
                  width: '360px',
                  maxWidth: '100%',
                  height: '8px',
                  margin: '0 auto',
                  borderRadius: '999px',
                  background: 'var(--ds-bg)',
                  border: '1px solid var(--ds-border)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.round((progressPage / 24) * 100)}%`,
                    height: '100%',
                    background: 'var(--primary-color)',
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                {[
                  [
                    'all',
                    `전체 (${candidates.length})`,
                  ],
                  [
                    'matched',
                    `짝 지음 ${summary.matchedCount} · 번호 ${summary.byNum} · 순서 ${summary.byOrder} · AI ${summary.byAi}${summary.byHuman ? ` · 사람 ${summary.byHuman}` : ''}`,
                  ],
                  ['low', `확신 낮음 ${summary.lowConf}`],
                  ['source_only', `원문에만 ${summary.sourceOnly}`],
                  ['doc_only', `번역본에만 ${summary.docOnly}`],
                ].map(([key, text]) => (
                  <button
                    key={key}
                    id={`btn-i18n-map-filter-${key}`}
                    type="button"
                    className={`cmn-btn cmn-btn-sm ${badgeFilter === key ? 'cmn-btn-outline' : 'cmn-btn-secondary'}`}
                    onClick={() => setBadgeFilter(key)}
                  >
                    <span>{text}</span>
                  </button>
                ))}
                <span style={{ flex: 1 }} />
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '12.5px',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id="chk-i18n-map-review-only"
                    type="checkbox"
                    checked={onlyReviewNeeded}
                    onChange={(e) => setOnlyReviewNeeded(e.target.checked)}
                  />
                  <span>확인할 것만</span>
                </label>
              </div>

              <div className="i18n-coverage-table-wrap" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                <table className="i18n-coverage-table" style={{ textAlign: 'left' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '74px', textAlign: 'left' }}>변수</th>
                      <th style={{ width: '96px', textAlign: 'left' }}>구분</th>
                      <th style={{ textAlign: 'left' }}>한국어 원문</th>
                      <th style={{ textAlign: 'left' }}>번역본 (인식: {langMeta.name})</th>
                      <th style={{ width: '80px' }}>짝 근거</th>
                      <th style={{ width: '72px' }}>확신</th>
                      <th style={{ width: '150px' }}>동작</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCandidates.map((cand) => (
                      <tr
                        key={cand.id}
                        style={{
                          opacity: cand.discarded ? 0.45 : 1,
                          background:
                            cand.confidence === '낮음' ? 'var(--i18n-st-diff-bg)' : undefined,
                        }}
                      >
                        <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>
                          <b>{cand.varName}</b>
                        </td>
                        <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{cand.kindLabel}</td>
                        <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>
                          {cand.srcKo ? (
                            <HighlightedText text={cand.srcKo} />
                          ) : (
                            <span style={{ color: 'var(--ds-text-sub)' }}>(없음)</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>
                          {cand.recognizedText ? (
                            <HighlightedText text={cand.recognizedText} />
                          ) : (
                            <span style={{ color: 'var(--ds-text-sub)' }}>
                              {cand.autoFillPlanned ? '(자동번역 예정)' : '(없음)'}
                            </span>
                          )}
                        </td>
                        <td>{cand.basis}</td>
                        <td>
                          {cand.confidence ? (
                            <span
                              style={{
                                fontWeight: 700,
                                color:
                                  cand.confidence === '높음'
                                    ? 'var(--i18n-st-ok-tx)'
                                    : cand.confidence === '낮음'
                                      ? 'var(--i18n-st-err-tx)'
                                      : 'var(--i18n-st-diff-tx)',
                              }}
                            >
                              {cand.confidence}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {(cand.confidence === '낮음' || cand.confidence === '보통') &&
                            cand.matchState === 'matched' && (
                              <button
                                type="button"
                                className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                                onClick={() => handleSwapAlternative(cand.id)}
                              >
                                <span>바꾸기</span>
                              </button>
                            )}

                          {cand.matchState === 'source_only' && (
                            <button
                              type="button"
                              className={`cmn-btn cmn-btn-sm ${cand.autoFillPlanned ? 'cmn-btn-outline' : 'cmn-btn-secondary'}`}
                              onClick={() => handleToggleSourceOnlyAuto(cand.id)}
                            >
                              <span>{cand.autoFillPlanned ? '자동번역 예정 ✓' : '자동번역으로'}</span>
                            </button>
                          )}

                          {cand.matchState === 'doc_only' && (
                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', flexWrap: 'wrap' }}>
                              {pickingRowForDocOnlyId === cand.id ? (
                                <DropDownList
                                  className="i18n-kendo-dropdown"
                                  style={{ width: '170px' }}
                                  data={pickableRowItems}
                                  textField="text"
                                  dataItemKey="value"
                                  defaultItem={{ value: '', text: '원문 칸 선택...' }}
                                  onChange={(e) => {
                                    if (e.value?.value) {
                                      handleAssignDocOnlyToRow(cand.id, e.value.value);
                                    }
                                  }}
                                  popupSettings={{ animate: false, className: 'i18n-kendo-popup' }}
                                />
                              ) : (
                                <button
                                  type="button"
                                  className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                                  onClick={() => setPickingRowForDocOnlyId(cand.id)}
                                >
                                  <span>짝 고르기</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                                onClick={() => handleToggleDiscardDocOnly(cand.id)}
                              >
                                <span>{cand.discarded ? '되살리기' : '버리기'}</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  color: 'var(--ds-text-sub)',
                }}
              >
                <Info size={14} />
                <span>문구 변수(&#123;&#123;var:BRAND&#125;&#125; 등)는 잠긴 채로 맞춥니다.</span>
              </div>
            </>
          )}

          {step === 4 && (
            <div
              style={{
                padding: '18px',
                borderRadius: '10px',
                background: 'var(--i18n-st-diff-bg)',
                border: '1px solid var(--i18n-st-stale-ring)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' }}>
                <AlertTriangle size={18} style={{ color: 'var(--i18n-st-diff-tx)' }} />
                <b>
                  사람이 고쳤거나 검증 끝인 칸 {overlappingHumanRows.length}개가 설문지 번역과 겹칩니다. (TC-41)
                </b>
              </div>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--ds-text-sub)' }}>
                기존에 사람이 확인한 번역을 그대로 유지하고 나머지 빈 칸/자동 칸만 채울지, 설문지 번역본으로 모두 덮어쓸지 선택해 주세요.
              </p>
            </div>
          )}
        </div>

        {/* 하단 버튼 */}
        <div className="i18n-modal-footer">
          {step === 1 && (
            <>
              <button type="button" className="cmn-btn cmn-btn-secondary" onClick={onClose}>
                <span>취소</span>
              </button>
              <button
                id="btn-i18n-map-start-read"
                type="button"
                className="cmn-btn cmn-btn-primary"
                onClick={startRecognition}
              >
                <span>읽기 시작</span>
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <button
                id="btn-i18n-map-apply-with-autofill"
                type="button"
                className="cmn-btn cmn-btn-outline"
                disabled={summary.matchedCount === 0}
                onClick={() => requestApply(true)}
              >
                <span>자동번역으로 남은 칸 채우기</span>
              </button>
              <span style={{ flex: 1 }} />
              <button type="button" className="cmn-btn cmn-btn-secondary" onClick={onClose}>
                <span>취소</span>
              </button>
              <button
                id="btn-i18n-map-apply"
                type="button"
                className="cmn-btn cmn-btn-primary"
                disabled={summary.matchedCount === 0}
                onClick={() => requestApply(false)}
              >
                <CheckCircle2 size={15} />
                <span>번역으로 넣기 ({summary.matchedCount})</span>
              </button>
            </>
          )}

          {step === 4 && (
            <>
              <button
                type="button"
                className="cmn-btn cmn-btn-secondary"
                onClick={() => setStep(3)}
              >
                <span>취소</span>
              </button>
              <button
                id="btn-i18n-map-keep-human"
                type="button"
                className="cmn-btn cmn-btn-outline"
                onClick={() => executeApply(false, autoFillRestPending)}
              >
                <span>겹치는 칸은 두고 넣기</span>
              </button>
              <button
                id="btn-i18n-map-overwrite-human"
                type="button"
                className="cmn-btn cmn-btn-primary"
                onClick={() => executeApply(true, autoFillRestPending)}
              >
                <span>바꾸고 넣기</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CountryQuestionnaireModal;

