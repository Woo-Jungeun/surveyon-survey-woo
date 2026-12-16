import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { TRANSLATION_QUALITY_RULES } from '../i18nConstants';

/**
 * 09 3장 ④ & T7. 용어집(조직 + 설문 용어 추가/삭제) 및 번역 품질 프롬프트(tr-v1) 규칙 패널
 */
const GlossaryRulesPanel = ({ glossary = [], onAddTerm, onDeleteTerm }) => {
  const [isAdding, setIsAdding] = useState(false);
  const [srcInput, setSrcInput] = useState('');
  const [tgtInput, setTgtInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const formatTargetDisplay = (tgt) => {
    if (!tgt) return '';
    if (typeof tgt === 'string') return tgt;
    if (tgt['*']) return `${tgt['*']} (모든 언어)`;
    return Object.entries(tgt)
      .map(([lang, val]) => `${lang}: ${val}`)
      .join(' · ');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!srcInput.trim() || !tgtInput.trim()) return;
    onAddTerm({
      src: srcInput.trim(),
      tgt: { '*': tgtInput.trim() },
      note: noteInput.trim() || '설문 전용 용어',
      scope: 'survey',
    });
    setSrcInput('');
    setTgtInput('');
    setNoteInput('');
    setIsAdding(false);
  };

  return (
    <div id="i18n-glossary-panel" className="i18n-glossary-panel">
      <div style={{ flex: 1, minWidth: '300px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <b>용어집</b>
          <span style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
            번역할 때 내부 LLM에 함께 넣습니다 · 브랜드 · 제품 이름은 뜻으로 옮기지 않습니다
          </span>
          <span style={{ flex: 1 }} />
          <button
            id="btn-i18n-glossary-toggle-add"
            type="button"
            className="cmn-btn cmn-btn-outline cmn-btn-sm"
            onClick={() => setIsAdding((prev) => !prev)}
          >
            <Plus size={14} />
            <span>용어 추가</span>
          </button>
        </div>

        {isAdding && (
          <form
            id="form-i18n-glossary-add"
            onSubmit={handleSubmit}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginTop: '8px',
              flexWrap: 'wrap',
            }}
          >
            <input
              id="input-i18n-glossary-src"
              type="text"
              className="i18n-input"
              placeholder="원문 낱말 (예: 상쾌환)"
              value={srcInput}
              onChange={(e) => setSrcInput(e.target.value)}
              style={{ width: '140px' }}
              required
            />
            <input
              id="input-i18n-glossary-tgt"
              type="text"
              className="i18n-input"
              placeholder="고정 번역 표기 (예: Sangkwaehwan)"
              value={tgtInput}
              onChange={(e) => setTgtInput(e.target.value)}
              style={{ width: '190px' }}
              required
            />
            <input
              id="input-i18n-glossary-note"
              type="text"
              className="i18n-input"
              placeholder="메모 (선택)"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              style={{ width: '160px' }}
            />
            <button
              id="btn-i18n-glossary-save"
              type="submit"
              className="cmn-btn cmn-btn-primary cmn-btn-sm"
            >
              <span>추가</span>
            </button>
            <button
              type="button"
              className="cmn-btn cmn-btn-secondary cmn-btn-sm"
              onClick={() => setIsAdding(false)}
            >
              <span>취소</span>
            </button>
          </form>
        )}

        <table className="i18n-glossary-table">
          <thead>
            <tr>
              <th style={{ width: '140px' }}>원문</th>
              <th>번역 (모든 언어 · 언어별 지정)</th>
              <th style={{ width: '180px' }}>메모 · 범위</th>
              <th style={{ width: '56px' }} />
            </tr>
          </thead>
          <tbody>
            {glossary.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ color: 'var(--ds-text-sub)', padding: '10px' }}>
                  등록된 용어가 없습니다.
                </td>
              </tr>
            ) : (
              glossary.map((term) => (
                <tr key={term.id}>
                  <td>
                    <b>{term.src}</b>
                  </td>
                  <td>{formatTargetDisplay(term.tgt)}</td>
                  <td style={{ color: 'var(--ds-text-sub)' }}>
                    {term.note || '-'} ({term.scope === 'org' ? '조직 공통' : '이 설문'})
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {term.scope !== 'org' && (
                      <button
                        id={`btn-i18n-glossary-del-${term.id}`}
                        type="button"
                        className="i18n-icon-btn"
                        title="설문 용어 삭제"
                        onClick={() => onDeleteTerm(term.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="i18n-rules-col">
        <div>
          <b>번역 규칙</b>{' '}
          <span style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>
            품질 프롬프트 tr-v1 (기획서 09 §8-3)
          </span>
        </div>
        <ol>
          {TRANSLATION_QUALITY_RULES.map((ruleText, idx) => (
            <li key={idx}>{ruleText}</li>
          ))}
        </ol>
      </div>
    </div>
  );
};

export default GlossaryRulesPanel;

