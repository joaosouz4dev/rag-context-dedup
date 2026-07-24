// Demonstracao: um top-k realista, cheio de repeticao, passando pela cascata.

import { dedupContext } from '../src/index.js';

const topK = [
  {
    id: 'p1',
    docId: 'manual',
    score: 0.94,
    source: 'manual-do-cliente.pdf',
    text: 'O reembolso pode ser solicitado em ate trinta dias contados a partir da data de entrega do produto.',
  },
  {
    id: 'p2',
    docId: 'faq',
    score: 0.91,
    source: 'faq-site.md',
    // Copia exata do p1, veio de outro documento.
    text: 'O reembolso pode ser solicitado em ate trinta dias contados a partir da data de entrega do produto.',
  },
  {
    id: 'p3',
    docId: 'treinamento',
    score: 0.88,
    source: 'email-treinamento.txt',
    // Quase identico: mesma informacao, redacao levemente diferente.
    text: 'O reembolso pode ser solicitado em ate trinta dias contados a partir da data de entrega do produto ao cliente.',
  },
  {
    id: 'p4',
    docId: 'manual',
    score: 0.82,
    source: 'manual-do-cliente.pdf',
    // Chunk vizinho do p1 no mesmo documento: compartilha o miolo.
    text: 'a partir da data de entrega do produto o cliente deve anexar a nota fiscal e o comprovante de pagamento.',
  },
  {
    id: 'p5',
    docId: 'politica',
    score: 0.79,
    source: 'politica-comercial.pdf',
    // Parece copia, mas e a EXCECAO. O guard precisa preservar.
    text: 'O reembolso nao pode ser solicitado em ate trinta dias quando o produto foi usado fora da embalagem.',
  },
];

const fila = [
  {
    id: 'p6',
    docId: 'logistica',
    score: 0.61,
    source: 'guia-logistica.md',
    text: 'A coleta reversa do produto e agendada em ate dois dias uteis apos a aprovacao do pedido.',
  },
];

const { passages, report, stats } = dedupContext(topK, {
  queue: fila,
  targetSize: topK.length,
});

console.log('Entrada:', stats.inputCount, 'trechos');
console.log('Saida:', stats.outputCount, 'trechos distintos');
console.log('Reabastecidos da fila:', stats.refilled);
console.log('Removidos por nivel:', stats.removedByLevel);
console.log('');

for (const entry of report) {
  const acao = entry.level === 'overlap' ? 'fundido' : 'removido';
  console.log(`  [${entry.level}] ${entry.dropped || entry.merged} ${acao} em ${entry.into}`);
}

console.log('\nContexto final:');
for (const p of passages) {
  console.log(`  - ${p.id} (fontes: ${p.sources.join(', ')})`);
  console.log(`    ${p.text}`);
}

console.log('\nA excecao (p5) sobreviveu:', passages.some((p) => p.id === 'p5'));
