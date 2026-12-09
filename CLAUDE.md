# Distrital Manager — contexto do projeto

## Visão
Manager de futebol em português de Portugal, para o browser do telemóvel.
Clubes reais de toda a pirâmide portuguesa: Liga, Liga 2, Liga 3,
Campeonato de Portugal e distritais das associações de futebol.
O jogador pode pegar num clube distrital e levá-lo até à Liga.
Primeira liga incluída: I Divisão da AF Setúbal 2026/27.

Dois modos:
1. Carreira (offline): clubes reais, épocas com subidas e descidas.
2. Clube Próprio (online): o jogador cria o seu clube, joga jogos
   assíncronos contra clubes de outros jogadores, sobe em rankings
   e cria ligas privadas com amigos por código.

## Stack
- Vite + TypeScript (strict) + React
- Estado: Zustand
- Gravações locais: IndexedDB (idb-keyval)
- Testes: Vitest
- Deploy: GitHub Pages via GitHub Actions
- Online (mais tarde): Supabase (Auth, Postgres, Edge Functions)

## Arquitetura (regras obrigatórias)
- src/engine/ é TypeScript puro: sem React, sem DOM, sem window,
  sem Math.random. Tem de correr igual no browser e numa Edge
  Function do Supabase (Deno), porque os jogos online vão ser
  simulados no servidor.
- Toda a aleatoriedade usa um RNG com seed (ex.: mulberry32).
  Mesma seed + mesmos dados = mesmo resultado, sempre.
- src/data/ guarda dados em JSON validados com Zod.
- src/ui/ só tem componentes e ecrãs; nunca lógica de jogo.
- src/store/ liga a UI ao motor.
- Funções pequenas, nomes em inglês no código, textos da UI em PT-PT.

## Dados reais
- Nomes reais de clubes e de jogadores.
- Emblemas reais: ficheiros de imagem que EU coloco em
  public/emblems/<clubId>.png (ou .svg). O código nunca descarrega
  imagens da internet. Se faltar o ficheiro, mostra um emblema
  gerado (forma + cores + iniciais) como reserva.
- Plantéis reais: ficheiros JSON que EU preencho à mão em
  src/data/squads/<clubId>.json (nome, posição, idade, número).
  Os atributos são estimados pelo jogo a partir do nível da divisão
  e da posição; nunca apresentar atributos como dados reais.
- Nunca fazer scraping de zerozero.pt, FPF ou outros sites.
- Projeto amador e gratuito, sem anúncios nem compras, sem afiliação
  a clubes, ligas ou à FPF. O ecrã "Sobre" mostra este aviso e um
  contacto para clubes ou jogadores pedirem correção ou remoção do
  nome ou do emblema. Cada jogador tem a opção "anonimizar" no editor.

## UI
- Mobile first, vertical, jogável com uma mão.
- Alvos de toque com 44 px no mínimo; nada depende de hover.
- Modo escuro por defeito.
- Todos os textos visíveis em português de Portugal
  ("equipa", "golo", "plantel", "treinador", "época").

## Forma de trabalhar
- Trabalhar por partes; não implementar partes futuras.
- Antes de codificar uma parte, listar o plano em passos curtos.
- Escrever testes Vitest para todo o código do motor.
- No fim de cada parte: npm run build e npm test sem erros,
  e resumo do que foi feito e do que falta.
