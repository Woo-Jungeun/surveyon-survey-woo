import React, { useState, useMemo } from 'react';
import { X, CheckSquare, Square } from 'lucide-react';
import { LANGUAGE_REGIONS, SURVEY_LANGUAGES } from '../i18nConstants';

/**
 * 09 3장 ① & 8-1. 언어 고르기 팝오버 (검색 · 지역 필터 · 4열 그리드 · RTL 안내)
 */
const LangPickerPopover = ({
  sourceLang = 'ko',
  selectedLangs = [],
  onToggleLang,
  onClose,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [regionIdx, setRegionIdx] = useState(0);

  const activeRegion = LANGUAGE_REGIONS[regionIdx] || '전체';
  const pickedSet = useMemo(() => new Set(selectedLangs), [selectedLangs]);

  const candidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SURVEY_LANGUAGES.filter((lang) => {
      if (lang.code === sourceLang) return false;
      if (activeRegion !== '전체' && lang.region !== activeRegion) return false;
      if (!q) return true;
      return `${lang.code} ${lang.name} ${lang.nativeName}`.toLowerCase().includes(q);
    });
  }, [sourceLang, activeRegion, searchQuery]);

  return (
    <div
      id="i18n-lang-picker-popover"
      className="i18n-picker-popover"
      role="dialog"
      aria-label="언어 고르기"
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <b style={{ fontSize: '13.5px' }}>언어 고르기</b>
        <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
          {SURVEY_LANGUAGES.length}개 · 원문 한국어 포함 · 실제 목록은 HOpen.project_countrycode 기준
        </span>
        <span style={{ flex: 1 }} />
        <button
          id="btn-i18n-picker-close-x"
          type="button"
          className="i18n-icon-btn"
          onClick={onClose}
          title="닫기"
        >
          <X size={16} />
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <input
          id="input-i18n-lang-search"
          type="text"
          className="i18n-input"
          style={{ width: '260px' }}
          placeholder="언어 이름 · 코드로 찾기 (예: 베트남, vi)"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          autoFocus
        />
        <div className="i18n-region-tabs" role="tablist" aria-label="지역 필터">
          {LANGUAGE_REGIONS.map((reg, idx) => (
            <button
              key={reg}
              id={`btn-i18n-region-${idx}`}
              type="button"
              role="tab"
              aria-selected={regionIdx === idx}
              className={`i18n-region-tab ${regionIdx === idx ? 'is-active' : ''}`}
              onClick={() => setRegionIdx(idx)}
            >
              {reg}
            </button>
          ))}
        </div>
      </div>

      <div id="i18n-lang-picker-grid" className="i18n-picker-grid">
        {candidates.length === 0 ? (
          <div style={{ padding: '14px 8px', fontSize: '12.5px', color: 'var(--ds-text-sub)', gridColumn: '1 / -1' }}>
            찾는 언어가 없습니다.
          </div>
        ) : (
          candidates.map((lang) => {
            const picked = pickedSet.has(lang.code);
            return (
              <button
                key={lang.code}
                id={`btn-i18n-pick-lang-${lang.code}`}
                type="button"
                role="checkbox"
                aria-checked={picked}
                className={`i18n-picker-item ${picked ? 'is-picked' : ''}`}
                onClick={() => onToggleLang(lang.code)}
              >
                <span style={{ color: picked ? 'var(--primary-color)' : 'var(--ds-text-sub)', marginTop: '2px' }}>
                  {picked ? <CheckSquare size={15} /> : <Square size={15} />}
                </span>
                <span style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {lang.name}
                  </b>
                  <small>
                    {lang.nativeName} · {lang.code}
                    {lang.rtl ? ' · 오른쪽부터' : ''}
                  </small>
                </span>
              </button>
            );
          })
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '4px' }}>
        <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
          고른 언어 {selectedLangs.length}개 · 고른 언어는 응답자에게 열 언어가 됩니다 (빠짐 점검 대상, D135)
        </span>
        <span style={{ flex: 1 }} />
        <button
          id="btn-i18n-picker-done"
          type="button"
          className="cmn-btn cmn-btn-primary cmn-btn-sm"
          onClick={onClose}
        >
          <span>다 골랐습니다</span>
        </button>
      </div>
    </div>
  );
};

export default LangPickerPopover;

