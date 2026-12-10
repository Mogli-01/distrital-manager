# Formato dos dados do Distrital Manager

Todos os ficheiros são JSON validados com Zod. Os erros aparecem em português.
**Os números da pirâmide são exemplos marcados com `toConfirm` (// CONFIRMAR):**
equipas, séries, subidas, descidas e entradas nas taças mudam de época para época.

## Pirâmide — `src/data/pyramid/piramide-2026-27.json`

```json
{
  "season": "2026/27",
  "associations": [{ "id": "af-setubal", "name": "AF Setúbal", "order": 15 }],
  "divisions": [
    {
      "id": "campeonato-de-portugal", "name": "Campeonato de Portugal", "level": 4,
      "association": null, "teamCount": 56, "series": 4,
      "promotionSpots": 0,
      "promotionStage": { "type": "playoff", "name": "Fase de apuramento", "fromEachSeries": 2, "promoted": 2 },
      "relegationSpots": 6, "relegateToAssociation": true,
      "divisionAbove": "liga-3", "divisionBelow": null,
      "toConfirm": ["teamCount", "series", "promotionStage", "relegationSpots"]
    }
  ],
  "cups": [
    { "id": "taca-de-portugal", "name": "Taça de Portugal", "scope": "national",
      "entries": [{ "round": 1, "level": 5, "topPerDivision": 2 }, { "round": 4, "level": 1 }], "toConfirm": ["entries"] },
    { "id": "taca-distrital", "name": "Taça {associação}", "scope": "association", "entries": [], "toConfirm": ["name"] }
  ]
}
```

- `series`: a divisão divide-se em séries iguais (por geografia, pela `order` das associações).
- `promotionSpots` / `relegationSpots`: por série. `relegationSpots: null` usa 2.
- `promotionStage`: `group` (todos contra todos) ou `playoff` (eliminatórias); entram os `fromEachSeries` seguintes aos que sobem diretamente.
- `relegateToAssociation`: quem desce vai para a divisão de topo da sua associação.
- Taças: `entries` diz em que eliminatória entra cada nível; `topPerDivision` limita aos N clubes com mais reputação.

## Clubes — `src/data/leagues/*.json`

`{ "clubs": [ { "id", "name", "shortName" (≤14), "town", "association", "stadium", "capacity",
"colors": { "primary": "#rrggbb", "secondary": "#rrggbb" }, "reputation" (1-100), "budget",
"divisionId", "estimated": ["reputation", ...] } ] }`. As vagas sem clube real são preenchidas com clubes fictícios.

## Plantéis — `src/data/squads/<clubId>.json`

```json
[{ "name": "Nome Real", "number": 9, "position": "PL", "age": 24, "nationality": "Portugal", "anonymized": false }]
```

Posições: GR, DC, DE, DD, MDC, MC, ME, MD, MO, EE, ED, PL. Números sem repetir. Os atributos são sempre estimados pelo jogo.

## Pacotes da comunidade (Editor → Importar/Exportar)

```json
{
  "format": "distrital-manager-pacote", "version": 1,
  "scope": "division",
  "name": "AF Braga — I Divisão",
  "season": "2026/27",
  "associations": [], "divisions": [ /* divisões como acima */ ], "cups": [],
  "clubs": [ /* clubes como acima */ ],
  "squads": { "<clubId>": [ /* jogadores como acima */ ] }
}
```

- `scope`: `world` (substitui tudo), `association` ou `division` (substituem as divisões com o mesmo id e os seus clubes).
- As alterações valem para jogos novos e ficam guardadas no browser; "Repor dados originais" apaga-as.
