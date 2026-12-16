import React from 'react';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Ban } from 'lucide-react';
import { getLangMeta } from '../i18nConstants';

/**
 * 09 3장 ③ & 다국어_자동번역_보완.md 3장 그림 A. 빠짐 점검 띠 + 펼침형 빠짐 점검 표
 */
const CoverageBanner = ({
  coverageList = [],
  isOpenTable = false,
  onToggleTable,
  onQuickFilterCoverage,
  onRemoveLang,
  onGoInspection,
}) => {
  if (!coverageList.length) return null;

  const missingLangs = coverageList.filter((item) => item.emptyTotal > 0);
  const hasMissing = missingLangs.length > 0;

  // 열 클릭 시 큰 표 필터(상태 + 구분) 즉시 적용
  const renderCountButton = (lang, count, filterStatus, filterKind, isStaleCol = false) => {
    if (!count) {
      return <span style={{ color: 'var(--ds-text-sub)' }}>0</span>;
    }
    return (
      <button
        type="button"
        className={`i18n-cov-link ${isStaleCol ? 'is-stale' : ''}`}
        onClick={() => onQuickFilterCoverage(lang, filterStatus, filterKind)}
        title="누르면 해당 칸만 표에 걸러서 봅니다"
      >
        {count}
      </button>
    );
  };

  if (!hasMissing && !isOpenTable) {
    return null;
  }

  return (
    <div
      id="i18n-coverage-banner"
      className={`i18n-coverage-box ${!hasMissing ? 'is-clear' : ''}`}
    >
      <div className="i18n-coverage-bar">
        {hasMissing ? (
          <>
            <AlertCircle size={16} style={{ color: 'var(--i18n-st-diff-tx)', flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: '220px' }}>
              <b>빠짐 점검</b> ·{' '}
              {missingLangs.map((m) => getLangMeta(m.lang).name).join(', ')}에 빈 칸이 있습니다.
              응답자에게 열 언어에 빈 칸이 있으면 점검 · 실사 시작에서 막습니다 (D135).
            </div>
          </>
        ) : (
          <>
            <CheckCircle2 size={16} style={{ color: 'var(--i18n-st-ok)', flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: '220px' }}>
              <b>빠짐 점검</b> · 고른 모든 언어의 번역 칸이 빠짐없이 채워져 실사 시작이 가능합니다.
            </div>
          </>
        )}

        <button
          id="btn-i18n-go-inspection"
          type="button"
          className="cmn-btn cmn-btn-secondary cmn-btn-sm"
          onClick={onGoInspection}
        >
          <span>점검으로</span>
        </button>
        <button
          id="btn-i18n-toggle-coverage-table"
          type="button"
          className="cmn-btn cmn-btn-outline cmn-btn-sm"
          onClick={onToggleTable}
        >
          <span>표 보기</span>
          {isOpenTable ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {isOpenTable && (
        <div id="i18n-coverage-table-wrap" className="i18n-coverage-table-wrap">
          <table className="i18n-coverage-table">
            <thead>
              <tr>
                <th>언어</th>
                <th>문항</th>
                <th>보기</th>
                <th>안내문</th>
                <th>버튼 · 공통 문구</th>
                <th>문구 변수</th>
                <th>빈 칸 합계</th>
                <th>원문 변경됨</th>
                <th>실사 시작</th>
                <th>동작</th>
              </tr>
            </thead>
            <tbody>
              {coverageList.map((cov) => {
                const langMeta = getLangMeta(cov.lang);
                const rowStyle = cov.emptyTotal === 0 ? { color: 'var(--ds-text-sub)' } : undefined;
                return (
                  <tr key={cov.lang} style={rowStyle}>
                    <td>
                      <b>{langMeta.name}</b>{' '}
                      <small style={{ color: 'var(--ds-text-sub)' }}>({cov.lang})</small>
                    </td>
                    <td>{renderCountButton(cov.lang, cov.question, '빈 칸', '문항')}</td>
                    <td>{renderCountButton(cov.lang, cov.option, '빈 칸', '보기')}</td>
                    <td>{renderCountButton(cov.lang, cov.notice, '빈 칸', '안내문')}</td>
                    <td>{renderCountButton(cov.lang, cov.common, '빈 칸', '공통 문구')}</td>
                    <td>{renderCountButton(cov.lang, cov.variable, '빈 칸', '문구 변수')}</td>
                    <td>
                      {renderCountButton(cov.lang, cov.emptyTotal, '빈 칸', '전체')}
                    </td>
                    <td>
                      {renderCountButton(cov.lang, cov.staleTotal, '원문 변경됨', '전체', true)}
                    </td>
                    <td>
                      {cov.blocked ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            color: 'var(--i18n-st-err-tx)',
                            fontWeight: 700,
                          }}
                        >
                          <Ban size={13} />
                          <span>막힘</span>
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            color: 'var(--i18n-st-ok-tx)',
                            fontWeight: 700,
                          }}
                        >
                          <CheckCircle2 size={13} />
                          <span>열림</span>
                        </span>
                      )}
                    </td>
                    <td>
                      {cov.blocked && (
                        <button
                          id={`btn-i18n-cov-remove-${cov.lang}`}
                          type="button"
                          className="cmn-btn cmn-btn-secondary cmn-btn-sm"
                          onClick={() => onRemoveLang(cov.lang)}
                        >
                          <span>언어 빼기</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default CoverageBanner;

