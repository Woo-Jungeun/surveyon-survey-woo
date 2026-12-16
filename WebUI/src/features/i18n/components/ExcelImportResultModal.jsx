import React from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

/**
 * 09 7장 규칙 10 & TC-46~TC-50. 엑셀(CSV) 올리기 결과 안내 모달
 */
const ExcelImportResultModal = ({ result, onClose }) => {
  if (!result) return null;

  const {
    fileName,
    updatedCount = 0,
    unchangedCount = 0,
    ignoredEmptyCount = 0,
    unknownKeys = [],
    ruleErrorRows = [],
  } = result;

  return (
    <div id="i18n-excel-result-modal" className="i18n-modal-backdrop" role="dialog" aria-modal="true">
      <div className="i18n-modal-dialog" style={{ width: '640px' }}>
        <div className="i18n-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} style={{ color: 'var(--primary-color)' }} />
            <b style={{ fontSize: '15px' }}>엑셀 올리기 결과</b>
          </div>
          <button type="button" className="i18n-icon-btn" onClick={onClose} title="닫기">
            <X size={18} />
          </button>
        </div>

        <div className="i18n-modal-body">
          <div style={{ fontSize: '13px' }}>
            파일: <b>{fileName}</b>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '8px',
            }}
          >
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--primary-light)',
                border: '1px solid var(--primary-border)',
              }}
            >
              <div style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>바뀐 칸 (사람 고침 반영)</div>
              <b style={{ fontSize: '18px', color: 'var(--primary-color)' }}>{updatedCount}칸</b>
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--ds-bg)',
                border: '1px solid var(--ds-border)',
              }}
            >
              <div style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>모르는 키 (제외됨)</div>
              <b style={{ fontSize: '18px' }}>{unknownKeys.length}줄</b>
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--ds-bg)',
                border: '1px solid var(--ds-border)',
              }}
            >
              <div style={{ fontSize: '11.5px', color: 'var(--ds-text-sub)' }}>규칙 오류 (제외됨)</div>
              <b style={{ fontSize: '18px' }}>{ruleErrorRows.length}칸</b>
            </div>
          </div>

          <div style={{ fontSize: '12px', color: 'var(--ds-text-sub)' }}>
            변경 없음 {unchangedCount}칸 · 빈 글 무시 {ignoredEmptyCount}칸 · 원문 열 및 상태 열은 규칙에 따라 읽지 않았습니다.
          </div>

          {unknownKeys.length > 0 && (
            <div className="i18n-why-box">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <b>모르는 키 ({unknownKeys.length}줄 · E_IMPORT_KEY)</b>
                <div style={{ marginTop: '3px' }}>{unknownKeys.slice(0, 10).join(', ')}</div>
              </div>
            </div>
          )}

          {ruleErrorRows.length > 0 && (
            <div className="i18n-why-box">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <b>규칙 오류로 반영하지 않은 칸 ({ruleErrorRows.length}칸)</b>
                <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                  {ruleErrorRows.slice(0, 8).map((errItem, idx) => (
                    <li key={idx}>
                      {errItem.key} ({errItem.lang}): {errItem.reason}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>

        <div className="i18n-modal-footer">
          <button
            id="btn-i18n-excel-result-ok"
            type="button"
            className="cmn-btn cmn-btn-primary"
            onClick={onClose}
          >
            <span>확인</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExcelImportResultModal;

