// API publica do deduplicador de contexto para RAG.

import { dedupPassages } from './dedup.js';
import { isSafeDuplicate } from './guard.js';

export {
  dedupPassages as dedupPassagesRaw,
  normalize,
  hashNormalized,
  shingles,
  jaccard,
  overlapLength,
  stitch,
} from './dedup.js';
export { isSafeDuplicate } from './guard.js';

/**
 * Deduplica com o freio de divergencia ligado por padrao e, se receber
 * uma fila de reserva, reabastece o espaco liberado com os proximos
 * trechos do retriever. Deduplicar sem reabastecer economiza tokens;
 * deduplicar reabastecendo aumenta informacao distinta na mesma janela.
 *
 * @param {Array} passages trechos do top-k, com { id, docId, text, score, source }
 * @param {{ jaccardThreshold?: number, queue?: Array, targetSize?: number }} options
 */
export function dedupContext(passages, options = {}) {
  const { jaccardThreshold = 0.85, queue = [], targetSize = passages.length } = options;

  const run = (pool) => dedupPassages(pool, { jaccardThreshold, guard: isSafeDuplicate });

  let { passages: kept, report } = run(passages);

  // Reabastece enquanto houver fila e a janela nao estiver cheia.
  // O candidato novo e deduplicado contra o conjunto ja consolidado,
  // e as fontes acumuladas nas rodadas anteriores sao preservadas.
  let cursor = 0;
  while (kept.length < targetSize && cursor < queue.length) {
    const candidate = queue[cursor];
    cursor += 1;

    const round = run([...kept, { ...candidate, score: -Infinity }]);
    const bySource = new Map(kept.map((p) => [p.id, p.sources]));

    kept = round.passages.map((p) => {
      const previous = bySource.get(p.id);
      if (!previous) return p;
      const sources = [...new Set([...previous, ...p.sources])];
      return { ...p, sources };
    });

    report = [...report, ...round.report];
  }

  return {
    passages: kept,
    report,
    stats: {
      inputCount: passages.length,
      outputCount: kept.length,
      refilled: cursor,
      removedByLevel: report.reduce((acc, entry) => {
        acc[entry.level] = (acc[entry.level] || 0) + 1;
        return acc;
      }, {}),
    },
  };
}
