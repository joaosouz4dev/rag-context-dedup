# rag-context-dedup

Deduplicador de contexto para RAG. Recebe os trechos recuperados pela busca, detecta a repeticao em cascata, funde o que se sobrepoe em vez de descartar cegamente e devolve o contexto deduplicado junto de um relatorio do que foi fundido.

O problema que ele resolve: voce aumenta o top-k para garantir que a resposta esta la dentro e a qualidade nao sobe, porque dos oito trechos recuperados cinco dizem a mesma coisa. Repeticao nao e so token desperdicado, e vies: um fato que aparece cinco vezes no contexto parece mais confirmado do que o fato correto que aparece uma vez, e a resposta passa a refletir quantas vezes cada trecho foi copiado no acervo.

Artigo completo: [Deduplicacao de contexto em RAG: cortar o trecho repetido](https://joaovictorsouza.dev/blog/deduplicacao-contexto-rag-cortar-trecho-repetido)

## A cascata

Do detector mais barato para o mais caro. Cada nivel roda apenas no que sobrou do anterior.

| Nivel | Como detecta | Custo | O que faz |
| --- | --- | --- | --- |
| Exata | Hash do texto normalizado | Muito baixo | Descarta a copia, mantem a de melhor score |
| Quase identica | Shingles de 3 palavras + Jaccard | Baixo | Mantem uma, registra as fontes das outras |
| Sobreposicao de janela | Sufixo x prefixo entre chunks do mesmo doc | Baixo | Funde num trecho unico costurado |

O nivel semantico por embedding fica de fora de proposito: ele exige o seu modelo de embedding e e o que mais gera falso positivo. A interface aceita um `guard` proprio caso voce queira adicionar essa camada.

## Fundir em vez de descartar

Dois chunks vizinhos com overlap nao sao duas copias, sao um trecho maior partido no meio. Descartar um deles apaga a borda que so ele tinha. Por isso o nivel de sobreposicao costura os dois preservando as duas pontas, e a passagem que fica carrega todas as fontes que foram fundidas nela, o que mantem a citacao honesta sem gastar tres blocos do prompt com o mesmo fato.

## O freio contra o falso positivo

O erro mais caro da deduplicacao e cortar a excecao que parece copia. Dois paragrafos sobre a mesma regra, um enunciando o caso geral e o outro a excecao, sao textualmente parecidissimos e sao a informacao mais importante da consulta. O `guard` bloqueia a fusao quando os dois trechos divergem em negacao, valor, prazo ou data, porque nesse caso eles nao sao duplicatas por definicao.

## Uso

```js
import { dedupContext } from 'rag-context-dedup';

const { passages, report, stats } = dedupContext(topK, {
  jaccardThreshold: 0.85,
  queue: proximosDoRetriever, // reabastece o espaco liberado
  targetSize: topK.length,
});

console.log(stats.removedByLevel); // { exact: 1, near: 1, overlap: 1 }
```

Deduplicar sem reabastecer economiza tokens. Deduplicar reabastecendo aumenta a quantidade de informacao distinta que cabe na mesma janela, que e o objetivo real. Por isso `queue` e `targetSize`: para cada trecho removido, o proximo da fila do retriever entra no lugar.

## Rodar

```bash
npm test
```

```bash
npm run demo
```

A demo monta um top-k realista com copia exata, quase identica, chunk sobreposto e uma excecao que parece copia, e mostra a cascata reduzindo o contexto sem perder a excecao.

## Medir

A metrica errada e economia de tokens, porque ela sempre melhora: quanto mais agressivo o limiar, menos tokens, e o grafico sobe bonito enquanto a qualidade despenca. A metrica certa e a densidade de informacao unica na janela, quantos fatos distintos e relevantes o contexto carrega depois em relacao a antes, junto da taxa de falso positivo do limiar num conjunto rotulado com pares regra geral x excecao.

E um sinal de diagnostico que aponta para fora do RAG: se o relatorio mostra o mesmo par de documentos sendo fundido em toda consulta, o problema nao e de recuperacao, e de acervo, e a resposta certa nao e ajustar o limiar, e arquivar a versao antiga.

## Licenca

MIT
