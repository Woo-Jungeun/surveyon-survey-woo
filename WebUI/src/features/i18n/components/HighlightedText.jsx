import React from 'react';

const TOKEN_SPLIT_REGEX = /(\{\{[^}]+\}\}|\{(?:n|min|max)\})/g;

/**
 * 원문 및 번역문 내 {{q:...}}, {{var:...}}, {n}, {min}, {max} 문구 자리를 작은 칩으로 강조 렌더링 (TC-18)
 */
const HighlightedText = ({ text }) => {
  if (!text) return null;
  const lines = String(text).split('\n');

  return (
    <>
      {lines.map((line, lineIdx) => {
        const parts = line.split(TOKEN_SPLIT_REGEX);
        return (
          <React.Fragment key={lineIdx}>
            {lineIdx > 0 && <br />}
            {parts.map((part, partIdx) => {
              if (!part) return null;
              if (/^(\{\{[^}]+\}\}|\{(?:n|min|max)\})$/.test(part)) {
                return (
                  <span key={partIdx} className="i18n-placeholder-chip">
                    {part}
                  </span>
                );
              }
              return <React.Fragment key={partIdx}>{part}</React.Fragment>;
            })}
          </React.Fragment>
        );
      })}
    </>
  );
};

export default HighlightedText;

