# Plantéis reais

Um ficheiro por clube: `src/data/squads/<clubId>.json`.
Os clubes sem ficheiro começam com um plantel gerado (22 jogadores).

## Formato

Uma lista de jogadores, só com estes campos:

```json
[
  { "name": "Nome Apelido", "number": 1, "position": "GR", "age": 27, "nationality": "Portugal" },
  { "name": "Outro Nome", "number": 9, "position": "PL", "age": 22 }
]
```

- `name`: nome do jogador.
- `number`: número da camisola (1 a 99, sem repetir no mesmo clube).
- `position`: uma de `GR`, `DC`, `DE`, `DD`, `MDC`, `MC`, `ME`, `MD`, `MO`, `EE`, `ED`, `PL`.
- `age`: idade (15 a 45).
- `nationality`: opcional; se faltar, fica `Portugal`.

Os atributos não se escrevem aqui: o jogo estima-os a partir da posição, da idade,
do nível da divisão e da reputação do clube. São sempre estimativas, não dados reais.
Se o ficheiro tiver erros, o jogo avisa e usa um plantel gerado.

## Origem dos dados atuais (2026/27)

Os 16 planteis foram recolhidos do zerozero.pt a 9/12/2026, com autorização do autor do projeto.
- Ficaram de fora os jogadores com menos de 18 anos.
- O zerozero só dá a posição geral, por isso Defesa ficou DC, Médio ficou MC e Avançado ficou PL. Corrige os laterais, extremos, etc. à mão.
- Os jogadores sem número, ou com número repetido, receberam o primeiro número livre.
- Um jogador sem idade no zerozero ficou com 24 anos (estimado).

## Nomes dos ficheiros (clubId)

| clubId | Clube |
|---|---|
| `grandolense` | CR O Grandolense |
| `montijo` | CO Montijo |
| `barreirense` | FC Barreirense |
| `alfarim` | GD Alfarim |
| `sesimbra` | GD Sesimbra |
| `seixal-1925` | Seixal Clube 1925 |
| `moitense` | UF Moitense |
| `palmelense` | Palmelense FC |
| `cova-da-piedade` | CD Cova da Piedade |
| `lagamecas` | GD Lagameças |
| `uniao-santiago` | União SC (Santiago do Cacém) |
| `charneca-caparica` | Charneca de Caparica FC |
| `amora-b` | Amora FC B |
| `vasco-da-gama-sines` | Vasco da Gama AC (Sines) |
| `comercio-industria` | UF Comércio e Indústria |
| `pescadores-costa-caparica` | GD Pescadores da Costa de Caparica |

### Posições

As posições exatas dos seniores (DD, DE, MDC, MO, EE, ED…) vêm da página de cada jogador no
zerozero.pt (18/12/2026), com a primeira posição indicada. O Sesimbra e os jogadores sem página
ficam com a posição geral do plantel.

## Juniores

`src/data/juniors.json` agrupa os sub-19 reais por `clubId`. Os dados de 2026/27
combinam os plantéis anteriores com a folha Jogadores de `Juniores_AF_Setubal_2026-27.xlsx`
(zerozero.pt, 17/12/2026). Dos 401 registos, 146 já estavam nos juniores e cinco
nos seniores do mesmo clube. Os 250 restantes foram acrescentados aos juniores.

- A correspondência usa clube, nome e posição. Os dois Rodrigo Silva dos Pescadores jogam em posições diferentes.
- Os juniores B do Amora e do Comércio e Indústria juntam-se à formação já existente em `amora-b` e `comercio-industria`.
- A idade pode ficar em branco (omitir `age`) ou ser um inteiro de 15 a 19. Quando falta, o jogo estima 16 a 18 anos e marca a idade com ≈. A nacionalidade em falta aparece como desconhecida.
- As posições gerais correspondem a GR, DC, MC e PL. Os números em falta são atribuídos pelo jogo ou no ficheiro.
- Para ocultar um nome no jogo, usar `"anonymized": true`. Para o retirar dos dados, apagar o registo.
- Fabril, Pinhalnovense, Almada 2015 e D. João I estão na II Divisão, com plantel principal gerado. O Almada 2015 e o
  D. João I não têm equipa sénior em prova em 2026/27: o lugar deles na II Divisão é inventado.
