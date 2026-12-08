import React, { useMemo } from 'react';
import { parsePartidaBlocks } from '../lib/partidaFormat';

const InlineRuns = ({ runs, strongClassName }) => (
  <>
    {runs.map((run, idx) =>
      run.bold ? (
        <strong key={idx} className={strongClassName}>
          {run.text}
        </strong>
      ) : (
        <React.Fragment key={idx}>{run.text}</React.Fragment>
      )
    )}
  </>
);

/**
 * Renderiza de forma segura (sin dangerouslySetInnerHTML) la descripción formateada de una partida:
 * - **Negritas**
 * - Listas con media línea (- / —)
 * - Listas con puntos (• / *)
 * - Listas numeradas (1. 2.)
 */
export const FormattedPartidaText = ({
  text = '',
  className = '',
  strongClassName = 'font-semibold text-white',
}) => {
  const blocks = useMemo(() => parsePartidaBlocks(text), [text]);

  if (!text) return null;

  return (
    <div className={`space-y-1 text-inherit leading-relaxed break-words ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'dash-list') {
          return (
            <ul key={idx} className="space-y-0.5 pl-4 list-none m-0">
              {block.items.map((runs, liIdx) => (
                <li key={liIdx} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-4 select-none text-amber-400/90 font-semibold"
                  >
                    —
                  </span>
                  <InlineRuns runs={runs} strongClassName={strongClassName} />
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'bullet-list') {
          return (
            <ul key={idx} className="space-y-0.5 pl-4 list-disc marker:text-amber-400/90 m-0">
              {block.items.map((runs, liIdx) => (
                <li key={liIdx}>
                  <InlineRuns runs={runs} strongClassName={strongClassName} />
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ordered-list') {
          return (
            <ol
              key={idx}
              start={block.start || 1}
              className="space-y-0.5 pl-5 list-decimal marker:text-amber-400/90 marker:font-semibold m-0"
            >
              {block.items.map((runs, liIdx) => (
                <li key={liIdx}>
                  <InlineRuns runs={runs} strongClassName={strongClassName} />
                </li>
              ))}
            </ol>
          );
        }

        const isEmptyLine =
          block.runs.length === 1 && !block.runs[0].text;
        if (isEmptyLine) {
          return <div key={idx} className="h-2" aria-hidden="true" />;
        }

        return (
          <p key={idx} className="m-0">
            <InlineRuns runs={block.runs} strongClassName={strongClassName} />
          </p>
        );
      })}
    </div>
  );
};

export default FormattedPartidaText;
