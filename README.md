# Geoportal de Saneamento Rural do Distrito Federal
### Projeto PIBIC • Universidade de Brasília (UnB)

WebGIS para visualização, consulta e download de dados geoespaciais sobre o acesso à infraestrutura de saneamento básico (abastecimento de água e esgotamento sanitário) na área rural do Distrito Federal.

---

## Como iniciar

Dê um duplo clique em **`C:\PIBIC\GEOPORTAL\INICIAR_GEOPORTAL.bat`**. O servidor local sobe e o navegador abre em `http://localhost:8080`.

Pelo terminal:
```bash
python -m http.server 8080 --directory "C:\PIBIC\GEOPORTAL\webgis"
```

---

## Camadas e simbologia (iguais ao projeto QGIS)

| Camada (nome no painel) | Simbologia | Arquivo web |
| :--- | :--- | :--- |
| Limite DF | Contorno preto sólido | `dados/web/limite_df.json` |
| Dispositivos de Drenagem (OSM) | Pontos por tipo (bueiro, canal, vala, bacia) | `dados/DISPOSITIVOS_DRENAGEM_OSM.geojson` |
| Papa-Entulhos (SLU) | Ícone marrom | `dados/PAPA_ENTULHOS_SLU.geojson` |
| Poços Cadastrados (SIAGAS) | Pontos por uso da água ou qualidade | `dados/POCOS_SIAGAS.geojson` |
| Soluções individuais (estimativa) | Pontos por tipo de esgotamento ou destino do lixo | `dados/web/ocup_solucoes.json` |
| Rede de Água Zona Rural | Linha azul `#0055ff` (espessura cresce com o zoom) | `dados/web/rede_agua_clip.json` |
| Rede de Água Zona Urbana | Linha azul-clara `#38bdf8` (carrega só quando ligada) | `dados/web/rede_agua_urbana.json` |
| Rede de Esgoto Zona Rural | Linha verde `#00cc44` (espessura cresce com o zoom) | `dados/web/rede_esgoto_clip.json` |
| Rede de Esgoto Zona Urbana | Linha verde-clara `#a3e635` (carrega só quando ligada) | `dados/web/rede_esgoto_urbana.json` |
| Zona Rural | Hachura diagonal branca | `dados/web/zona_rural.json` |
| Assentamentos Rurais | Polígono amarelo ouro `#ffd700` | `dados/ASSENTAMENTOS_RURAIS.geojson` |
| Ocupações Identificadas | Pontos laranja; lotes (polígonos) a partir do zoom 15 | `dados/web/ocup_pontos.json`, `dados/web/ocup_tiles/` |
| Regiões Administrativas | Contorno cinza-escuro | `dados/web/ra.json` |
| Saneamento por RA (Censo 2022) | Coroplético por RA ou setor, zona rural e/ou urbana; área rural da RA tracejada, área urbana pontilhada | `dados/ZONA_RURAL_POR_RA.geojson`, `dados/SANEAMENTO_RURAL_RA_CENSO2022.geojson`, `dados/ZONA_URBANA_POR_RA.geojson`, `dados/web/saneamento_urbano.json` |

O **nome no painel** (`index.html`, `.layer-title`) é a fonte única: a legenda, o catálogo e os arquivos de download usam exatamente esse texto.

---

## Funcionalidades

1. **Mapas de fundo:** Satélite (Esri World Imagery, padrão) e OpenStreetMap.
2. **Filtro de zona (Todo o DF / Zona rural / Zona urbana):** botões no topo do mapa que valem para todas as camadas: pontos e polígonos são filtrados pela Zona Rural do PDOT (máscara de ~25 m), as redes rural/urbana trocam sozinhas e a camada do Censo acompanha a escolha.
3. **Painel de camadas:** ligar/desligar, zoom na camada e download. O botão *Desligar todas* apaga o mapa de uma vez; clicando de novo (*Religar*) voltam as que estavam ligadas.
3. **Ordem das camadas:** arraste a camada pela alça (⋮⋮). A camada do topo da lista fica por cima no mapa. A ordem fica salva no navegador; o botão *Ordem original* desfaz.
4. **Legenda dinâmica:** mostra só as camadas visíveis, na mesma ordem do painel.
5. **Consulta:** popups com atributos ao clicar; nome da RA ao passar o cursor e na barra inferior (com coordenadas e zoom).
6. **Download em Shapefile:** cada camada baixa um `.zip` (`.shp`, `.shx`, `.dbf`, `.prj`, `.cpg`), WGS 84 (EPSG:4326), com o nome da camada. O catálogo mostra o tamanho real de cada arquivo.
7. **Tabela de atributos:** filtro por texto e exportação para CSV.
8. **Medição:** distâncias (m/km) e áreas (ha/m²).
9. **Saneamento por RA (IBGE, Censo 2022):** indicadores de domicílios sem rede de água, sem rede de esgoto, com esgotamento inadequado e sem coleta de lixo, por RA ou por setor censitário. Caixas *Rural* e *Urbana* ligam cada zona (área rural da RA = RA ∩ Zona Rural do PDOT; área urbana = o resto da RA). O popup compara com a outra zona da mesma RA. O índice de vulnerabilidade usa a mesma escala de renda nas duas zonas. Soluções individuais por setor/RA: % com fossa séptica, fossa rudimentar, lixo queimado e água de poço. Indicadores de drenagem: % de domicílios em rua sem bueiro/boca de lobo e sem pavimentação (entorno do Censo 2022, só setores pesquisados). Tabela resumo em `dados/SANEAMENTO_RURAL_POR_RA_CENSO2022.csv`.
10. **Distância até a rede:** as Ocupações podem ser coloridas pela distância em linha reta do centro de cada lote até o trecho mais próximo da rede da CAESB (zona rural ou urbana): até 100 m (verde), 100–500 m (amarelo), 500 m–1 km (lilás), mais de 1 km (vinho). Ao escolher esse modo, as redes rural e urbana do tipo escolhido são ligadas no mapa. O popup mostra as distâncias. Os Assentamentos mostram a distância até as redes e os indicadores do setor censitário.
11. **Ranking das RAs:** gráfico com o indicador escolhido na área rural e na área urbana de cada RA (botão *Ranking* na camada de saneamento).
12. **Poços cadastrados (SIAGAS/SGB):** 1.187 poços do DF, coloridos pelo uso da água ou pela qualidade (cor e turbidez frente ao VMP da Portaria GM/MS nº 888/2021); popup com profundidade, níveis, vazão específica e análises. Gerado por `UTILITÁRIOS\censo2022\pocos_siagas.py` a partir de `DADOS (geojson)\SIAGAS_pocos_DF.csv`.
13. **Prioridades:** botão na barra superior com o ranking visual das áreas mais vulneráveis (índice de vulnerabilidade 0–100, média de % sem rede de água, % com esgoto inadequado, % sem coleta de lixo e renda invertida), por setor censitário ou por RA. Clicar num item leva ao local no mapa.
14. **Soluções individuais (estimativa):** cada ocupação recebe um tipo de esgotamento (fossa séptica, fossa rudimentar, rede, outro) ou destino do lixo (coleta, queima, outro) sorteado conforme a proporção do setor censitário no Censo 2022. **É uma estimativa ilustrativa, não um cadastro de fossas**; por isso não tem download.
15. **Papa-Entulhos (SLU):** 28 pontos de entrega voluntária de entulho e volumosos.
16. **Desempenho:** os dados do mapa ficam em `dados/web/` em versão leve (geometrias simplificadas, 5 casas decimais). As 219 mil ocupações são desenhadas em canvas como pontos e viram lotes no zoom 15, carregados por blocos. Camadas pesadas só carregam quando ligadas.
17. **Exportar mapa:** botão *Exportar* gera PNG ou PDF (A4) do mapa como está na tela, com título, legenda, escala gráfica, norte e fontes (sem bibliotecas externas).
18. **Metodologia:** botão *Metodologia* (e link na aba Sobre) com recorte, fórmulas dos indicadores, índice de vulnerabilidade, distâncias, limitações e como citar.
19. **Celular:** em telas até 640 px o painel vira uma gaveta que sobe de baixo, começa fechado e fecha ao tocar no mapa; janelas ocupam a tela toda; o DF é enquadrado inteiro.
20. **Navegação:** extensão do DF, zoom na zona rural, minha localização e tela cheia.

---

## Manutenção

- **Shapefiles de download:** ficam em `dados/shapefile/`. Para gerar de novo (após atualizar um GeoJSON ou renomear uma camada), dê duplo clique em `C:\PIBIC\GEOPORTAL\UTILITÁRIOS\GERAR_SHAPEFILES.bat`. Se renomear uma camada no painel, troque o nome também na lista `CAMADAS` de `UTILITÁRIOS\gerar_shapefiles.py`.
- **Cache do navegador:** ao editar `css/style.css` ou `js/app.js`, aumente a versão `?v=...` no `index.html`. Ao trocar algum dado, aumente `DATA_VERSION` no início de `js/app.js`.
- **Dados do Censo 2022, renda, entorno e distância às redes:** `UTILITÁRIOS\censo2022\processar_censo.py` refaz tudo (setores, área rural de cada RA, distância das ocupações às redes CAESB, tabela por RA e campos dos assentamentos). Requer `pip install numpy opencv-python`. Depois aumente `DATA_VERSION` em `js/app.js` e rode `GERAR_SHAPEFILES.bat`.
- **Dispositivos de drenagem:** `UTILITÁRIOS\drenagem_osm.py` baixa do OpenStreetMap (Overpass) bueiros/travessias, canais, valas e bacias e grava `dados/DISPOSITIVOS_DRENAGEM_OSM.geojson`; depois rode `GERAR_SHAPEFILES.bat`. Não é o cadastro da NOVACAP (pedido via LAI).
- **Rede da zona urbana:** `UTILITÁRIOS\censo2022\redes_urbanas.py` separa a parte da rede completa (REDE_AGUA/REDE_ESGOTO) que fica fora da Zona Rural e grava `REDE_AGUA_URBANA.geojson` e `REDE_ESGOTO_URBANA.geojson` em `DADOS (geojson)` (roda junto com `processar_censo.py`).
- **Dados leves do site (`dados/web/`):** `processar_censo.py` já roda `otimizar_web.py` (versão leve das camadas e blocos de lotes) e `passo5_solucoes.py` (estimativa de soluções individuais). Os GeoJSON originais ficam em `C:\PIBIC\GEOPORTAL\DADOS (geojson)` e não vão para o site.
- **Site publicado:** https://annaluizamrossetto-collab.github.io/geoportal-saneamento-rural-df/
