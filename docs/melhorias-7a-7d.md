# Melhorias antes do online (Partes 7A a 7D)

Estas quatro partes melhoram um jogo que já existe, por isso cada prompt começa com uma análise do código atual antes de mudar alguma coisa. Faz por esta ordem: o motor primeiro, porque o visual 2D e a imersão usam os eventos que ele produz.

* Antes de cada parte: cria um branch no Git (por exemplo, `melhorias-7a`). Se algo correr mal, voltas atrás sem perder nada.
* Gravações antigas: todas as partes mudam o GameState. Exige migrações, para que os saves que já tens continuem a abrir.
* Problemas que já notaste: escreve-os no sítio "[PROBLEMAS QUE NOTEI]" de cada prompt. É o que mais ajuda o Claude Code a acertar.

## Parte 7A — Motor e realismo

O objetivo é que cada jogo pareça um jogo distrital a sério, com adversários que reagem ao resultado e a bola com uma posição no campo. Essa posição é o que a Parte 7B precisa para desenhar o jogo em 2D.

```text
Lê o CLAUDE.md. Vamos fazer a PARTE 7A: melhorar o motor.
O jogo já existe. Primeiro analisa src/engine/ e diz-me em 10 linhas
os pontos fracos que encontras. Só depois propõe o plano.
Problemas que eu já notei: [PROBLEMAS QUE NOTEI]

1. Posição da bola e dos jogadores: o campo passa a ter zonas
   (grelha de 6 x 4). Cada evento guarda a zona da bola e as
   posições aproximadas dos 22 jogadores (x, y de 0 a 100).
   Isto é só dados; o desenho vem na Parte 7B.

2. Jogadas em cadeia: a posse avança por zonas com passes, dribles,
   cruzamentos e perdas de bola, em vez de saltar logo para o remate.
   Usa os atributos certos em cada ação (passe, drible, desarme,
   posicionamento). Golos com tipos diferentes: jogada, contra-ataque,
   bola parada, cabeça, penalti, autogolo.

3. IA do treinador adversário: muda a mentalidade quando está a
   perder ou a ganhar, faz substituições por cansaço, cartões e
   resultado, e escolhe a formação conforme o plantel e o rival.

4. Contexto do jogo:
   - Árbitro com rigor (mais ou menos cartões).
   - Clima e campo: chuva e relvado sintético ou pelado mudam o
     ritmo e os erros. Cada estádio tem tipo de piso.
   - Dérbis e jogos grandes: mais tensão, mais faltas e cartões.
   - Fator casa ligado à assistência.

5. Momentos individuais: cada jogador tem forma recente (últimos 5
   jogos) que mexe ligeiramente no rendimento; craques decidem mais
   jogos apertados.

6. Estatísticas novas: golos esperados (xG) por remate, mapa de
   remates por zona, passes certos, duelos ganhos.

7. Calibração: volta a correr os testes da Parte 2 e ajusta os pesos
   até passarem. Junta métricas de distrital: entre 2,7 e 3,2 golos
   por jogo, mais erros e menos posse dominante do que na Liga.
   O determinismo (mesma seed = mesmo jogo) tem de continuar.

8. Desempenho: simular uma jornada inteira em menos de 1 segundo
   num telemóvel médio. Mede antes e depois.

Feito quando: os testes de calibração passam, os adversários mudam
de tática a meio do jogo e cada evento traz a posição da bola.
```

## Parte 7B — Visual e UX

A maior melhoria visual é ver o jogo num campo 2D visto de cima, com bolinhas, em vez de ler só comentários. Esta parte trata disso e de afinar o resto da interface.

```text
Lê o CLAUDE.md. Vamos fazer a PARTE 7B: visual e UX.
Primeiro abre a app num viewport de 390x844 (Playwright), tira
capturas de cada ecrã e lista os 10 maiores problemas de UX.
Problemas que eu já notei: [PROBLEMAS QUE NOTEI]

1. Jogo em 2D (ecrã do jogo ao vivo):
   - Campo visto de cima em Canvas, com linhas certas e 22 bolinhas
     com as cores dos equipamentos e o número.
   - Usa as posições dos eventos da Parte 7A e interpola o movimento
     entre eventos para ficar fluido (60 fps, sem lag no telemóvel).
   - Bola com rasto, animação de golo, flash de cartão.
   - Modos: só lances importantes, jogo completo, só texto.
   - Comentários por baixo do campo e marcador fixo em cima.

2. Design visual consistente:
   - Tokens de design (cores, espaçamentos, raios, tipografia) num
     só ficheiro, e todos os ecrãs passam a usá-los.
   - Cores do clube do jogador como cor de destaque da app.
   - Emblemas em todo o lado (classificação, calendário, resultados).

3. Gráficos simples (SVG, sem bibliotecas pesadas):
   - Evolução do lugar na tabela ao longo da época.
   - Radar de atributos na ficha do jogador.
   - Mapa de remates e xG no fim do jogo.

4. Animações e feedback: transições curtas entre ecrãs, estados
   de carregamento, vibração opcional nos golos, sons opcionais
   (apito, golo, multidão), tudo desligado se o telemóvel pedir
   "reduzir movimento".

5. UX:
   - Botão "Continuar" sempre visível e que avisa o que falta
     (ex.: onze inválido, jogador castigado no onze).
   - Gestos: deslizar para mudar de separador e voltar atrás.
   - Pesquisa e filtros no plantel e no mercado.
   - Estados vazios com explicação e ação (nunca ecrãs em branco).

6. Verificação: no fim, novas capturas dos mesmos ecrãs lado a lado
   com as antigas, e confirmação de que o jogo 2D corre a 60 fps.

Feito quando: consigo ver um jogo inteiro em 2D no telemóvel sem
engasgos, e todos os ecrãs usam o mesmo estilo.
```

## Parte 7C — Imersão

Nos distritais o que conta é a terra, os dérbis e os adeptos. Esta parte põe isso no jogo, com regras simples e textos variados para não ficar repetitivo.

```text
Lê o CLAUDE.md. Vamos fazer a PARTE 7C: imersão.
Primeiro analisa como funcionam hoje as notícias e a caixa de
mensagens, e propõe o plano.
Problemas que eu já notei: [PROBLEMAS QUE NOTEI]

1. Rivalidades: ficheiro src/data/rivalries.json com pares de clubes
   e intensidade (1-3), por proximidade geográfica. Exemplos para
   eu confirmar: Grandolense vs União SC e vs Vasco da Gama (litoral
   alentejano), os clubes da Caparica entre si, Barreirense vs
   Moitense. Em dérbis: mais assistência, mais tensão e mais moral
   em jogo (ganhar ou perder pesa a dobrar).

2. Adeptos: humor dos adeptos (0-100) que reage a resultados, dérbis,
   vendas de jogadores queridos e preço dos bilhetes. Mexe na
   assistência, nas receitas e na confiança da direção. Mostra um
   termómetro no ecrã Clube.

3. Imprensa local: notícias geradas por eventos (séries de vitórias,
   goleadas, dérbis, reviravoltas, jogador em grande forma, crise),
   com títulos de jornal regional e várias frases por tipo. Antes de
   jogos grandes, conferência de imprensa com 3 perguntas e 3
   respostas cada (calmo, confiante, provocador) que mexem na moral
   do plantel e na relação com o rival.

4. História do clube: hall da fama, recordes (maior vitória,
   melhor marcador de sempre, mais jogos), títulos por época e uma
   linha do tempo das tuas épocas no clube.

5. Momentos especiais: prémios de fim de época da liga (melhor
   jogador, melhor jovem, melhor marcador, equipa do ano), festa de
   subida com ecrã próprio, e jogador da formação que se estreia.

6. Ambiente no jogo: barulho da multidão que sobe nos golos e nos
   dérbis, comentários que falam da rivalidade e da assistência.

7. Testes: o humor dos adeptos e as notícias são determinísticos com
   a mesma seed; nenhuma notícia se repete duas jornadas seguidas.

Feito quando: um dérbi parece diferente de um jogo normal e, ao fim
de uma época, o clube tem história e recordes para ver.
```

## Parte 7D — Carreira do treinador

O treinador passa a ser uma personagem com percurso próprio: sobe de clube em clube, ganha reputação e desbloqueia conquistas. É também a melhor ponte para o online, porque o perfil e as conquistas passam diretamente para a Parte 8.

```text
Lê o CLAUDE.md. Vamos fazer a PARTE 7D: carreira do treinador.
Primeiro analisa como estão hoje o perfil do treinador, a direção
e os despedimentos, e propõe o plano.
Problemas que eu já notei: [PROBLEMAS QUE NOTEI]

1. Perfil do treinador: nome, idade, nacionalidade, estilo preferido
   (ofensivo, equilibrado, defensivo) e atributos de treinador de
   1 a 20: tática, motivação, gestão de jovens, disciplina,
   negociação. Melhoram lentamente com experiência.

2. Reputação (0-100): sobe com títulos, subidas e superar
   objetivos; desce com despedimentos e descidas. Define que
   clubes te fazem propostas (um treinador distrital não recebe
   propostas da Liga).

3. Licenças de treinador (níveis inspirados nos UEFA C, B, A e Pro,
   com nomes genéricos no jogo): cada divisão exige um nível mínimo.
   Tirar uma licença custa dinheiro e algumas semanas, nas quais
   o adjunto orienta parte dos treinos.

4. Mercado de treinadores: clubes despedem e contratam treinadores
   da IA durante a época; recebes propostas por email com salário,
   objetivos e duração; podes recusar, aceitar ou negociar. Podes
   demitir-te. Ao mudar de clube a carreira continua com o histórico.

5. Equipa técnica: contratar adjunto, treinador de GR, preparador
   físico e observador, com atributos e salário. Afetam treino,
   lesões, relatórios e evolução.

6. Conquistas (cerca de 40): ex.: "Subir com o clube da terra",
   "Invicto numa época", "Do distrital à Liga", "Ganhar 5 dérbis
   seguidos", "Lançar 10 jovens da formação". Ecrã com as
   desbloqueadas, as que faltam e a percentagem.

7. Ecrã Carreira: histórico de clubes, jogos, vitórias, títulos,
   reputação ao longo do tempo (gráfico) e conquistas.
   Guarda o perfil num formato que a Parte 8 possa enviar para o
   servidor sem mudanças.

8. Testes: ao longo de 15 épocas simuladas, a reputação e as
   propostas fazem sentido (sem saltos do distrital para a Liga
   numa só época) e os saves antigos continuam a abrir.

Feito quando: consigo ser despedido, receber uma proposta de outro
clube, mudar e continuar a carreira com o histórico e as conquistas.
```
