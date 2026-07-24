// Freio contra o falso positivo: trechos parecidos que DIVERGEM em
// negacao, numero, data ou condicao nao sao duplicatas, sao regra geral
// e excecao. Fundir os dois apaga justamente a excecao que muda a resposta.

const DIVERGENCE_PATTERNS = [
  // Condicao e negacao (pt/en/es)
  /\b(nao|não|exceto|salvo|desde que|apenas se|not|except|unless|only if|no|excepto|solo si)\b/gi,
  // Valores, prazos e percentuais
  /\b\d+(?:[.,]\d+)?\s*(?:dias?|meses|days?|months?|%|reais|dolares|pesos)\b/gi,
  // Datas em formato numerico
  /\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/g,
];

function extractMatches(text, pattern) {
  const found = String(text).match(pattern) || [];
  return new Set(found.map((m) => m.toLowerCase().replace(/\s+/g, ' ').trim()));
}

function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

/**
 * Retorna false quando as duas passagens divergem num marcador
 * que as torna complementares em vez de redundantes.
 */
export function isSafeDuplicate(a, b) {
  for (const pattern of DIVERGENCE_PATTERNS) {
    const inA = extractMatches(a.text, pattern);
    const inB = extractMatches(b.text, pattern);
    if (!sameSet(inA, inB)) return false;
  }
  return true;
}
