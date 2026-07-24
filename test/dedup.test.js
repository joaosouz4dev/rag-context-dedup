import test from 'node:test';
import assert from 'node:assert/strict';

import { dedupContext, isSafeDuplicate, jaccard, shingles, overlapLength, stitch } from '../src/index.js';

const passage = (id, text, { docId = id, score = 1, source = id } = {}) => ({
  id,
  docId,
  text,
  score,
  source,
});

test('nivel exato: remove a copia identica e mantem a de melhor score', () => {
  const text = 'O reembolso pode ser solicitado em ate trinta dias apos a compra.';
  const { passages, stats } = dedupContext([
    passage('a', text, { score: 0.9 }),
    passage('b', text, { score: 0.5 }),
  ]);

  assert.equal(passages.length, 1);
  assert.equal(passages[0].id, 'a');
  assert.deepEqual(passages[0].sources.sort(), ['a', 'b']);
  assert.equal(stats.removedByLevel.exact, 1);
});

test('nivel exato ignora diferenca de caixa, acento e pontuacao', () => {
  const { passages } = dedupContext([
    passage('a', 'Politica de reembolso: ate trinta dias.', { score: 0.9 }),
    passage('b', 'POLITICA DE REEMBOLSO ate trinta dias', { score: 0.4 }),
  ]);

  assert.equal(passages.length, 1);
});

test('nivel quase identico: Jaccard alto funde trechos com redacao levemente diferente', () => {
  const a = 'O cliente pode pedir o reembolso do produto em ate trinta dias contados da entrega.';
  const b = 'O cliente pode pedir o reembolso do produto em ate trinta dias contados da entrega dele.';

  assert.ok(jaccard(shingles(a), shingles(b)) >= 0.85);

  const { passages } = dedupContext([
    passage('a', a, { score: 0.9 }),
    passage('b', b, { score: 0.3 }),
  ]);

  assert.equal(passages.length, 1);
  assert.equal(passages[0].id, 'a');
});

test('sobreposicao de janela: funde chunks vizinhos preservando as duas bordas', () => {
  const a = 'inicio exclusivo do primeiro chunk e o miolo comum aos dois chunks vizinhos';
  const b = 'o miolo comum aos dois chunks vizinhos e o final exclusivo do segundo chunk';

  assert.ok(overlapLength(a, b) > 0);
  const costurado = stitch(a, b);
  assert.ok(costurado.includes('inicio exclusivo'));
  assert.ok(costurado.includes('final exclusivo'));

  const { passages, stats } = dedupContext([
    passage('a', a, { docId: 'doc-1', score: 0.9 }),
    passage('b', b, { docId: 'doc-1', score: 0.8 }),
  ]);

  assert.equal(passages.length, 1);
  assert.equal(stats.removedByLevel.overlap, 1);
  assert.ok(passages[0].text.includes('inicio exclusivo'));
  assert.ok(passages[0].text.includes('final exclusivo'));
});

test('sobreposicao so vale entre chunks do mesmo documento', () => {
  const a = 'inicio exclusivo do primeiro chunk e o miolo comum aos dois chunks vizinhos';
  const b = 'o miolo comum aos dois chunks vizinhos e o final exclusivo do segundo chunk';

  const { passages } = dedupContext([
    passage('a', a, { docId: 'doc-1', score: 0.9 }),
    passage('b', b, { docId: 'doc-2', score: 0.8 }),
  ]);

  assert.equal(passages.length, 2);
});

test('guard: regra geral e excecao nao sao duplicatas mesmo com texto parecido', () => {
  const geral = 'O reembolso do produto pode ser solicitado em ate trinta dias.';
  const excecao = 'O reembolso do produto nao pode ser solicitado em ate trinta dias para item usado.';

  assert.equal(isSafeDuplicate({ text: geral }, { text: excecao }), false);

  const { passages } = dedupContext([
    passage('geral', geral, { score: 0.9 }),
    passage('excecao', excecao, { score: 0.8 }),
  ]);

  assert.equal(passages.length, 2, 'a excecao precisa sobreviver a deduplicacao');
});

test('guard: divergencia de prazo bloqueia a fusao', () => {
  const a = 'O prazo de troca do produto e de trinta dias corridos apos a entrega.';
  const b = 'O prazo de troca do produto e de sete dias corridos apos a entrega.';

  const { passages } = dedupContext([
    passage('a', a, { score: 0.9 }),
    passage('b', b, { score: 0.8 }),
  ]);

  assert.equal(passages.length, 2);
});

test('reabastecimento: o espaco liberado puxa o proximo trecho da fila', () => {
  const repetido = 'A garantia legal do produto e de noventa dias.';
  const novo = 'A assistencia tecnica autorizada fica na regiao central da cidade.';

  const { passages, stats } = dedupContext(
    [passage('a', repetido, { score: 0.9 }), passage('b', repetido, { score: 0.7 })],
    { queue: [passage('c', novo, { score: 0.6 })], targetSize: 2 },
  );

  assert.equal(stats.refilled, 1);
  assert.equal(passages.length, 2);
  assert.ok(passages.some((p) => p.id === 'c'));
});

test('relatorio registra o que foi removido e para onde foi', () => {
  const text = 'Documento de politica interna repetido no indice.';
  const { report } = dedupContext([
    passage('a', text, { score: 0.9 }),
    passage('b', text, { score: 0.2 }),
  ]);

  assert.equal(report.length, 1);
  assert.equal(report[0].level, 'exact');
  assert.equal(report[0].dropped, 'b');
  assert.equal(report[0].into, 'a');
});

test('passagens realmente distintas passam intactas', () => {
  const { passages, stats } = dedupContext([
    passage('a', 'Como emitir a segunda via do boleto no portal do cliente.', { score: 0.9 }),
    passage('b', 'Horario de atendimento da central telefonica nos feriados.', { score: 0.8 }),
    passage('c', 'Passo a passo para atualizar o endereco de entrega no cadastro.', { score: 0.7 }),
  ]);

  assert.equal(passages.length, 3);
  assert.equal(stats.inputCount, 3);
  assert.equal(stats.outputCount, 3);
});
