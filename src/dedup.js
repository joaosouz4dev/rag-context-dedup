// Deduplicacao de contexto em cascata: do detector mais barato para o mais caro.
// Cada nivel roda apenas no que sobrou do nivel anterior.

import { createHash } from 'node:crypto';

/**
 * Normaliza o texto para comparacao: minusculas, espacos colapsados,
 * pontuacao de borda removida. Nao altera o texto original da passagem.
 */
export function normalize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashNormalized(text) {
  return createHash('sha1').update(normalize(text)).digest('hex');
}

/**
 * Quebra o texto normalizado em shingles (n-gramas de palavras).
 * Shingles de 3 palavras capturam bem a redacao sem serem sensiveis demais.
 */
export function shingles(text, size = 3) {
  const words = normalize(text).split(' ').filter(Boolean);
  if (words.length < size) return new Set(words.length ? [words.join(' ')] : []);

  const set = new Set();
  for (let i = 0; i <= words.length - size; i += 1) {
    set.add(words.slice(i, i + size).join(' '));
  }
  return set;
}

export function jaccard(a, b) {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Mede o maior sufixo de `a` que e prefixo de `b`, em palavras.
 * E o caso da janela deslizante: dois chunks vizinhos do mesmo documento
 * compartilham um miolo por construcao.
 */
export function overlapLength(a, b, minWords = 5) {
  const left = normalize(a).split(' ').filter(Boolean);
  const right = normalize(b).split(' ').filter(Boolean);
  const max = Math.min(left.length, right.length);

  for (let size = max; size >= minWords; size -= 1) {
    const suffix = left.slice(left.length - size).join(' ');
    const prefix = right.slice(0, size).join(' ');
    if (suffix === prefix) return size;
  }
  return 0;
}

/**
 * Costura dois trechos sobrepostos preservando as duas bordas.
 * Fundir e melhor do que descartar: descartar apagaria a borda
 * que so um dos dois chunks tinha.
 */
export function stitch(a, b) {
  const size = overlapLength(a, b);
  if (size === 0) return `${a}\n${b}`;

  const rightWords = b.split(/\s+/);
  return `${a} ${rightWords.slice(size).join(' ')}`.replace(/\s+/g, ' ').trim();
}

/**
 * Cascata de deduplicacao.
 *
 * @param {Array<{id: string, docId: string, text: string, score: number, source: string}>} passages
 * @param {{ jaccardThreshold?: number, guard?: (a, b) => boolean }} options
 * @returns {{ passages: Array, report: Array }}
 */
export function dedupPassages(passages, options = {}) {
  const { jaccardThreshold = 0.85, guard = () => true } = options;

  const merged = [];
  const report = [];

  // A passagem que fica e sempre a de melhor score, e as demais viram
  // fontes adicionais dela, nao lixo silencioso.
  const ordered = [...passages].sort((a, b) => b.score - a.score);

  for (const candidate of ordered) {
    // Nivel 1: exata. Hash do texto normalizado, custo quase zero.
    const key = hashNormalized(candidate.text);
    const exact = merged.find((p) => p.hash === key);
    if (exact) {
      exact.sources.push(candidate.source);
      report.push({ level: 'exact', dropped: candidate.id, into: exact.id });
      continue;
    }

    // Nivel 2: quase identica. Shingles + Jaccard, ainda barato.
    const candidateShingles = shingles(candidate.text);
    const near = merged.find(
      (p) => jaccard(p.shingles, candidateShingles) >= jaccardThreshold && guard(p, candidate),
    );
    if (near) {
      near.sources.push(candidate.source);
      report.push({ level: 'near', dropped: candidate.id, into: near.id });
      continue;
    }

    // Nivel 3: sobreposicao de janela. So entre chunks do MESMO documento,
    // e o tratamento e fundir (costurar bordas), nao descartar.
    const neighbor = merged.find(
      (p) =>
        p.docId === candidate.docId &&
        overlapLength(p.text, candidate.text) > 0 &&
        guard(p, candidate),
    );
    if (neighbor) {
      neighbor.text = stitch(neighbor.text, candidate.text);
      neighbor.shingles = shingles(neighbor.text);
      neighbor.hash = hashNormalized(neighbor.text);
      neighbor.sources.push(candidate.source);
      report.push({ level: 'overlap', merged: candidate.id, into: neighbor.id });
      continue;
    }

    merged.push({
      ...candidate,
      hash: key,
      shingles: candidateShingles,
      sources: [candidate.source],
    });
  }

  // O consumidor nao precisa dos shingles nem do hash internos.
  const clean = merged.map(({ shingles: _s, hash: _h, ...rest }) => rest);
  return { passages: clean, report };
}
