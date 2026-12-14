/**
 * GEOPORTAL DE SANEAMENTO RURAL - DISTRITO FEDERAL
 * Universidade de Brasília (UnB)
 * Script Principal do WebGIS - Simbologia Fiel ao QGIS & Painel Flutuante
 */

document.addEventListener('DOMContentLoaded', () => {
    // -------------------------------------------------------------------------
    // 1. MAPA & BASEMAPS (Satélite como padrão como no QGIS)
    // -------------------------------------------------------------------------
    
    const DF_CENTER = [-15.7801, -47.9292];
    const DEFAULT_ZOOM = 10;
    
    const map = L.map('map', {
        center: DF_CENTER,
        zoom: DEFAULT_ZOOM,
        minZoom: 3,
        maxZoom: 20,
        zoomControl: false,
        // no celular, passos de zoom menores para o DF caber inteiro na tela estreita
        zoomSnap: window.matchMedia('(max-width: 640px)').matches ? 0.25 : 1
    });

    // Popups: ao abrir, o mapa se desloca para não ficarem sob os botões do canto direito e do topo
    L.Popup.mergeOptions({ autoPanPaddingTopLeft: L.point(20, 70), autoPanPaddingBottomRight: L.point(80, 50) });

    // Filtro global de zona (ver seção 6l)
    let filtroZona = 'todas';
    const SO_RURAL = ['rede_agua_clip', 'rede_esgoto_clip', 'zona_rural'];
    const SO_URBANA = ['rede_agua_full', 'rede_esgoto_full'];
    const PARES_REDE = [['rede_agua_clip', 'rede_agua_full'], ['rede_esgoto_clip', 'rede_esgoto_full']];
    const FILTRAVEIS = ['papa_entulho', 'pocos', 'drenagem', 'assentamentos'];
    const MASK = { lon0: -48.32, lat0: -16.07, lon1: -47.28, lat1: -15.48, w: 4200, h: 2600, dados: null };
    let ocupZona = null;

    // Controles de Zoom personalizados no canto superior direito (embaixo do seletor de mapas de fundo)
    const btnZoomIn = document.getElementById('btn-zoom-in');
    const btnZoomOut = document.getElementById('btn-zoom-out');
    if (btnZoomIn) {
        L.DomEvent.disableClickPropagation(btnZoomIn);
        L.DomEvent.disableScrollPropagation(btnZoomIn);
        btnZoomIn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            map.zoomIn();
        });
    }
    if (btnZoomOut) {
        L.DomEvent.disableClickPropagation(btnZoomOut);
        L.DomEvent.disableScrollPropagation(btnZoomOut);
        btnZoomOut.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            map.zoomOut();
        });
    }

    // Ortofoto oficial do DF (SEDUH/IDE-DF, 2021, 50 cm) servida como ImageServer.
    // As feições cadastrais (lotes, edificações) foram restituídas sobre essa
    // base, por isso ela "encaixa" com os polígonos. O mosaico global da Esri
    // tem deslocamentos de 10-25 m no DF e não tem imagem acima do zoom 17
    // ("Map data not yet available") — por isso só é usado nas escalas pequenas.
    const OrtoIDEDF = L.TileLayer.extend({
        getTileUrl(c) {
            const ts = this.getTileSize();
            const nw = L.point(c.x * ts.x, c.y * ts.y), se = nw.add(ts);
            const crs = this._map.options.crs;
            const a = crs.project(crs.pointToLatLng(nw, c.z)), b = crs.project(crs.pointToLatLng(se, c.z));
            return 'https://www.geoservicos.ide.df.gov.br/arcgis/rest/services/Imagens/2021_50CM/ImageServer/exportImage' +
                `?bbox=${a.x},${b.y},${b.x},${a.y}&bboxSR=3857&imageSR=3857&size=${ts.x},${ts.y}&format=jpgpng&f=image`;
        }
    });
    const esriSat = () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 21, maxNativeZoom: 17,
        crossOrigin: 'anonymous',   // permite exportar o mapa em PNG/PDF
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
    });
    const ortoDF = (minZoom) => {
        const lyr = new OrtoIDEDF('', {
            minZoom, maxZoom: 21, crossOrigin: 'anonymous', keepBuffer: 1,
            attribution: 'Ortofoto 2021 (50 cm) &copy; SEDUH / IDE-DF'
        });
        // o ImageServer do GDF às vezes responde "General function failure";
        // uma nova tentativa quase sempre funciona
        lyr.on('tileerror', (e) => {
            const t = e.tile, n = (t._tent || 0) + 1;
            if (n > 3) return;
            t._tent = n;
            setTimeout(() => { t.src = e.tile.src.replace(/&tent=\d+$/, '') + '&tent=' + n; }, 400 * n);
        });
        return lyr;
    };
    const basemaps = {
        // Satélite: Esri nas escalas regionais + ortofoto do DF a partir do zoom 15
        satellite: L.layerGroup([esriSat(), ortoDF(15)]),
        orto: L.layerGroup([esriSat(), ortoDF(0)]),
        osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 21, maxNativeZoom: 19,
            crossOrigin: 'anonymous',
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        })
    };
    // layerGroup não tem bringToBack: garante que o fundo fique sob as camadas
    Object.values(basemaps).forEach(b => { if (!b.bringToBack) b.bringToBack = function () { this.eachLayer(l => l.bringToBack && l.bringToBack()); return this; }; });

    // Google / Esri Satellite ativado por padrão
    basemaps.satellite.addTo(map);
    let activeBasemap = 'satellite';

    // Seletor de mapas de fundo
    const btnBasemapToggle = document.getElementById('btn-basemap-toggle');
    const basemapGallery = document.getElementById('basemap-gallery');

    if (btnBasemapToggle && basemapGallery) {
        btnBasemapToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const isHidden = basemapGallery.style.display === 'none';
            basemapGallery.style.display = isHidden ? 'flex' : 'none';
        });

        document.addEventListener('click', () => {
            basemapGallery.style.display = 'none';
        });

        document.querySelectorAll('.basemap-card').forEach(card => {
            card.addEventListener('click', (e) => {
                e.stopPropagation();
                const key = card.getAttribute('data-basemap');
                if (key && basemaps[key] && key !== activeBasemap) {
                    map.removeLayer(basemaps[activeBasemap]);
                    basemaps[key].addTo(map);
                    basemaps[key].bringToBack();
                    
                    document.querySelectorAll('.basemap-card').forEach(c => c.classList.remove('active'));
                    card.classList.add('active');
                    activeBasemap = key;
                }
                basemapGallery.style.display = 'none';
            });
        });
    }

    // -------------------------------------------------------------------------
    // 2. ORDEM DE SOBREPOSIÇÃO DAS CAMADAS (EXATAMENTE COMO NO PRINT DO QGIS)
    //    Top -> Bottom:
    //    1. LIMITE_DF (Topo)
    //    2. REDE_AGUA_CLIP
    //    3. REDE_ESGOTO_CLIP
    //    4. ZONA_RURAL_MERGE (Hachuras)
    //    5. ASSENTAMENTOS_RURAIS (Amarelo)
    //    6. OCUPACOES_IDENTIFICADAS (Laranja)
    //    7. REGIOES_ADMINISTRATIVAS (Cinza no fundo dos vetores)
    // -------------------------------------------------------------------------
    
    // Um pane por camada. O z-index de cada pane é definido pela ordem das
    // camadas no painel (arrastar e soltar) — ver applyLayerOrder().
    const PANE_OF = {
        limite_df: 'paneLimite',
        rede_agua_clip: 'paneAgua',
        rede_esgoto_clip: 'paneEsgoto',
        zona_rural: 'paneZonaRural',
        assentamentos: 'paneAssentamentos',
        ocupacoes: 'paneOcupacoes',
        ra: 'paneRA',
        rede_agua_full: 'paneAguaFull',
        rede_esgoto_full: 'paneEsgotoFull',
        saneamento_ra: 'paneSaneamento',
        pocos: 'panePocos',
        papa_entulho: 'panePapaEntulho',
        drenagem: 'paneDrenagem',
        assent_ocup: 'paneAssentOcup'
    };
    Object.values(PANE_OF).forEach(name => map.createPane(name));

    // Pane das ferramentas (medição, localização) sempre acima das camadas
    map.createPane('paneTools');
    map.getPane('paneTools').style.zIndex = 590;

    // Todas as camadas clicáveis são desenhadas em canvas. Os canvas não recebem
    // eventos do mouse (CSS pointer-events: none); o clique é resolvido pelo
    // identificador do item 15, que procura a feição na ordem do painel (de cima
    // para baixo). Assim uma camada nunca "bloqueia" o clique nas de baixo.
    const canvasOcupacoes = L.canvas({ pane: 'paneOcupacoes', padding: 0.5 });
    const canvasAssentamentos = L.canvas({ pane: 'paneAssentamentos', padding: 0.5 });
    const canvasRA = L.canvas({ pane: 'paneRA', padding: 0.5 });
    const canvasAgua = L.canvas({ pane: 'paneAgua', padding: 0.5, tolerance: 5 });
    const canvasEsgoto = L.canvas({ pane: 'paneEsgoto', padding: 0.5, tolerance: 5 });
    const canvasAguaFull = L.canvas({ pane: 'paneAguaFull', padding: 0.5, tolerance: 5 });
    const canvasEsgotoFull = L.canvas({ pane: 'paneEsgotoFull', padding: 0.5, tolerance: 5 });
    const canvasSaneamento = L.canvas({ pane: 'paneSaneamento', padding: 0.5 });
    const canvasPocos = L.canvas({ pane: 'panePocos', padding: 0.5, tolerance: 4 });
    const canvasDrenagem = L.canvas({ pane: 'paneDrenagem', padding: 0.5, tolerance: 4 });
    const canvasAssentOcup = L.canvas({ pane: 'paneAssentOcup', padding: 0.5, tolerance: 4 });

    // -------------------------------------------------------------------------
    // 3. HACHURAS DIAGONAIS PARA A ZONA RURAL (BRANCAS/CLARAS COMO NO QGIS)
    // -------------------------------------------------------------------------
    function setupDiagonalHatchPattern() {
        if (document.getElementById('ruralDiagonalHatchPattern')) return;

        const svgDefs = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svgDefs.setAttribute('id', 'ruralDiagonalHatchPattern');
        svgDefs.setAttribute('style', 'position: absolute; width: 0; height: 0; overflow: hidden;');
        
        // Linhas diagonais brancas/claras nítidas sobre o satélite como no QGIS
        svgDefs.innerHTML = `
            <defs>
                <pattern id="diagonalHatchWhite" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45 0 0)">
                    <rect width="12" height="12" fill="rgba(255, 255, 255, 0.03)" />
                    <line x1="0" y1="0" x2="0" y2="12" stroke="#ffffff" stroke-width="1.6" stroke-opacity="0.85" />
                </pattern>
                <pattern id="diagonalHatchHover" patternUnits="userSpaceOnUse" width="12" height="12" patternTransform="rotate(45 0 0)">
                    <rect width="12" height="12" fill="rgba(255, 255, 255, 0.15)" />
                    <line x1="0" y1="0" x2="0" y2="12" stroke="#ffffff" stroke-width="2.5" stroke-opacity="1" />
                </pattern>
            </defs>
        `;
        document.body.appendChild(svgDefs);

        if (typeof L.StripePattern !== 'undefined') {
            window.ruralStripePattern = new L.StripePattern({
                angle: 45,
                weight: 1.6,
                spaceWeight: 7,
                color: '#ffffff',
                opacity: 0.85
            });
            window.ruralStripePattern.addTo(map);
        }
    }
    setupDiagonalHatchPattern();

    // -------------------------------------------------------------------------
    // 4. MAPA OFICIAL DE NOMES DE RAs NO PADRÃO SOLICITADO:
    //    "Águas Claras - RA XX", "Plano Piloto - RA I", etc.
    // -------------------------------------------------------------------------
    const raDisplayByCira = {
        1: 'Plano Piloto - RA I',
        2: 'Gama - RA II',
        3: 'Taguatinga - RA III',
        4: 'Brazlândia - RA IV',
        5: 'Sobradinho - RA V',
        6: 'Planaltina - RA VI',
        7: 'Paranoá - RA VII',
        8: 'Núcleo Bandeirante - RA VIII',
        9: 'Ceilândia - RA IX',
        10: 'Guará - RA X',
        11: 'Cruzeiro - RA XI',
        12: 'Samambaia - RA XII',
        13: 'Santa Maria - RA XIII',
        14: 'São Sebastião - RA XIV',
        15: 'Recanto das Emas - RA XV',
        16: 'Lago Sul - RA XVI',
        17: 'Riacho Fundo - RA XVII',
        18: 'Lago Norte - RA XVIII',
        19: 'Candangolândia - RA XIX',
        20: 'Águas Claras - RA XX',
        21: 'Riacho Fundo II - RA XXI',
        22: 'Sudoeste / Octogonal - RA XXII',
        23: 'Varjão - RA XXIII',
        24: 'Park Way - RA XXIV',
        25: 'SCIA / Estrutural - RA XXV',
        26: 'Sobradinho II - RA XXVI',
        27: 'Jardim Botânico - RA XXVII',
        28: 'Itapoã - RA XXVIII',
        29: 'SIA - RA XXIX',
        30: 'Vicente Pires - RA XXX',
        31: 'Fercal - RA XXXI',
        32: 'Sol Nascente / Pôr do Sol - RA XXXII',
        33: 'Arniqueira - RA XXXIII',
        34: 'Arapoanga - RA XXXIV',
        35: 'Água Quente - RA XXXV'
    };

    function getFormattedRAName(props) {
        const cira = parseInt(props.ra_cira, 10);
        if (raDisplayByCira[cira]) {
            return raDisplayByCira[cira];
        }
        const codigo = (props.ra_codigo || '').toUpperCase();
        for (const k in raDisplayByCira) {
            if (raDisplayByCira[k].endsWith(`- ${codigo}`)) {
                return raDisplayByCira[k];
            }
        }
        return `${props.ra_nome || 'Região Administrativa'} - ${props.ra_codigo || ''}`;
    }

    // -------------------------------------------------------------------------
    // 5. ESTILOS DAS CAMADAS (SIMBOLOGIA EXATA DO QGIS)
    // -------------------------------------------------------------------------
    const layerStyles = {
        // 1. Limite do DF: Contorno preto sólido no topo
        limite_df: {
            pane: 'paneLimite',
            color: '#000000',
            weight: 2.0,
            fill: false
        },
        // 2. Rede de Água: Linha azul bem fina e delicada (#0055ff)
        rede_agua_clip: {
            pane: 'paneAgua',
            color: '#0055ff',
            weight: 1.6,
            opacity: 1
        },
        rede_agua_full: {          // zona urbana
            pane: 'paneAguaFull',
            color: '#38bdf8',
            weight: 1.4,
            opacity: 0.95
        },
        // 3. Rede de Esgoto: Linha verde bem fina e delicada (#00cc44)
        rede_esgoto_clip: {
            pane: 'paneEsgoto',
            color: '#00cc44',
            weight: 1.6,
            opacity: 1
        },
        rede_esgoto_full: {        // zona urbana
            pane: 'paneEsgotoFull',
            color: '#a3e635',
            weight: 1.4,
            opacity: 0.95
        },
        // 4. Zona Rural Merge: APENAS Hachuras diagonais (sem linhas de limite tracejadas)
        zona_rural: {
            pane: 'paneZonaRural',
            stroke: false,
            color: 'transparent',
            weight: 0,
            fillColor: '#ffffff',
            fillOpacity: 0.1
        },
        // 5. Assentamentos Rurais: Amarelo Ouro (#ffd700) como no QGIS
        assentamentos: {
            pane: 'paneAssentamentos',
            color: '#ca8a04',
            weight: 1.2,
            fillColor: '#ffd700',
            fillOpacity: 0.85
        },
        // 6. Ocupações Identificadas: Laranja Puro (#ff6600) como no QGIS
        ocupacoes: {
            pane: 'paneOcupacoes',
            color: '#c2410c',
            weight: 0.6,
            fillColor: '#ff6600',
            fillOpacity: 0.85
        },
        // 7. Regiões Administrativas: Linha cinza escuro quase preta (#1f2937), sem poluição
        ra: {
            pane: 'paneRA',
            color: '#1f2937',
            weight: 1.0,
            opacity: 0.95,
            fillColor: '#64748b',
            fillOpacity: 0.12
        },
        ra_hover: {
            pane: 'paneRA',
            color: '#000000',
            weight: 2.0,
            opacity: 1,
            fillColor: '#334155',
            fillOpacity: 0.35
        }
    };

    const DATA_VERSION = '20261214f';
    const raLayerByFeature = new Map();
    const layers = {};
    const rawLayerData = {};

    // -------------------------------------------------------------------------
    // NOME DAS CAMADAS: o texto do painel "Camadas" (index.html, .layer-title)
    // é a fonte única. Legenda, catálogo e nome dos arquivos de download usam
    // exatamente esse texto. Se renomear uma camada no painel, rode de novo o
    // GERAR_SHAPEFILES.bat (com o mesmo nome em UTILITÁRIOS\gerar_shapefiles.py).
    // -------------------------------------------------------------------------
    const LAYER_ORDER = [
        'limite_df', 'drenagem', 'papa_entulho', 'pocos', 'rede_agua_clip', 'rede_agua_full', 'rede_esgoto_clip', 'rede_esgoto_full',
        'assent_ocup', 'zona_rural', 'ocupacoes', 'ra', 'saneamento_ra'
    ];

    const LAYER_INFO = {
        limite_df:        { symbol: 'symbol-limite',        desc: 'Contorno perimetral oficial do DF.' },
        rede_agua_clip:   { symbol: 'symbol-agua',          desc: 'Rede de água da CAESB dentro da Zona Rural (PDOT).' },
        rede_esgoto_clip: { symbol: 'symbol-esgoto',        desc: 'Rede de esgoto da CAESB dentro da Zona Rural (PDOT).' },
        zona_rural:       { symbol: 'symbol-hatch',         desc: 'Macrozona rural do DF (PDOT).' },
        assent_ocup:      { symbol: 'symbol-assent-ocup',   desc: 'Assentamentos e ocupações de baixa renda ou em situação de vulnerabilidade na zona rural, regulares ou não (condomínios de média e alta renda foram retirados; áreas residenciais do OpenStreetMap e aglomerados de edificações aparecem como sem classificação de renda, com a renda média do setor censitário onde estão): reforma agrária (INCRA e agrovilas do IBGE), acampamentos, núcleos rurais, povoados e lugarejos (IBGE, Censo 2022), aldeias, comunidades urbanas e ocupações irregulares (IBGE), áreas de regularização de interesse social (ARIS) e parcelamentos urbanos isolados (PDOT/SEDUH), localidades (SEDUH e OpenStreetMap) e aglomerados de edificações sem identificação oficial detectados na base de ocupações.' },
        ocupacoes:        { symbol: 'symbol-ocupacoes',     desc: 'Lotes ocupados mapeados no DF (base original) + 2.035 edificações do mapeamento da SEDUH (restituições 2016/2023) que estavam fora de qualquer lote, acrescentadas como complemento.' },
        ra:               { symbol: 'symbol-ra',            desc: 'Polígonos das 35 RAs com link para as monografias.' },
        rede_agua_full:   { symbol: 'symbol-agua-full',     desc: 'Rede de água da CAESB fora da Zona Rural (áreas urbanas). Ligada junto com a rural, mostra o DF inteiro.' },
        rede_esgoto_full: { symbol: 'symbol-esgoto-full',   desc: 'Rede de esgoto da CAESB fora da Zona Rural (áreas urbanas). Ligada junto com a rural, mostra o DF inteiro.' },
        drenagem:         { symbol: 'symbol-drenagem', desc: 'Dispositivos de drenagem mapeados no OpenStreetMap: bueiros e travessias de água sob vias, canais e valas de drenagem, bacias de detenção e de infiltração. Não é o cadastro oficial da NOVACAP (não publicado); a cobertura é parcial. © colaboradores do OpenStreetMap (ODbL).' },
        papa_entulho:     { symbol: 'symbol-papa', desc: 'Os 28 Papa-Entulhos do SLU (entrega voluntária de entulho, volumosos, poda, recicláveis e óleo de cozinha). Fonte: slu.df.gov.br/papa-entulho.' },
        pocos:            { symbol: 'symbol-pocos',         desc: 'Poços tubulares e de monitoramento cadastrados no SIAGAS (Serviço Geológico do Brasil), com uso da água, profundidade, níveis e qualidade da água.' },
        saneamento_ra:    { symbol: 'symbol-saneamento',    desc: 'Domicílios sem rede de água, sem rede de esgoto, com esgoto inadequado e sem coleta de lixo, na zona rural e/ou urbana de cada RA, por RA e por setor censitário (IBGE, Censo 2022).' }
    };

    function getLayerTitle(key) {
        const el = document.querySelector(`.layer-control-row[data-layer="${key}"] .layer-title`);
        return el ? el.textContent.trim() : key;
    }

    function getShapefileUrl(key) {
        return `dados/shapefile/${encodeURIComponent(getLayerTitle(key))}.zip`;
    }

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // -------------------------------------------------------------------------
    // ORDEM DAS CAMADAS (ARRASTAR E SOLTAR NO PAINEL)
    // A camada no topo da lista é desenhada por cima de todas as outras.
    // A ordem escolhida fica salva no navegador.
    // -------------------------------------------------------------------------
    const ORDER_STORAGE_KEY = 'geoportal_ordem_camadas_v2';

    function getPanelOrder() {
        return [...document.querySelectorAll('#tab-camadas .layer-control-row[data-layer]')]
            .map(row => row.getAttribute('data-layer'));
    }

    function applyLayerOrder() {
        const order = getPanelOrder();
        const total = order.length;
        order.forEach((key, idx) => {
            const pane = PANE_OF[key] && map.getPane(PANE_OF[key]);
            if (pane) pane.style.zIndex = 410 + (total - 1 - idx) * 10; // 410 (fundo) ... 490 (topo)
        });
        updateLegend();
    }

    function saveLayerOrder() {
        try { localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(getPanelOrder())); } catch (err) { /* sem armazenamento */ }
    }

    function restoreLayerOrder() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(ORDER_STORAGE_KEY) || 'null'); } catch (err) { saved = null; }
        if (!Array.isArray(saved)) return;
        const container = document.getElementById('layer-order-list');
        if (!container) return;
        saved.forEach(key => {
            const row = container.querySelector(`.layer-control-row[data-layer="${key}"]`);
            if (row) container.appendChild(row);
        });
        // Camadas novas (que não estavam salvas) entram logo abaixo da camada que as
        // precede na ordem original
        LAYER_ORDER.forEach((key, i) => {
            if (saved.includes(key)) return;
            const row = container.querySelector(`.layer-control-row[data-layer="${key}"]`);
            if (!row) return;
            const ant = i > 0 && container.querySelector(`.layer-control-row[data-layer="${LAYER_ORDER[i - 1]}"]`);
            if (ant) ant.after(row); else container.prepend(row);
        });
        // Migração única: a hachura da zona rural ficava por cima dos assentamentos e apagava as cores
        try {
            if (!localStorage.getItem('geoportal_migr_assent_acima')) {
                const ao = container.querySelector('.layer-control-row[data-layer="assent_ocup"]');
                const zr = container.querySelector('.layer-control-row[data-layer="zona_rural"]');
                if (ao && zr) zr.before(ao);
                localStorage.setItem('geoportal_migr_assent_acima', '1');
            }
        } catch (err) { /* sem localStorage */ }
    }

    function resetLayerOrder() {
        const container = document.getElementById('layer-order-list');
        if (!container) return;
        LAYER_ORDER.forEach(key => {
            const row = container.querySelector(`.layer-control-row[data-layer="${key}"]`);
            if (row) container.appendChild(row);
        });
        try { localStorage.removeItem(ORDER_STORAGE_KEY); } catch (err) { /* sem armazenamento */ }
        applyLayerOrder();
    }

    function setupLayerDragAndDrop() {
        const container = document.getElementById('layer-order-list');
        if (!container) return;
        let dragged = null;

        container.querySelectorAll('.layer-control-row[data-layer]').forEach(row => {
            const handle = row.querySelector('.drag-handle');
            if (!handle) return;

            // Só a alça (⋮⋮) inicia o arraste; cliques no resto da linha continuam normais
            handle.addEventListener('mousedown', () => row.setAttribute('draggable', 'true'));
            handle.addEventListener('touchstart', () => row.setAttribute('draggable', 'true'), { passive: true });
            row.addEventListener('mouseup', () => row.removeAttribute('draggable'));

            row.addEventListener('dragstart', (e) => {
                dragged = row;
                row.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
                try { e.dataTransfer.setData('text/plain', row.getAttribute('data-layer')); } catch (err) { /* IE */ }
            });

            row.addEventListener('dragend', () => {
                row.classList.remove('dragging');
                row.removeAttribute('draggable');
                container.querySelectorAll('.drop-before, .drop-after').forEach(r => r.classList.remove('drop-before', 'drop-after'));
                dragged = null;
                applyLayerOrder();
                saveLayerOrder();
            });

            row.addEventListener('dragover', (e) => {
                if (!dragged || dragged === row) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = row.getBoundingClientRect();
                const after = (e.clientY - rect.top) > rect.height / 2;
                container.querySelectorAll('.drop-before, .drop-after').forEach(r => r.classList.remove('drop-before', 'drop-after'));
                row.classList.add(after ? 'drop-after' : 'drop-before');
            });

            row.addEventListener('drop', (e) => {
                if (!dragged || dragged === row) return;
                e.preventDefault();
                const rect = row.getBoundingClientRect();
                const after = (e.clientY - rect.top) > rect.height / 2;
                container.insertBefore(dragged, after ? row.nextSibling : row);
            });
        });

        const btnReset = document.getElementById('btn-reset-order');
        if (btnReset) btnReset.addEventListener('click', resetLayerOrder);

        // Desligar todas / religar as que estavam ligadas
        const btnAll = document.getElementById('btn-toggle-all');
        let religar = null;
        const todasChk = () => [...document.querySelectorAll('.layer-control-row > .switch-toggle input[type=checkbox]')];
        function atualizarBtnAll() {
            if (!btnAll) return;
            const algumaLigada = todasChk().some(c => c.checked);
            btnAll.querySelector('i').className = algumaLigada ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
            btnAll.querySelector('span').textContent = algumaLigada ? 'Desligar todas' : 'Religar';
            btnAll.title = algumaLigada ? 'Desligar todas as camadas do mapa' : 'Religar as camadas que estavam ligadas';
        }
        if (btnAll) {
            btnAll.addEventListener('click', () => {
                const chks = todasChk();
                const ligadas = chks.filter(c => c.checked);
                if (ligadas.length) {
                    religar = ligadas.map(c => c.id);
                    ligadas.forEach(c => { c.checked = false; c.dispatchEvent(new Event('change')); });
                } else {
                    const ids = religar && religar.length ? religar
                        : ['chk-limite-df', 'chk-rede-agua-clip', 'chk-rede-esgoto-clip', 'chk-zona-rural', 'chk-assent-ocup', 'chk-ocupacoes', 'chk-ra'];
                    ids.forEach(id => { const c = document.getElementById(id); if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change')); } });
                }
                atualizarBtnAll();
            });
            todasChk().forEach(c => c.addEventListener('change', atualizarBtnAll));
        }
    }

    // -------------------------------------------------------------------------
    // 6. CARREGAMENTO DAS CAMADAS GEOJSON
    // -------------------------------------------------------------------------
    async function loadLayer(key, url, options = {}) {
        try {
            console.log(`Carregando camada: ${key}...`);
            // DATA_VERSION: aumente quando trocar algum GeoJSON, para o navegador não usar a cópia antiga
            const response = await fetch(`${url}?v=${DATA_VERSION}`);
            if (!response.ok) throw new Error(`HTTP ${response.status} em ${url}`);
            
            const data = await response.json();
            rawLayerData[key] = data;

            const geojsonOptions = {
                pane: options.pane || (layerStyles[key] ? layerStyles[key].pane : undefined),
                style: options.style || layerStyles[key],
                onEachFeature: options.onEachFeature,
                renderer: options.renderer,
                pointToLayer: options.pointToLayer || ((feature, latlng) => L.circleMarker(latlng, { renderer: options.renderer, pane: options.pane })),
                interactive: options.interactive !== undefined ? options.interactive : true
            };

            const layer = L.geoJSON(data, geojsonOptions);
            layers[key] = layer;
            if (typeof filtrarCamadaPorZona === 'function') filtrarCamadaPorZona(key);

            if (options.defaultOn !== false) {
                layer.addTo(map);
            }

            console.log(`Camada ${key} carregada (${data.features ? data.features.length : 0} feições).`);
            updateLegend();
            return layer;
        } catch (err) {
            console.error(`Erro ao carregar a camada ${key}:`, err);
        }
    }

    async function initAllLayers() {
        // 1. Regiões Administrativas (Fundo dos vetores)
        const raPromise = loadLayer('ra', 'dados/web/ra.json', {
            pane: 'paneRA',
            renderer: canvasRA,
            style: layerStyles.ra,
            defaultOn: true,
            onEachFeature: (feature, layer) => {
                const props = feature.properties || {};
                const formattedName = getFormattedRAName(props);
                const areaKm2 = props.ra_areakm2 ? Number(props.ra_areakm2).toFixed(2) : 'N/D';
                const monografia = props.ra_path || '';

                // Destaque e tooltip ao passar o cursor são feitos no item 14 (mousemove)
                raLayerByFeature.set(feature, layer);

                const monoLinkHtml = monografia ? `
                    <a href="${monografia}" target="_blank" rel="noopener noreferrer" class="gis-popup-link">
                        <i class="fa-solid fa-file-pdf"></i> Acessar Monografia Oficial da RA
                    </a>
                ` : '';

                layer.bindPopup(`
                    <div class="gis-popup">
                        <div class="gis-popup-header">
                            <i class="fa-solid fa-landmark-dome"></i>
                            <div>
                                <h3>${formattedName}</h3>
                                <span class="gis-popup-header-sub">Região Administrativa</span>
                            </div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Área Oficial:</span>
                                <span class="gis-prop-value">${areaKm2} km²</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">CIRA:</span>
                                <span class="gis-prop-value">${props.ra_cira || 'N/D'}</span>
                            </div>
                            ${monoLinkHtml}
                        </div>
                    </div>
                `);
            }
        });

        // 2. Ocupações Identificadas: pontos leves na visão geral e polígonos por blocos
        //    quando o mapa está aproximado (ver item 6c)
        const ocupacoesPromise = loadOcupacoesLayer();

        // 3. Assentamentos Rurais (Amarelo Ouro #ffd700)
        // A camada antiga do INCRA (só 6 assentamentos) foi substituída pela camada
        // 'Assentamentos e Ocupações Rurais', que já inclui essas parcelas.
        const assentamentosPromise = Promise.resolve(null) && false && loadLayer('assentamentos', 'dados/ASSENTAMENTOS_RURAIS.geojson', {
            pane: 'paneAssentamentos',
            renderer: canvasAssentamentos,
            style: layerStyles.assentamentos,
            defaultOn: true,
            onEachFeature: (feature, layer) => {
                const props = feature.properties || {};
                layer.bindPopup(`
                    <div class="gis-popup">
                        <div class="gis-popup-header" style="background: #eab308; color: #000;">
                            <i class="fa-solid fa-wheat-awn"></i>
                            <div>
                                <h3>${props.assentamen || 'Assentamento Rural'}</h3>
                                <span class="gis-popup-header-sub" style="color: #333;">INCRA / Reforma Agrária</span>
                            </div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Lote:</span>
                                <span class="gis-prop-value">${props.lote || 'S/N'}</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Tipo:</span>
                                <span class="gis-prop-value">${props.tipo || 'Parcela'}</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Área:</span>
                                <span class="gis-prop-value">${props.area_ha ? Number(props.area_ha).toFixed(2) + ' ha' : 'N/D'}</span>
                            </div>
                            <div class="gis-popup-section-title">Acesso às redes CAESB</div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Rede de água mais próxima:</span>
                                <span class="gis-prop-value">${fmtDist(props.dist_agua)}</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Rede de esgoto mais próxima:</span>
                                <span class="gis-prop-value">${fmtDist(props.dist_esg)}</span>
                            </div>
                            ${props.st_dom ? `
                            <div class="gis-popup-section-title">Setor censitário ${escapeHtml(props.cd_setor)} • ${props.st_dom} domicílios (Censo 2022)</div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Sem rede de água:</span><span class="gis-prop-value">${fmtPct(props.st_p_agua)}</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Esgoto inadequado:</span><span class="gis-prop-value">${fmtPct(props.st_p_esgin)}</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Sem coleta de lixo:</span><span class="gis-prop-value">${fmtPct(props.st_p_lixo)}</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Índice de vulnerabilidade:</span><span class="gis-prop-value">${fmtInd(props.st_ivs, { indice: true })} / 100</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Renda média do responsável:</span><span class="gis-prop-value">${fmtReais(props.st_renda)}</span></div>` : ''}
                        </div>
                    </div>
                `);
            }
        });

        // 4. Zona Rural Merge (APENAS Hachuras Diagonais - Sem linhas de limite tracejadas)
        const zonaRuralPromise = loadLayer('zona_rural', 'dados/web/zona_rural.json', {
            pane: 'paneZonaRural',
            interactive: false,
            style: () => layerStyles.zona_rural,
            defaultOn: true,
            onEachFeature: (feature, layer) => {
                layer.on('add', () => {
                    const el = layer.getElement();
                    if (el) {
                        el.setAttribute('fill', 'url(#diagonalHatchWhite)');
                        el.setAttribute('stroke', 'none');
                        el.style.fillOpacity = '0.9';
                        el.style.pointerEvents = 'none';
                    }
                });
            }
        });

        // 5. Rede de Esgoto (Clip) - Linha verde fina (#00cc44)
        const esgotoPromise = loadLayer('rede_esgoto_clip', 'dados/web/rede_esgoto_clip.json', {
            pane: 'paneEsgoto',
            renderer: canvasEsgoto,
            style: layerStyles.rede_esgoto_clip,
            defaultOn: true,
            onEachFeature: (feature, layer) => {
                const props = feature.properties || {};
                layer.bindPopup(`
                    <div class="gis-popup">
                        <div class="gis-popup-header" style="background: #00cc44; color: #000;">
                            <i class="fa-solid fa-water"></i>
                            <div>
                                <h3>Rede Coletora de Esgoto</h3>
                                <span class="gis-popup-header-sub" style="color: #222;">Recorte Rural &bull; CAESB</span>
                            </div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Subsistema:</span>
                                <span class="gis-prop-value">${props.cpsubnetwo || 'Esgotamento Rural'}</span>
                            </div>
                        </div>
                    </div>
                `);
            }
        });

        // 6. Rede de Água (Clip) - Linha azul fina (#0055ff)
        const aguaPromise = loadLayer('rede_agua_clip', 'dados/web/rede_agua_clip.json', {
            pane: 'paneAgua',
            renderer: canvasAgua,
            style: layerStyles.rede_agua_clip,
            defaultOn: true,
            onEachFeature: (feature, layer) => {
                const props = feature.properties || {};
                layer.bindPopup(`
                    <div class="gis-popup">
                        <div class="gis-popup-header" style="background: #0055ff;">
                            <i class="fa-solid fa-faucet-drip"></i>
                            <div>
                                <h3>Rede de Água Potável</h3>
                                <span class="gis-popup-header-sub">Recorte Rural &bull; CAESB</span>
                            </div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Subsistema:</span>
                                <span class="gis-prop-value">${props.cpsubnetwo || 'Abastecimento Rural'}</span>
                            </div>
                        </div>
                    </div>
                `);
            }
        });

        // 7. Limite do DF (Topo de todos os vetores como no QGIS) - Preto sólido
        const limitePromise = loadLayer('limite_df', 'dados/web/limite_df.json', {
            pane: 'paneLimite',
            interactive: false,
            style: layerStyles.limite_df,
            defaultOn: true
        }).then(layer => {
            if (layer) map.fitBounds(layer.getBounds(), { padding: [20, 20] });
        });

        raPromise.then(() => {
            precomputeRABounds();
            if (!tableSelect || tableSelect.value === 'ra') renderAttributeTable('ra');
        });

        await Promise.all([raPromise, ocupacoesPromise, assentamentosPromise, zonaRuralPromise,
                           esgotoPromise, aguaPromise, limitePromise]);
        loadOcupDist();  // distâncias das ocupações às redes (em segundo plano)
        // Assentamentos e ocupações rurais (todas as fontes): ligada desde o início
        const chkAO = document.getElementById('chk-assent-ocup');
        if (chkAO && chkAO.checked) loadAssentOcupLayer().then(l => { if (l && chkAO.checked) { l.addTo(map); if (typeof applyLayerOrder === 'function') applyLayerOrder(); updateLegend(); } });
        if (tableSelect) renderAttributeTable(tableSelect.value);
    }


    // -------------------------------------------------------------------------
    // 6b. SANEAMENTO RURAL POR RA (IBGE - CENSO 2022)
    //     Setores censitários com centroide na Zona Rural (PDOT), atribuídos à RA
    //     pelo centroide. Indicadores em % dos domicílios particulares
    //     permanentes ocupados. Gerado por UTILITÁRIOS\censo2022\processar_censo.py
    // -------------------------------------------------------------------------
    const SANEAMENTO_INDICADORES = {
        agua:   { label: 'Sem rede geral de água',      ra: 'ra_p_agua',  setor: 'p_s_agua',   n_ra: 'ra_s_agua',  n_setor: 's_ag_rede' },
        esgoto: { label: 'Sem rede coletora de esgoto', ra: 'ra_p_esgr',  setor: 'p_s_esgr',   n_ra: 'ra_s_esgr',  n_setor: 's_esg_rede' },
        esginad:{ label: 'Esgotamento inadequado',      ra: 'ra_p_esgin', setor: 'p_esg_inad', n_ra: 'ra_esg_ina', n_setor: 'esg_inad' },
        lixo:   { label: 'Sem coleta de lixo',          ra: 'ra_p_lixo',  setor: 'p_s_lixo',   n_ra: 'ra_s_lixo',  n_setor: 's_col_lixo' },
        oc_agua:{ label: 'Ocupações a mais de 100 m da rede de água',  ra: 'ra_p_olag', setor: 'p_oc_lag', unidade: 'das ocupações mapeadas' },
        oc_esg: { label: 'Ocupações a mais de 100 m da rede de esgoto', ra: 'ra_p_oles', setor: 'p_oc_les', unidade: 'das ocupações mapeadas' },
        ivs:    { label: 'Índice de vulnerabilidade (saneamento + renda)', ra: 'ra_ivs', setor: 'ivs', indice: true },
        // Drenagem (IBGE, Censo 2022 – características do entorno; só setores pesquisados no entorno)
        bueiro: { label: 'Rua sem bueiro/boca de lobo', ra: 'ra_p_sbue', setor: 'p_s_bue', unidade: 'dos domicílios pesquisados no entorno' },
        pav:    { label: 'Rua sem pavimentação', ra: 'ra_p_spav', setor: 'p_s_pav', unidade: 'dos domicílios pesquisados no entorno' },
        // Soluções individuais (IBGE, Censo 2022): proporção real dos domicílios do setor/RA
        fsep:   { label: 'Esgoto em fossa séptica', ra: 'ra_p_fsep', setor: 'p_fsep', paleta: 'azul' },
        frud:   { label: 'Esgoto em fossa rudimentar', ra: 'ra_p_frud', setor: 'p_frud' },
        queim:  { label: 'Lixo queimado na propriedade', ra: 'ra_p_quei', setor: 'p_queim' },
        poco:   { label: 'Água de poço (profundo ou raso)', ra: 'ra_p_poco', setor: 'p_poco', paleta: 'azul' }
    };
    // Valor formatado conforme o tipo do indicador (% ou índice 0–100)
    function fmtInd(v, ind) {
        if (v === null || v === undefined) return 'N/D';
        return ind && ind.indice ? Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : fmtPct(v);
    }
    // Campo equivalente na área URBANA da mesma RA (para comparação)
    const SANEAMENTO_URBANO = { agua: 'u_p_agua', esgoto: 'u_p_esgr', esginad: 'u_p_esgin', lixo: 'u_p_lixo', oc_agua: 'u_p_olag', oc_esg: 'u_p_oles', ivs: 'u_ivs', bueiro: 'u_p_sbue', pav: 'u_p_spav', fsep: 'u_p_fsep', frud: 'u_p_frud', queim: 'u_p_quei', poco: 'u_p_poco' };
    const SANEAMENTO_CLASSES = [
        { max: 20,  color: '#fff3d6', label: '0 – 20%' },
        { max: 40,  color: '#fdc38a', label: '20 – 40%' },
        { max: 60,  color: '#f98c40', label: '40 – 60%' },
        { max: 80,  color: '#de4f0f', label: '60 – 80%' },
        { max: 101, color: '#8f2a04', label: '80 – 100%' }
    ];
    const SANEAMENTO_SEM_DADO = '#9ca3af';
    const saneamentoState = { indicador: 'agua', nivel: 'ra', rural: true, urbana: false };

    // Paleta azul para soluções que não são "problema" (fossa séptica, poço): só mostram quanto é usado
    const SANEAMENTO_AZUL = ['#f8fafc', '#cbd5e1', '#94a3b8', '#475569', '#0f172a'];   // escala neutra (cinza): azul fica só para a rede de água
    function saneamentoColor(value, paleta) {
        if (value === null || value === undefined || isNaN(value)) return SANEAMENTO_SEM_DADO;
        const k = SANEAMENTO_CLASSES.findIndex(c => value < c.max);
        return paleta === 'azul' ? SANEAMENTO_AZUL[k] : SANEAMENTO_CLASSES[k].color;
    }
    const paletaAtual = () => (SANEAMENTO_INDICADORES[saneamentoState.indicador] || {}).paleta;

    // Setores censitários (modo "Por setor")
    function saneamentoStyle(feature) {
        const p = feature.properties || {};
        const ind = SANEAMENTO_INDICADORES[saneamentoState.indicador];
        const value = p.sem_dado === 1 ? null : p[ind.setor];
        return { pane: 'paneSaneamento', fillColor: saneamentoColor(value, ind.paleta), fillOpacity: 0.68,
                 color: '#ffffff', weight: 0.5, opacity: 0.6 };
    }

    // Área rural de cada RA (RA ∩ Zona Rural do PDOT): preenchida no modo "Por RA";
    // no modo "Por setor" fica só o contorno tracejado por cima dos setores
    const LIMITE_RURAL_RA = { color: '#111827', weight: 2, opacity: 0.95, dashArray: '7 4' };
    const LIMITE_URBANO_RA = { color: '#1d4ed8', weight: 2, opacity: 0.95, dashArray: '2 4' };
    function zonaRuralRAStyle(feature) {
        const p = feature.properties || {};
        const ind = SANEAMENTO_INDICADORES[saneamentoState.indicador];
        const limite = p.zona === 'urbana' ? LIMITE_URBANO_RA : LIMITE_RURAL_RA;
        if (saneamentoState.nivel === 'setor') {
            return Object.assign({ pane: 'paneSaneamento', fill: false }, limite);
        }
        return Object.assign({ pane: 'paneSaneamento', fill: true, fillColor: saneamentoColor(p[ind.ra], ind.paleta), fillOpacity: 0.68 },
                             limite);
    }

    function fmtReais(v) {
        return (v === null || v === undefined) ? 'N/D' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
    }
    function fmtDist(m) {
        if (m === null || m === undefined) return 'N/D';
        return m >= 1000 ? `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km` : `${Math.round(m)} m`;
    }
    function fmtInt(n) { return (n === null || n === undefined) ? 'N/D' : Math.round(n).toLocaleString('pt-BR'); }
    function fmtPct(n) { return (n === null || n === undefined) ? 'N/D' : `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`; }

    // Popup do Censo: uma tabela compacta (indicador × setor / zona da RA / outra zona),
    // com o indicador escolhido no mapa em destaque e as notas recolhidas
    const POPUP_GRUPOS = [
        ['Serviços', ['agua', 'esgoto', 'esginad', 'lixo']],
        ['Soluções individuais', ['fsep', 'frud', 'queim', 'poco']],
        ['Drenagem (entorno)', ['bueiro', 'pav']],
        ['Ocupações mapeadas', ['oc_agua', 'oc_esg']],
        ['Índice e renda', ['ivs', 'renda']]
    ];
    const ROTULO_CURTO = {
        agua: 'Sem rede de água', esgoto: 'Sem rede de esgoto', esginad: 'Esgoto inadequado', lixo: 'Sem coleta de lixo',
        fsep: 'Fossa séptica', frud: 'Fossa rudimentar', queim: 'Lixo queimado', poco: 'Água de poço',
        bueiro: 'Rua sem bueiro', pav: 'Rua sem pavimento', oc_agua: 'A +100 m da rede de água', oc_esg: 'A +100 m da rede de esgoto',
        ivs: 'Índice de vulnerabilidade', renda: 'Renda média do responsável'
    };
    const RENDA = { setor: 'renda_med', ra: 'ra_renda', outra: 'u_renda' };

    function saneamentoPopup(layer) {
        const p = (layer.feature && layer.feature.properties) || {};
        const ativo = saneamentoState.indicador;
        const urbana = p.zona === 'urbana';
        const zonaNome = urbana ? 'urbana' : 'rural', outraNome = urbana ? 'rural' : 'urbana';
        const temSetor = p.cd_setor !== undefined && p.sem_dado !== 1;
        const temOutra = !!p.u_dom;
        const fmt = (k, v) => k === 'renda' ? fmtReais(v) : k === 'ivs' ? fmtInd(v, { indice: true }) : fmtPct(v);
        const campos = k => k === 'renda' ? RENDA : { setor: SANEAMENTO_INDICADORES[k].setor, ra: SANEAMENTO_INDICADORES[k].ra, outra: SANEAMENTO_URBANO[k] };
        const cols = [temSetor && ['setor', 'Setor'], ['ra', `RA ${zonaNome}`], temOutra && ['outra', `RA ${outraNome}`]].filter(Boolean);
        const linhas = POPUP_GRUPOS.map(([grupo, keys]) => {
            if (urbana && grupo === 'Ocupações mapeadas') return '';
            const rows = keys.map(k => {
                const c = campos(k);
                const vals = cols.map(([col]) => p[c[col]]);
                if (vals.every(v => v === null || v === undefined)) return '';
                return `<tr class="${k === ativo ? 'pt-ativo' : ''}"><th>${ROTULO_CURTO[k]}</th>${vals.map(v => `<td>${fmt(k, v)}</td>`).join('')}</tr>`;
            }).join('');
            return rows ? `<tr class="pt-grupo"><th colspan="${cols.length + 1}">${grupo}</th></tr>${rows}` : '';
        }).join('');
        const contexto = [
            `Zona ${zonaNome} da RA: <b>${fmtInt(p.ra_dom)}</b> domicílios`,
            temOutra ? `zona ${outraNome}: ${fmtInt(p.u_dom)}` : '',
            p.cd_setor !== undefined ? `setor ${escapeHtml(p.cd_setor)}: <b>${p.sem_dado === 1 ? 'sem dados (sigilo IBGE)' : fmtInt(p.dom) + ' domicílios'}</b>` : ''
        ].filter(Boolean).join(' • ');
        return `
            <div class="gis-popup gis-popup-wide gis-popup-censo">
                <div class="gis-popup-header" style="background: ${urbana ? '#1e3a8a' : '#de4f0f'};">
                    <i class="fa-solid ${urbana ? 'fa-city' : 'fa-house-flood-water'}"></i>
                    <div>
                        <h3>${escapeHtml(p.ra_nome || 'RA')}</h3>
                        <span class="gis-popup-header-sub">Saneamento na zona ${zonaNome} • IBGE, Censo 2022</span>
                    </div>
                </div>
                <div class="gis-popup-body">
                    <div class="pt-contexto">${contexto}</div>
                    <table class="popup-tabela">
                        <thead><tr><th></th>${cols.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead>
                        <tbody>${linhas}</tbody>
                    </table>
                    ${p.estimado === 1 ? '<div class="gis-popup-note">Parte dos valores deste setor é estimada (células sigilosas do IBGE).</div>' : ''}
                    <details class="pt-notas"><summary>Como ler estes números</summary>
                        <p>% dos domicílios ocupados (Censo 2022). Esgoto inadequado: fossa rudimentar, vala, rio/lago, outra forma ou sem banheiro (PLANSAB). Drenagem: só onde o IBGE pesquisou o entorno${p.ra_p_ent ? ` (${fmtPct(p.ra_p_ent)} dos domicílios desta zona)` : ''}. Ocupações: % dos lotes mapeados a mais de 100 m da rede CAESB. Índice de vulnerabilidade (0–100): média de % sem água, % esgoto inadequado, % sem coleta e renda invertida.</p>
                    </details>
                </div>
            </div>`;
    }

    const saneamentoParts = { setores: null, areasRA: null, setoresU: null, areasU: null };
    let saneamentoUrbanoPromise = null;
    function loadSaneamentoUrbano() {
        if (!saneamentoUrbanoPromise) {
            const popupOpts = { maxWidth: 440, minWidth: 340 };
            saneamentoUrbanoPromise = Promise.all([
                fetch(`dados/web/saneamento_urbano.json?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
                fetch(`dados/ZONA_URBANA_POR_RA.geojson?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            ]).then(([setoresData, areasData]) => {
                saneamentoParts.setoresU = L.geoJSON(setoresData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: saneamentoStyle })
                    .bindPopup(saneamentoPopup, popupOpts);
                saneamentoParts.areasU = L.geoJSON(areasData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: zonaRuralRAStyle })
                    .bindPopup(saneamentoPopup, popupOpts);
            }).catch(err => { console.error('Erro ao carregar o saneamento urbano:', err); saneamentoUrbanoPromise = null; });
        }
        return saneamentoUrbanoPromise;
    }

    async function loadSaneamentoLayer() {
        try {
            const [setoresData, areasData] = await Promise.all([
                fetch(`dados/SANEAMENTO_RURAL_RA_CENSO2022.geojson?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
                fetch(`dados/ZONA_RURAL_POR_RA.geojson?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            ]);
            rawLayerData.saneamento_ra = setoresData;
            const popupOpts = { maxWidth: 440, minWidth: 340 };
            saneamentoParts.setores = L.geoJSON(setoresData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: saneamentoStyle })
                .bindPopup(saneamentoPopup, popupOpts);
            saneamentoParts.areasRA = L.geoJSON(areasData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: zonaRuralRAStyle })
                .bindPopup(saneamentoPopup, popupOpts);
            layers.saneamento_ra = L.featureGroup();
            if (saneamentoState.urbana) await loadSaneamentoUrbano();
            applySaneamentoMode();
            return layers.saneamento_ra;
        } catch (err) {
            console.error('Erro ao carregar Saneamento Rural por RA:', err);
        }
    }

    function applySaneamentoMode() {
        const group = layers.saneamento_ra;
        if (!group) return;
        group.clearLayers();
        // No modo "Por setor" os setores ficam por baixo e o contorno da área (rural/urbana) da RA por cima
        const partes = [];
        if (saneamentoState.urbana && saneamentoParts.setoresU) partes.push([saneamentoParts.setoresU, saneamentoParts.areasU]);
        if (saneamentoState.rural) partes.push([saneamentoParts.setores, saneamentoParts.areasRA]);
        partes.forEach(([set]) => { if (saneamentoState.nivel === 'setor') { set.setStyle(saneamentoStyle); group.addLayer(set); } });
        partes.forEach(([, areas]) => { areas.setStyle(zonaRuralRAStyle); group.addLayer(areas); });
    }

    function refreshSaneamento() {
        applySaneamentoMode();
        updateLegend();
    }

    const selSaneamentoInd = document.getElementById('sel-saneamento-indicador');
    if (selSaneamentoInd) selSaneamentoInd.addEventListener('change', (e) => {
        saneamentoState.indicador = e.target.value;
        refreshSaneamento();
    });
    ['rural', 'urbana'].forEach(zona => {
        const chk = document.getElementById(zona === 'rural' ? 'chk-san-rural' : 'chk-san-urbana');
        if (!chk) return;
        chk.addEventListener('change', async () => {
            saneamentoState[zona] = chk.checked;
            if (zona === 'urbana' && chk.checked && !saneamentoParts.setoresU) {
                setRowLoading('saneamento_ra', true);
                await loadSaneamentoUrbano();
                setRowLoading('saneamento_ra', false);
            }
            // liga a camada se estiver desligada
            const main = document.getElementById('chk-saneamento-ra');
            if (chk.checked && main && !main.checked) { main.checked = true; main.dispatchEvent(new Event('change')); }
            refreshSaneamento();
        });
    });
    document.querySelectorAll('input[name="saneamento-nivel"]').forEach(radio => {
        radio.addEventListener('change', (e) => {
            if (e.target.checked) { saneamentoState.nivel = e.target.value; refreshSaneamento(); }
        });
    });
    document.querySelectorAll('.layer-sub').forEach(el => {
        ['click', 'mousedown', 'dblclick'].forEach(ev => el.addEventListener(ev, e => e.stopPropagation()));
    });

    function saneamentoLegendHtml() {
        const ind = SANEAMENTO_INDICADORES[saneamentoState.indicador];
        const nivel = (saneamentoState.nivel === 'ra' ? 'por RA' : 'por setor censitário') + ', zona ' + [saneamentoState.rural && 'rural', saneamentoState.urbana && 'urbana'].filter(Boolean).join(' e ');
        return `
            <div class="legend-clean-item legend-block">
                <span class="layer-symbol symbol-saneamento"></span>
                <span>${getLayerTitle('saneamento_ra')}</span>
            </div>
            <div class="legend-ramp">
                <div class="legend-ramp-title">${ind.label} (${ind.indice ? '0 = menor, 100 = maior vulnerabilidade' : '% ' + (ind.unidade || 'dos domicílios')}, ${nivel})</div>
                ${SANEAMENTO_CLASSES.map((c, k) => `<div class="legend-ramp-row"><span class="legend-swatch" style="background:${saneamentoColor(c.max - 1, ind.paleta)}"></span>${ind.indice ? c.label.replace(/%/g, '') : c.label}</div>`).join('')}
                <div class="legend-ramp-row"><span class="legend-swatch" style="background:${SANEAMENTO_SEM_DADO}"></span>${['bueiro', 'pav'].includes(saneamentoState.indicador) ? 'Sem dados (entorno não pesquisado pelo IBGE)' : 'Sem dados (sigilo IBGE)'}</div>
                ${saneamentoState.rural ? '<div class="legend-ramp-row legend-ramp-gap"><span class="legend-line-dashed"></span>Limite da área rural da RA</div>' : ''}
                ${saneamentoState.urbana ? '<div class="legend-ramp-row' + (saneamentoState.rural ? '' : ' legend-ramp-gap') + '"><span class="legend-line-dotted"></span>Limite da área urbana da RA</div>' : ''}
                <div class="legend-ramp-row"><span class="legend-line-solid"></span>Limite da RA</div>
            </div>`;
    }


    // -------------------------------------------------------------------------
    // 6c. OCUPAÇÕES (219 mil lotes) — CAMADA LEVE EM CANVAS
    //     • Visão geral: um ponto por lote (dados/web/ocup_pontos.json, ~2 MB)
    //     • Zoom >= 15: polígonos dos lotes, carregados por blocos de 0,02°
    //       (dados/web/ocup_tiles/*.json) só para a área visível
    //     • Cores: padrão, distância até a rede (dados/OCUPACOES_DIST_REDE.json)
    //       Gerado por UTILITÁRIOS\censo2022\otimizar_web.py
    // -------------------------------------------------------------------------
    const OCUP_DETAIL_ZOOM = 15;
    const OCUP_DIST_CLASSES = [
        { max: 100,      color: '#fef08a', label: 'Até 100 m (rede ao lado)' },
        { max: 500,      color: '#fb923c', label: '100 – 500 m' },
        { max: 1000,     color: '#e11d48', label: '500 m – 1 km' },
        { max: Infinity, color: '#3f0713', label: 'Mais de 1 km' }
    ];
    let ocupPts = null;        // { n, mx, my (Web Mercator 0..1), lon, lat, bounds }
    let ocupDist = null;
    let ocupDistPromise = null;
    let ocupCorModo = 'padrao';
    const ocupTiles = new Map(); // chave -> array de feições | Promise

    function mercX(lon) { return (lon + 180) / 360; }
    function mercY(lat) { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }

    async function loadOcupPontos() {
        if (ocupPts) return ocupPts;
        const d = await fetch(`dados/web/ocup_pontos.json?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
        const n = d.n, mx = new Float64Array(n), my = new Float64Array(n), lon = new Float64Array(n), lat = new Float64Array(n);
        let minLon = 999, minLat = 999, maxLon = -999, maxLat = -999;
        for (let i = 0; i < n; i++) {
            const qx = d.xy[2 * i], qy = d.xy[2 * i + 1];
            if (qx < 0) { lon[i] = NaN; lat[i] = NaN; mx[i] = NaN; my[i] = NaN; continue; }
            lon[i] = d.x0 + qx / d.escala; lat[i] = d.y0 + qy / d.escala;
            mx[i] = mercX(lon[i]); my[i] = mercY(lat[i]);
            if (lon[i] < minLon) minLon = lon[i]; if (lon[i] > maxLon) maxLon = lon[i];
            if (lat[i] < minLat) minLat = lat[i]; if (lat[i] > maxLat) maxLat = lat[i];
        }
        ocupPts = { n, mx, my, lon, lat, tile: d.tile, bounds: L.latLngBounds([minLat, minLon], [maxLat, maxLon]) };
        return ocupPts;
    }

    function loadOcupDist() {
        if (!ocupDistPromise) {
            ocupDistPromise = Promise.all([loadOcupPontos(), fetch(`dados/OCUPACOES_DIST_REDE.json?v=${DATA_VERSION}`).then(r => r.ok ? r.json() : null)])
                .then(([pts, d]) => {
                    if (d && d.n === pts.n) ocupDist = d;
                    else if (d) console.warn('OCUPACOES_DIST_REDE.json não corresponde às ocupações; refaça o cálculo.');
                    return ocupDist;
                }).catch(() => null);
        }
        return ocupDistPromise;
    }

    function tileKey(lon, lat) {
        const t = ocupPts.tile;
        return `${Math.floor(lon / t)}_${Math.floor(lat / t)}`;
    }

    function loadTile(key) {
        if (ocupTiles.has(key)) return ocupTiles.get(key);
        const pr = fetch(`dados/web/ocup_tiles/${key}.json?v=${DATA_VERSION}`)
            .then(r => r.ok ? r.json() : [])
            .then(arr => { ocupTiles.set(key, arr); return arr; })
            .catch(() => { ocupTiles.set(key, []); return []; });
        ocupTiles.set(key, pr);
        return pr;
    }

    function ocupColor(i, modo) {
        if (modo === 'agua' || modo === 'esgoto') {
            if (!ocupDist) return '#ff6600';
            const d = ocupDist[modo][i];
            return (OCUP_DIST_CLASSES.find(c => d <= c.max) || OCUP_DIST_CLASSES[3]).color;
        }
        return '#ff6600';
    }

    // Camada genérica em canvas para os pontos das ocupações
    const PontosCanvas = L.Layer.extend({
        initialize(opts) { L.setOptions(this, opts); },
        onAdd(map) {
            this._map = map;
            this._canvas = L.DomUtil.create('canvas', 'pontos-canvas');
            this._canvas.style.position = 'absolute';
            this._canvas.style.pointerEvents = 'none';
            map.getPane(this.options.pane).appendChild(this._canvas);
            map.on('moveend zoomend resize viewreset', this._reset, this);
            map.on('zoomstart', this._hide, this);
            this._reset();
        },
        onRemove(map) {
            L.DomUtil.remove(this._canvas);
            map.off('moveend zoomend resize viewreset', this._reset, this);
            map.off('zoomstart', this._hide, this);
        },
        getBounds() { return ocupPts ? ocupPts.bounds : L.latLngBounds(DF_CENTER, DF_CENTER); },
        redraw() { if (this._map) this._reset(); return this; },
        _hide() { if (this._canvas) this._canvas.style.visibility = 'hidden'; },
        _reset() {
            if (!ocupPts || !this._map) return;
            const map = this._map, size = map.getSize(), dpr = window.devicePixelRatio || 1, c = this._canvas;
            c.width = size.x * dpr; c.height = size.y * dpr;
            c.style.width = size.x + 'px'; c.style.height = size.y + 'px';
            L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
            c.style.visibility = 'visible';
            const ctx = c.getContext('2d');
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, size.x, size.y);
            this.options.draw.call(this, ctx, size, map);
        }
    });

    // Projeção rápida: pontos (Web Mercator 0..1) -> pixel do contêiner
    function viewTransform(map) {
        const scale = 256 * Math.pow(2, map.getZoom());
        const origin = map.getPixelBounds().min;
        return { scale, ox: origin.x, oy: origin.y };
    }

    function drawPontos(ctx, size, map, colorOf, raio) {
        const { scale, ox, oy } = viewTransform(map);
        const n = ocupPts.n, mx = ocupPts.mx, my = ocupPts.my;
        const porCor = new Map();
        for (let i = 0; i < n; i++) {
            const x = mx[i] * scale - ox, y = my[i] * scale - oy;
            if (!(x > -4 && y > -4 && x < size.x + 4 && y < size.y + 4)) continue;
            if (!zonaOkPt(i)) continue;
            const cor = colorOf(i);
            if (!cor) continue;
            let arr = porCor.get(cor);
            if (!arr) { arr = []; porCor.set(cor, arr); }
            arr.push(x, y);
        }
        const d = raio * 2;
        porCor.forEach((arr, cor) => {
            ctx.fillStyle = cor;
            for (let k = 0; k < arr.length; k += 2) ctx.fillRect(arr[k] - raio, arr[k + 1] - raio, d, d);
        });
    }

    function raioPorZoom(z) { return z <= 10 ? 0.75 : z <= 11 ? 1 : z <= 12 ? 1.5 : z <= 13 ? 2 : 2.5; }

    function tilesVisiveis(map) {
        const b = map.getBounds(), t = ocupPts.tile, keys = [];
        for (let tx = Math.floor(b.getWest() / t); tx <= Math.floor(b.getEast() / t); tx++)
            for (let ty = Math.floor(b.getSouth() / t); ty <= Math.floor(b.getNorth() / t); ty++) keys.push(`${tx}_${ty}`);
        return keys;
    }

    function drawOcupacoes(ctx, size, map) {
        const z = map.getZoom();
        if (z < OCUP_DETAIL_ZOOM) {
            drawPontos(ctx, size, map, i => ocupColor(i, ocupCorModo), raioPorZoom(z));
            return;
        }
        const { scale, ox, oy } = viewTransform(map);
        const pendentes = [];
        tilesVisiveis(map).forEach(key => {
            const t = ocupTiles.get(key);
            if (!t) { pendentes.push(loadTile(key)); return; }
            if (t instanceof Promise) { pendentes.push(t); return; }
            t.forEach(f => {
                if (!zonaOkPt(f[0])) return;
                const cor = ocupColor(f[0], ocupCorModo);
                ctx.beginPath();
                f[4].forEach(poly => poly.forEach(ring => {
                    ring.forEach((p, k) => {
                        const x = mercX(p[0]) * scale - ox, y = mercY(p[1]) * scale - oy;
                        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                    });
                    ctx.closePath();
                }));
                ctx.fillStyle = cor; ctx.globalAlpha = 0.38; ctx.fill('evenodd');
                ctx.globalAlpha = 1; ctx.strokeStyle = cor; ctx.lineWidth = 1.6; ctx.stroke();
            });
        });
        if (pendentes.length) Promise.all(pendentes).then(() => { if (this._map) this.redraw(); });
    }

    function pontoMaisProximo(map, containerPoint, maxPx) {
        const { scale, ox, oy } = viewTransform(map);
        let best = -1, bd = maxPx * maxPx;
        for (let i = 0; i < ocupPts.n; i++) {
            if (!zonaOkPt(i)) continue;
            const dx = ocupPts.mx[i] * scale - ox - containerPoint.x, dy = ocupPts.my[i] * scale - oy - containerPoint.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bd) { bd = d2; best = i; }
        }
        return best;
    }

    function pipRing(x, y, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
            if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
    }

    async function featureOcupacao(i) {
        const arr = await loadTile(tileKey(ocupPts.lon[i], ocupPts.lat[i]));
        return arr.find(f => f[0] === i) || null;
    }

    function ocupPopupHtml(f, i) {
        const end = escapeHtml((f && f[1]) || 'S/N');
        const comp = !!(f && f[2] && String(f[2]).startsWith('Complemento'));
        const setor = escapeHtml(comp ? 'Edificação sem lote mapeado' : ((f && f[2]) || 'Zona Rural'));
        const ra = (f && f[3]) ? escapeHtml(raDisplayByCira[f[3]] || f[3]) : 'N/D';
        const dist = ocupDist ? `
            <div class="gis-prop-row"><span class="gis-prop-label">Rede de água mais próxima:</span><span class="gis-prop-value">${fmtDist(ocupDist.agua[i])}</span></div>
            <div class="gis-prop-row"><span class="gis-prop-label">Rede de esgoto mais próxima:</span><span class="gis-prop-value">${fmtDist(ocupDist.esgoto[i])}</span></div>` : '';
        return `
            <div class="gis-popup">
                <div class="gis-popup-header" style="background: #ff6600;">
                    <i class="fa-solid fa-house-chimney-window"></i>
                    <div><h3>${setor}</h3><span class="gis-popup-header-sub">${comp ? 'Complemento • SEDUH/IDE-DF' : 'Ocupação Identificada'}</span></div>
                </div>
                <div class="gis-popup-body">
                    ${comp ? `<div class="gis-prop-row"><span class="gis-prop-label">Origem:</span><span class="gis-prop-value">${escapeHtml(f[2].replace('Complemento SEDUH ', 'Mapeamento SEDUH, '))}</span></div>` : `
                    <div class="gis-prop-row"><span class="gis-prop-label">Endereço:</span><span class="gis-prop-value">${end}</span></div>
                    <div class="gis-prop-row"><span class="gis-prop-label">Setor:</span><span class="gis-prop-value">${setor}</span></div>`}
                    <div class="gis-prop-row"><span class="gis-prop-label">RA:</span><span class="gis-prop-value">${ra}</span></div>
                    ${dist}
                    ${comp ? '<div class="gis-popup-note">Edificação do mapeamento oficial do DF (SEDUH) que não estava em nenhum lote da base de ocupações; acrescentada para completar a base. Pode ser casa, galpão ou anexo.</div>' : ''}
                </div>
            </div>`;
    }

    async function hitOcupacoes(e) {
        if (!ocupPts) return false;
        const map = this._map;
        let i = -1;
        if (map.getZoom() >= OCUP_DETAIL_ZOOM) {
            const t = ocupTiles.get(tileKey(e.latlng.lng, e.latlng.lat));
            if (Array.isArray(t)) {
                const f = t.find(ft => zonaOkPt(ft[0]) && ft[4].some(poly => pipRing(e.latlng.lng, e.latlng.lat, poly[0])));
                if (f) i = f[0];
            }
        }
        if (i < 0) i = pontoMaisProximo(map, e.containerPoint, map.getZoom() >= OCUP_DETAIL_ZOOM ? 4 : 6);
        if (i < 0) return false;
        const pos = L.latLng(ocupPts.lat[i], ocupPts.lon[i]);
        const popup = L.popup({ maxWidth: 320 }).setLatLng(pos).setContent('<div class="gis-popup-note" style="padding:.6rem">Carregando...</div>').openOn(map);
        featureOcupacao(i).then(f => popup.setContent(ocupPopupHtml(f, i)));
        return true;
    }

    async function loadOcupacoesLayer() {
        try {
            await loadOcupPontos();
            const layer = new PontosCanvas({ pane: 'paneOcupacoes', draw: drawOcupacoes });
            layer.hitTest = hitOcupacoes;
            layers.ocupacoes = layer;
            const chk = document.getElementById('chk-ocupacoes');
            if (!chk || chk.checked) layer.addTo(map);
            updateLegend();
            return layer;
        } catch (err) {
            console.error('Erro ao carregar as ocupações:', err);
        }
    }

    const selOcupCor = document.getElementById('sel-ocup-cor');
    if (selOcupCor) selOcupCor.addEventListener('change', async (e) => {
        ocupCorModo = e.target.value;
        const help = document.getElementById('ocup-dist-help');
        if (help) help.hidden = ocupCorModo === 'padrao';
        if (ocupCorModo !== 'padrao') {
            setRowLoading('ocupacoes', true);
            await loadOcupDist();
            setRowLoading('ocupacoes', false);
            // liga as redes (rural e urbana) do tipo escolhido para dar para conferir no mapa
            const ids = ocupCorModo === 'agua' ? ['chk-rede-agua-clip', 'chk-rede-agua-full'] : ['chk-rede-esgoto-clip', 'chk-rede-esgoto-full'];
            ids.forEach(id => { const c = document.getElementById(id); if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change')); } });
        }
        if (layers.ocupacoes) layers.ocupacoes.redraw();
        updateLegend();
    });

    function ocupLegendHtml() {
        const base = `
            <div class="legend-clean-item">
                <span class="layer-symbol symbol-ocupacoes"></span>
                <span>${getLayerTitle('ocupacoes')}</span>
            </div>`;
        if (ocupCorModo === 'padrao' || !ocupDist) return base;
        return base + `
            <div class="legend-ramp">
                <div class="legend-ramp-title">Distância do centro do lote até a rede de ${ocupCorModo === 'agua' ? 'água' : 'esgoto'} mais próxima (CAESB)</div>
                ${OCUP_DIST_CLASSES.map(c => `<div class="legend-ramp-row"><span class="legend-swatch" style="background:${c.color}"></span>${c.label}</div>`).join('')}
            </div>`;
    }


    // -------------------------------------------------------------------------
    // 6d. RANKING DAS RAs (área rural x área urbana)
    // -------------------------------------------------------------------------
    const modalRanking = document.getElementById('modal-ranking');
    const btnRanking = document.getElementById('btn-ranking');
    const btnCloseRanking = document.getElementById('btn-close-ranking');
    const selRankingInd = document.getElementById('sel-ranking-indicador');

    function renderRanking() {
        const box = document.getElementById('ranking-chart');
        if (!box || !saneamentoParts.areasRA) return;
        const key = selRankingInd ? selRankingInd.value : saneamentoState.indicador;
        const ind = SANEAMENTO_INDICADORES[key];
        const urbKey = SANEAMENTO_URBANO[key];
        const rows = [];
        saneamentoParts.areasRA.eachLayer(l => {
            const p = l.feature.properties;
            if (p[ind.ra] === null || p[ind.ra] === undefined) return;
            rows.push({ nome: p.ra_nome, rur: p[ind.ra], urb: p[urbKey], dom: p.ra_dom, cira: p.ra_cira });
        });
        rows.sort((a, b) => b.rur - a.rur);
        const titulo = document.getElementById('ranking-title-ind');
        if (titulo) titulo.textContent = ind.indice ? `${ind.label} (0 = menor, 100 = maior vulnerabilidade)` : `${ind.label} (% ${ind.unidade || 'dos domicílios'})`;
        box.innerHTML = rows.map(r => `
            <div class="rank-row" data-cira="${r.cira}" title="Clique para ir até a RA">
                <div class="rank-name">${escapeHtml(r.nome)}<small>${r.dom ? ` • ${fmtInt(r.dom)} dom.` : ''}</small></div>
                <div class="rank-bars">
                    <div class="rank-bar rank-bar-rur" style="width:${Math.max(0.5, r.rur)}%; background:${saneamentoColor(r.rur, ind.paleta)}"></div>
                    <span class="rank-val">${fmtInd(r.rur, ind)}</span>
                </div>
                <div class="rank-bars rank-bars-urb">
                    ${r.urb === null || r.urb === undefined ? '<span class="rank-val rank-na">sem área urbana</span>' : `
                    <div class="rank-bar rank-bar-urb" style="width:${Math.max(0.5, r.urb)}%"></div>
                    <span class="rank-val">${fmtInd(r.urb, ind)}</span>`}
                </div>
            </div>`).join('') || '<p class="catalog-intro">Sem dados para este indicador.</p>';
        box.querySelectorAll('.rank-row').forEach(row => {
            row.addEventListener('click', () => {
                const cira = Number(row.getAttribute('data-cira'));
                saneamentoParts.areasRA.eachLayer(l => {
                    if (l.feature.properties.ra_cira === cira) map.fitBounds(l.getBounds(), { padding: [40, 40] });
                });
                modalRanking.classList.remove('active');
            });
        });
    }

    if (btnRanking && modalRanking) {
        btnRanking.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            await ensureLayerLoaded('saneamento_ra');
            if (selRankingInd) selRankingInd.value = saneamentoState.indicador;
            renderRanking();
            modalRanking.classList.add('active');
        });
        if (btnCloseRanking) btnCloseRanking.addEventListener('click', () => modalRanking.classList.remove('active'));
        if (selRankingInd) selRankingInd.addEventListener('change', renderRanking);
    }


    // -------------------------------------------------------------------------
    // 6e. POÇOS CADASTRADOS (SIAGAS / SGB)
    //     dados/POCOS_SIAGAS.geojson gerado por UTILITÁRIOS\censo2022\pocos_siagas.py
    // -------------------------------------------------------------------------
    const POCOS_USO = [
        { label: 'Abastecimento doméstico / múltiplo', color: '#111827', test: u => /dom[ée]stico|m[úu]ltiplo|p[úu]blico/i.test(u || '') },
        { label: 'Irrigação',                          color: '#d946ef', test: u => /irriga/i.test(u || '') },
        { label: 'Industrial',                         color: '#7c2d12', test: u => /industrial/i.test(u || '') },
        { label: 'Outros / sem uso / não informado',   color: '#6b7280', test: () => true }
    ];
    const POCOS_QUAL = [
        { label: 'Dentro do VMP (cor e turbidez)', value: 'Dentro do VMP', color: '#fde68a' },
        { label: 'Acima do VMP',                   value: 'Acima do VMP', color: '#dc2626' },
        { label: 'Sem dados de cor/turbidez',      value: 'Sem dados de cor/turbidez', color: '#9ca3af' }
    ];
    let pocosModo = 'uso';

    function pocosColor(p) {
        if (pocosModo === 'qualidade') return (POCOS_QUAL.find(c => c.value === p.qualidade) || POCOS_QUAL[2]).color;
        const uso = (p.natureza || '').match(/monitoramento/i) && !p.uso ? 'Monitoramento' : p.uso;
        return POCOS_USO.find(c => c.test(uso)).color;
    }

    function pocosStyle(feature) {
        const p = feature.properties || {};
        const destaque = pocosModo === 'qualidade' && p.qualidade !== 'Sem dados de cor/turbidez';
        return { pane: 'panePocos', renderer: canvasPocos, radius: destaque ? 5.5 : 4, weight: 1, color: '#ffffff',
                 opacity: 0.9, fillColor: pocosColor(p), fillOpacity: 0.95 };
    }

    function fmtNum(v, suf, dec) {
        if (v === null || v === undefined) return 'N/D';
        return `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: dec === undefined ? 2 : dec })}${suf || ''}`;
    }

    function pocosPopup(layer) {
        const p = (layer.feature && layer.feature.properties) || {};
        const row = (l, v) => `<div class="gis-prop-row"><span class="gis-prop-label">${l}:</span><span class="gis-prop-value">${v}</span></div>`;
        const temQual = p.dt_coleta || p.cond !== null || p.cor !== null || p.turbidez !== null;
        const qualCls = p.qualidade === 'Acima do VMP' ? ' gis-prop-row-hl' : '';
        return `
            <div class="gis-popup gis-popup-wide">
                <div class="gis-popup-header" style="background:#0f766e;">
                    <i class="fa-solid fa-arrow-down-up-across-line"></i>
                    <div>
                        <h3>Poço ${escapeHtml(p.ponto)}</h3>
                        <span class="gis-popup-header-sub">${escapeHtml(p.natureza || 'Poço')} • SIAGAS/SGB</span>
                    </div>
                </div>
                <div class="gis-popup-body">
                    ${row('Localidade', escapeHtml(p.local || 'N/D'))}
                    ${row('RA', `${escapeHtml(p.ra_nome || 'N/D')} (área ${String(p.zona || '').toLowerCase()})`)}
                    ${row('Uso da água', escapeHtml(p.uso || 'Não informado'))}
                    ${row('Situação', escapeHtml(p.situacao || 'Não informada'))}
                    <div class="gis-popup-section-title">Poço</div>
                    ${row('Profundidade', fmtNum(p.prof_m, ' m', 1))}
                    ${row('Nível estático / dinâmico', `${fmtNum(p.n_est_m, ' m', 1)} / ${fmtNum(p.n_din_m, ' m', 1)}`)}
                    ${row('Vazão específica', fmtNum(p.vaz_esp, ' m³/h/m', 3))}
                    ${row('Perfuração', p.dt_perf ? new Date(p.dt_perf + 'T12:00').toLocaleDateString('pt-BR') : 'N/D')}
                    <div class="gis-popup-section-title">Qualidade da água${p.dt_coleta ? ` • coleta ${new Date(p.dt_coleta + 'T12:00').toLocaleDateString('pt-BR')}` : ''}</div>
                    ${temQual ? `
                    ${row('Condutividade elétrica', fmtNum(p.cond, ' µS/cm', 2))}
                    ${row('Cor aparente', fmtNum(p.cor, ' uH', 2))}
                    ${row('Turbidez', fmtNum(p.turbidez, ' uT', 2))}
                    ${row('Temperatura', fmtNum(p.temp_c, ' °C', 1))}
                    ${p.odor || p.sabor ? row('Odor / sabor', `${escapeHtml(p.odor || 'N/D')} / ${escapeHtml(p.sabor || 'N/D')}`) : ''}
                    <div class="gis-prop-row${qualCls}"><span class="gis-prop-label">Cor e turbidez:</span><span class="gis-prop-value">${escapeHtml(p.qualidade)}</span></div>`
                    : '<div class="gis-popup-note">Sem análise de qualidade cadastrada no SIAGAS.</div>'}
                    <div class="gis-popup-note">VMP (Portaria GM/MS nº 888/2021): cor aparente até 15 uH e turbidez até 5 uT. Sólidos sedimentáveis e suspensos não têm registros no SIAGAS para o DF.</div>
                </div>
            </div>`;
    }

    async function loadPocosLayer() {
        const layer = await loadLayer('pocos', 'dados/POCOS_SIAGAS.geojson', {
            pane: 'panePocos',
            renderer: canvasPocos,
            style: pocosStyle,
            defaultOn: false
        });
        if (layer) layer.bindPopup(pocosPopup, { maxWidth: 360, minWidth: 300 });
        return layer;
    }

    const selPocosCor = document.getElementById('sel-pocos-cor');
    if (selPocosCor) selPocosCor.addEventListener('change', (e) => {
        pocosModo = e.target.value;
        if (layers.pocos) layers.pocos.setStyle(pocosStyle);
        updateLegend();
    });

    function pocosLegendHtml() {
        const classes = pocosModo === 'qualidade' ? POCOS_QUAL : POCOS_USO;
        return `
            <div class="legend-clean-item legend-block">
                <span class="layer-symbol symbol-pocos"></span>
                <span>${getLayerTitle('pocos')}</span>
            </div>
            <div class="legend-ramp">
                <div class="legend-ramp-title">${pocosModo === 'qualidade' ? 'Qualidade da água (cor e turbidez)' : 'Uso da água'}</div>
                ${classes.map(c => `<div class="legend-ramp-row"><span class="legend-swatch legend-swatch-round" style="background:${c.color}"></span>${c.label}</div>`).join('')}
            </div>`;
    }


    // -------------------------------------------------------------------------
    // 6f. ÁREAS PRIORITÁRIAS (índice de vulnerabilidade)
    // -------------------------------------------------------------------------
    const modalPrioridades = document.getElementById('modal-prioridades');
    let prioridadesAba = 'setores';
    let destaqueLayer = null;

    function destacar(geojsonFeature) {
        if (destaqueLayer) map.removeLayer(destaqueLayer);
        destaqueLayer = L.geoJSON(geojsonFeature, { pane: 'paneTools', interactive: false,
            style: { color: '#facc15', weight: 4, opacity: 1, fill: false, dashArray: null } }).addTo(map);
        map.fitBounds(destaqueLayer.getBounds(), { padding: [60, 60], maxZoom: 15 });
        setTimeout(() => { if (destaqueLayer) { map.removeLayer(destaqueLayer); destaqueLayer = null; } }, 9000);
    }

    function barra(v, cor) {
        const w = v === null || v === undefined ? 0 : Math.max(1, Math.min(100, v));
        return `<div class="prio-bar"><div style="width:${w}%;background:${cor}"></div></div>`;
    }

    function renderPrioridades() {
        const box = document.getElementById('prioridades-lista');
        if (!box) return;
        document.querySelectorAll('.prio-tab').forEach(b => b.classList.toggle('active', b.dataset.aba === prioridadesAba));
        let itens = [];
        if (prioridadesAba === 'setores' && saneamentoParts.setores) {
            saneamentoParts.setores.eachLayer(l => {
                const p = l.feature.properties;
                if (p.ivs === null || p.ivs === undefined || !p.dom || p.dom < 20) return;
                itens.push({ l, titulo: `Setor ${p.cd_setor}`, sub: p.ra_nome, p, ivs: p.ivs, dom: p.dom,
                             agua: p.p_s_agua, esg: p.p_esg_inad, lixo: p.p_s_lixo, renda: p.renda_med });
            });
        } else if (saneamentoParts.areasRA) {
            saneamentoParts.areasRA.eachLayer(l => {
                const p = l.feature.properties;
                if (p.ra_ivs === null || p.ra_ivs === undefined) return;
                itens.push({ l, titulo: p.ra_nome, sub: `Área rural • ${fmtInt(p.area_ha)} ha`, p, ivs: p.ra_ivs, dom: p.ra_dom,
                             agua: p.ra_p_agua, esg: p.ra_p_esgin, lixo: p.ra_p_lixo, renda: p.ra_renda });
            });
        }
        itens.sort((a, b) => b.ivs - a.ivs);
        const top = itens.slice(0, prioridadesAba === 'setores' ? 20 : 30);
        box.innerHTML = top.map((it, k) => `
            <div class="prio-card" data-k="${k}" title="Clique para ver no mapa">
                <div class="prio-rank" style="background:${saneamentoColor(it.ivs)}">${k + 1}</div>
                <div class="prio-main">
                    <div class="prio-title">${escapeHtml(it.titulo)}</div>
                    <div class="prio-sub">${escapeHtml(it.sub || '')} • ${fmtInt(it.dom)} domicílios • renda média ${fmtReais(it.renda)}</div>
                    <div class="prio-grid">
                        <span>Sem rede de água</span>${barra(it.agua, '#0055ff')}<b>${fmtPct(it.agua)}</b>
                        <span>Esgoto inadequado</span>${barra(it.esg, '#7c3aed')}<b>${fmtPct(it.esg)}</b>
                        <span>Sem coleta de lixo</span>${barra(it.lixo, '#ea580c')}<b>${fmtPct(it.lixo)}</b>
                    </div>
                </div>
                <div class="prio-ivs"><span>${fmtInd(it.ivs, { indice: true })}</span><small>índice</small></div>
            </div>`).join('') || '<p class="catalog-intro">Sem dados.</p>';
        box.querySelectorAll('.prio-card').forEach(card => {
            card.addEventListener('click', () => {
                const it = top[Number(card.dataset.k)];
                modalPrioridades.classList.remove('active');
                const chk = document.getElementById('chk-saneamento-ra');
                if (chk && !chk.checked) { chk.checked = true; chk.dispatchEvent(new Event('change')); }
                // setores só aparecem (e abrem popup) no modo "Por setor"
                const nivel = prioridadesAba === 'setores' ? 'setor' : 'ra';
                if (saneamentoState.nivel !== nivel) {
                    saneamentoState.nivel = nivel;
                    const radio = document.querySelector(`input[name="saneamento-nivel"][value="${nivel}"]`);
                    if (radio) radio.checked = true;
                    refreshSaneamento();
                }
                destacar(it.l.feature);
                setTimeout(() => it.l.fire('click', { latlng: it.l.getBounds().getCenter() }, true), 700);
            });
        });
    }

    const btnPrioridades = document.getElementById('btn-open-prioridades');
    if (btnPrioridades && modalPrioridades) {
        btnPrioridades.addEventListener('click', async () => {
            modalPrioridades.classList.add('active');
            const box = document.getElementById('prioridades-lista');
            if (box && !saneamentoParts.setores) box.innerHTML = '<p class="catalog-intro">Carregando dados do Censo 2022...</p>';
            await ensureLayerLoaded('saneamento_ra');
            renderPrioridades();
        });
        document.getElementById('btn-close-prioridades').addEventListener('click', () => modalPrioridades.classList.remove('active'));
        document.querySelectorAll('.prio-tab').forEach(b => b.addEventListener('click', () => { prioridadesAba = b.dataset.aba; renderPrioridades(); }));
    }

    // Esc fecha qualquer janela aberta
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
        if (isMeasuring) { isMeasuring = false; map.getContainer().style.cursor = ''; }
    });


    // -------------------------------------------------------------------------
    // 6g. AVISOS: carregamento e "aproxime para ver os lotes"
    // -------------------------------------------------------------------------
    const mapContainerEl = document.querySelector('.map-container') || document.body;
    const toast = document.createElement('div');
    toast.className = 'loading-toast';
    toast.innerHTML = '<span class="spin"></span><span>Carregando camadas...</span>';
    mapContainerEl.appendChild(toast);
    let carregando = 0;
    const _fetch = window.fetch.bind(window);
    window.fetch = (...args) => {
        const url = String(args[0] && args[0].url ? args[0].url : args[0]);
        const conta = /dados\//.test(url) && !/method/i.test(JSON.stringify(args[1] || {}));
        if (conta) { carregando++; toast.classList.remove('oculto'); }
        return _fetch(...args).finally(() => {
            if (conta && --carregando <= 0) { carregando = 0; toast.classList.add('oculto'); }
        });
    };

    const zoomHint = document.createElement('div');
    zoomHint.className = 'zoom-hint oculto';
    zoomHint.textContent = 'Aproxime o mapa para ver o contorno de cada lote';
    mapContainerEl.appendChild(zoomHint);
    function atualizarZoomHint() {
        const ver = layers.ocupacoes && map.hasLayer(layers.ocupacoes) && map.getZoom() >= 13 && map.getZoom() < OCUP_DETAIL_ZOOM;
        zoomHint.classList.toggle('oculto', !ver);
    }
    map.on('zoomend', atualizarZoomHint);


    // Mostra as opções extras (menus) só quando a camada está ligada
    document.querySelectorAll('.layer-control-row.has-sub').forEach(row => {
        const chk = row.querySelector('input[type="checkbox"]');
        if (!chk) return;
        const sync = () => row.classList.toggle('ativa', chk.checked);
        chk.addEventListener('change', sync);
        sync();
    });

    restoreLayerOrder();
    setupLayerDragAndDrop();
    applyLayerOrder();
    populateDownloadCatalog();
    initAllLayers();

    // -------------------------------------------------------------------------
    // 7. CONTROLES DO PAINEL FLUTUANTE (TOGGLES DE CAMADAS & MINIMIZAR)
    // -------------------------------------------------------------------------
    const floatingPanel = document.getElementById('floating-panel');
    const btnMinimizePanel = document.getElementById('btn-minimize-panel');
    const btnReopenPanel = document.getElementById('btn-reopen-panel');
    const btnTogglePanel = document.getElementById('btn-toggle-panel');

    function hidePanel() {
        if (floatingPanel) floatingPanel.classList.add('minimized');
        if (btnReopenPanel) btnReopenPanel.style.display = 'flex';
    }

    function showPanel() {
        if (floatingPanel) floatingPanel.classList.remove('minimized');
        if (btnReopenPanel) btnReopenPanel.style.display = 'none';
    }

    if (btnMinimizePanel) btnMinimizePanel.addEventListener('click', hidePanel);
    if (btnReopenPanel) btnReopenPanel.addEventListener('click', showPanel);
    if (btnTogglePanel) {
        btnTogglePanel.addEventListener('click', () => {
            if (floatingPanel && floatingPanel.classList.contains('minimized')) {
                showPanel();
            } else {
                hidePanel();
            }
        });
    }

    // Espessura das redes conforme o zoom (linhas finas somem na visão geral e grossas poluem de perto)
    const REDES = ['rede_agua_clip', 'rede_agua_full', 'rede_esgoto_clip', 'rede_esgoto_full'];
    function pesoRede(key, z) {
        const base = key.endsWith('_clip') ? 1 : 0.85;
        return base * (z <= 10 ? 1.3 : z <= 12 ? 1.8 : z <= 14 ? 2.4 : 3.2);
    }
    let ultimoPesoZoom = {};
    function ajustarEspessuraRedes() {
        const z = map.getZoom();
        REDES.forEach(k => {
            const lyr = layers[k];
            if (!lyr || !map.hasLayer(lyr)) return;
            const w = pesoRede(k, z);
            if (ultimoPesoZoom[k] === w) return;
            ultimoPesoZoom[k] = w;
            lyr.setStyle({ weight: w });
        });
    }
    map.on('zoomend', ajustarEspessuraRedes);
    map.on('layeradd', (ev) => { if (REDES.some(k => layers[k] === ev.layer)) { REDES.forEach(k => { if (layers[k] === ev.layer) delete ultimoPesoZoom[k]; }); setTimeout(ajustarEspessuraRedes, 0); } });

    // Checkboxes das camadas
    const layerCheckboxes = {
        limite_df: 'chk-limite-df',
        rede_agua_clip: 'chk-rede-agua-clip',
        rede_esgoto_clip: 'chk-rede-esgoto-clip',
        zona_rural: 'chk-zona-rural',
        assentamentos: 'chk-assentamentos',
        ocupacoes: 'chk-ocupacoes',
        ra: 'chk-ra',
        rede_agua_full: 'chk-rede-agua-full',
        rede_esgoto_full: 'chk-rede-esgoto-full',
        saneamento_ra: 'chk-saneamento-ra',
        pocos: 'chk-pocos',
        papa_entulho: 'chk-papa-entulho',
        drenagem: 'chk-drenagem',
        assent_ocup: 'chk-assent-ocup'
    };

    // Camadas que só são baixadas quando o usuário liga (ou dá zoom)
    const LAZY_LOADERS = {
        rede_agua_full: () => loadLayer('rede_agua_full', 'dados/web/rede_agua_urbana.json', {
            pane: 'paneAguaFull',
            renderer: canvasAguaFull,
            style: layerStyles.rede_agua_full,
            defaultOn: false
        }),
        rede_esgoto_full: () => loadLayer('rede_esgoto_full', 'dados/web/rede_esgoto_urbana.json', {
            pane: 'paneEsgotoFull',
            renderer: canvasEsgotoFull,
            style: layerStyles.rede_esgoto_full,
            defaultOn: false
        }),
        saneamento_ra: () => loadSaneamentoLayer(),
        pocos: () => loadPocosLayer(),
        drenagem: () => loadDrenagemLayer(),
        assent_ocup: () => loadAssentOcupLayer(),
        papa_entulho: () => loadLayer('papa_entulho', 'dados/PAPA_ENTULHOS_SLU.geojson', {
            pane: 'panePapaEntulho',
            defaultOn: false,
            pointToLayer: (f, latlng) => L.marker(latlng, {
                pane: 'panePapaEntulho',
                icon: L.divIcon({ className: 'papa-icon', html: '<i class="fa-solid fa-dumpster"></i>', iconSize: [24, 24], iconAnchor: [12, 12] })
            }),
            onEachFeature: (f, layer) => {
                const p = f.properties || {};
                layer.bindPopup(`
                    <div class="gis-popup">
                        <div class="gis-popup-header" style="background:#78350f;">
                            <i class="fa-solid fa-dumpster"></i>
                            <div><h3>Papa-Entulho nº ${escapeHtml(p.numero)}</h3><span class="gis-popup-header-sub">${escapeHtml(p.regiao)} • SLU/DF</span></div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row"><span class="gis-prop-label">Endereço:</span><span class="gis-prop-value">${escapeHtml(p.endereco)}</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Funcionamento:</span><span class="gis-prop-value">${escapeHtml(p.horario)}</span></div>
                            <div class="gis-prop-row"><span class="gis-prop-label">Limite:</span><span class="gis-prop-value">${escapeHtml(p.limite)}</span></div>
                            <div class="gis-popup-note">Recebe entulho de obra, móveis velhos, poda, recicláveis e óleo de cozinha. Não recebe lixo orgânico, eletrônicos nem resíduos de saúde.</div>
                        </div>
                    </div>`);
            }
        })
    };
    const lazyLoading = {};
    function ensureLayerLoaded(key) {
        if (layers[key] || !LAZY_LOADERS[key]) return Promise.resolve(layers[key]);
        if (!lazyLoading[key]) {
            setRowLoading(key, true);
            lazyLoading[key] = LAZY_LOADERS[key]().finally(() => setRowLoading(key, false));
        }
        return lazyLoading[key];
    }
    function setRowLoading(key, on) {
        const row = document.querySelector(`.layer-control-row[data-layer="${key}"]`);
        if (row) row.classList.toggle('loading', on);
    }

    Object.entries(layerCheckboxes).forEach(([key, chkId]) => {
        const chk = document.getElementById(chkId);
        if (chk) {
            chk.addEventListener('change', async (e) => {
                const checked = e.target.checked;
                
                if (checked && !layers[key]) {
                    await ensureLayerLoaded(key);
                }

                if (layers[key]) {
                    if (e.target.checked && camadaPermitida(key)) {
                        layers[key].addTo(map);
                    } else {
                        map.removeLayer(layers[key]);
                    }
                    updateLegend();
                }
            });
        }
    });

    document.querySelectorAll('.btn-zoom').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const key = btn.getAttribute('data-zoom');
            if (!layers[key]) await ensureLayerLoaded(key);
            if (!layers[key]) return;
            if (!map.hasLayer(layers[key])) {
                const chk = document.getElementById(layerCheckboxes[key] || '');
                if (chk) chk.checked = true;
                layers[key].addTo(map);
                updateLegend();
            }
            map.fitBounds(layers[key].getBounds(), { padding: [30, 30] });
        });
    });

    document.querySelectorAll('.btn-dl').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const key = btn.getAttribute('data-dl');
            if (key) downloadFile(getShapefileUrl(key), `${getLayerTitle(key)}.zip`);
        });
    });

    function downloadFile(url, filename) {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    }

    // -------------------------------------------------------------------------
    // 8. TABS DO PAINEL FLUTUANTE
    // -------------------------------------------------------------------------
    const tabButtons = document.querySelectorAll('.floating-tabs .tab-btn');
    const tabContents = document.querySelectorAll('.panel-content-scroll');

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-tab');
            tabButtons.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            btn.classList.add('active');
            const target = document.getElementById(targetId);
            if (target) target.classList.add('active');
        });
    });

    // -------------------------------------------------------------------------
    // 9. LEGENDA DINÂMICA
    // -------------------------------------------------------------------------
    function updateLegend() {
        const legendContainer = document.getElementById('legend-dynamic-content');
        if (!legendContainer) return;

        const avisoZona = filtroZona === 'todas' ? '' : `<div class="legend-filtro legend-ramp-title"><i class="fa-solid fa-filter"></i> Mostrando só a zona ${filtroZona} (Zona Rural do PDOT)</div>`;
        const html = avisoZona + getPanelOrder()
            .filter(key => layers[key] && map.hasLayer(layers[key]))
            .map(key => key === 'saneamento_ra' ? saneamentoLegendHtml() : key === 'ocupacoes' ? ocupLegendHtml() : key === 'pocos' ? pocosLegendHtml() : key === 'drenagem' ? drenagemLegendHtml() : key === 'assent_ocup' ? assentOcupLegendHtml() : `
                <div class="legend-clean-item">
                    <span class="layer-symbol ${LAYER_INFO[key].symbol}"></span>
                    <span>${getLayerTitle(key)}</span>
                </div>
            `).join('');

        legendContainer.innerHTML = html || `<div style="text-align: center; color: #94a3b8; padding: 1.5rem;">Nenhuma camada visível.</div>`;
    }

    // -------------------------------------------------------------------------
    // 10. DOWNLOAD CATALOG
    // -------------------------------------------------------------------------
    function populateDownloadCatalog() {
        const catalogList = document.getElementById('download-cards-list');
        const modalCatalogGrid = document.getElementById('modal-catalog-grid');

        const cardsHtml = LAYER_ORDER.filter(key => !LAYER_INFO[key].semDownload).map(key => {
            const title = getLayerTitle(key);
            return `
            <div class="download-card">
                <div class="dl-card-header">
                    <span class="dl-card-title">${title}</span>
                    <span class="dl-badge-format" data-size-for="${key}">SHP</span>
                </div>
                <p class="dl-card-desc">${LAYER_INFO[key].desc}</p>
                <a href="${getShapefileUrl(key)}" download="${title}.zip" class="dl-card-btn">
                    <i class="fa-solid fa-download"></i> Baixar Shapefile
                </a>
            </div>`;
        }).join('');

        if (catalogList) catalogList.innerHTML = cardsHtml;
        if (modalCatalogGrid) modalCatalogGrid.innerHTML = cardsHtml;

        // Tamanho real de cada .zip, lido do servidor (nunca fica desatualizado)
        LAYER_ORDER.filter(key => !LAYER_INFO[key].semDownload).forEach(async key => {
            let label = 'SHP';
            try {
                const resp = await fetch(getShapefileUrl(key), { method: 'HEAD', cache: 'no-store' });
                const bytes = Number(resp.headers.get('Content-Length'));
                if (!resp.ok) label = 'SHP · indisponível';
                else if (bytes) label = bytes < 1048576 ? `SHP · ${Math.max(1, Math.round(bytes / 1024))} KB` : `SHP · ${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
            } catch (err) { /* mantém 'SHP' */ }
            document.querySelectorAll(`[data-size-for="${key}"]`).forEach(el => { el.textContent = label; });
        });
    }

    // -------------------------------------------------------------------------
    // 11. TABELA DE ATRIBUTOS
    // -------------------------------------------------------------------------
    const tableSelect = document.getElementById('table-layer-select');
    const tableSearch = document.getElementById('table-search-input');
    const tableHead = document.getElementById('gis-table-head');
    const tableBody = document.getElementById('gis-table-body');
    const tableMetaInfo = document.getElementById('table-meta-info');
    const btnExportCsv = document.getElementById('btn-export-csv');

    let currentTableData = [];
    let currentTableHeaders = [];

    function renderAttributeTable(layerKey) {
        const raw = rawLayerData[layerKey];
        if (!raw || !raw.features || raw.features.length === 0) {
            if (tableMetaInfo) tableMetaInfo.textContent = 'Nenhuma feição disponível nesta camada.';
            if (tableHead) tableHead.innerHTML = '';
            if (tableBody) tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 2rem;">Camada ainda não carregada.</td></tr>';
            return;
        }

        const features = raw.features;
        const keysSet = new Set();
        features.slice(0, 50).forEach(f => {
            if (f.properties) Object.keys(f.properties).forEach(k => keysSet.add(k));
        });
        currentTableHeaders = Array.from(keysSet);
        currentTableData = features;

        renderFilteredTableRows('');
    }

    function renderFilteredTableRows(searchTerm) {
        if (!tableHead || !tableBody) return;

        const term = searchTerm.toLowerCase().trim();
        const filtered = term ? currentTableData.filter(f => {
            return currentTableHeaders.some(h => {
                const val = f.properties ? String(f.properties[h] || '').toLowerCase() : '';
                return val.includes(term);
            });
        }) : currentTableData;

        tableHead.innerHTML = `<tr>${currentTableHeaders.map(h => `<th>${h}</th>`).join('')}</tr>`;

        const displayRows = filtered.slice(0, 100);
        tableBody.innerHTML = displayRows.map(f => `
            <tr>${currentTableHeaders.map(h => `<td>${f.properties ? (f.properties[h] !== null && f.properties[h] !== undefined ? f.properties[h] : '') : ''}</td>`).join('')}</tr>
        `).join('');

        if (tableMetaInfo) {
            tableMetaInfo.innerHTML = `Exibindo <strong>${displayRows.length}</strong> de <strong>${filtered.length}</strong> registros (Total: ${currentTableData.length}).`;
        }
    }

    if (tableSelect) {
        tableSelect.addEventListener('change', async (e) => {
            const key = e.target.value;
            if (!rawLayerData[key]) {
                if (tableMetaInfo) tableMetaInfo.textContent = 'Carregando camada...';
                await ensureLayerLoaded(key);
            }
            if (tableSelect.value !== key) return;
            renderAttributeTable(key);
            if (tableSearch) tableSearch.value = '';
        });
    }

    if (tableSearch) {
        tableSearch.addEventListener('input', (e) => {
            renderFilteredTableRows(e.target.value);
        });
    }

    if (btnExportCsv) {
        btnExportCsv.addEventListener('click', () => {
            if (!currentTableData || currentTableData.length === 0) return;

            let csvContent = 'data:text/csv;charset=utf-8,\uFEFF';
            csvContent += currentTableHeaders.join(';') + '\r\n';

            currentTableData.forEach(f => {
                const row = currentTableHeaders.map(h => {
                    let val = f.properties ? f.properties[h] : '';
                    if (val === null || val === undefined) val = '';
                    val = String(val).replace(/"/g, '""');
                    return `"${val}"`;
                });
                csvContent += row.join(';') + '\r\n';
            });

            const encodedUri = encodeURI(csvContent);
            const link = document.createElement('a');
            link.setAttribute('href', encodedUri);
            link.setAttribute('download', `tabela_atributos_${tableSelect ? tableSelect.value : 'export'}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        });
    }

    // -------------------------------------------------------------------------
    // 12. FERRAMENTA DE MEDIÇÃO
    // -------------------------------------------------------------------------
    let measurePoints = [];
    let measureMarkers = [];
    let measureLine = null;
    let measurePolygon = null;
    let measureMode = 'dist';
    let isMeasuring = false;

    const modalMeasure = document.getElementById('modal-measure');
    const btnMeasure = document.getElementById('btn-measure');
    const btnCloseMeasure = document.getElementById('btn-close-measure');
    const btnMeasureDist = document.getElementById('btn-measure-dist');
    const btnMeasureArea = document.getElementById('btn-measure-area');
    const btnClearMeasure = document.getElementById('btn-clear-measure');
    const measureValDisplay = document.getElementById('measure-val-display');

    if (btnMeasure && modalMeasure) {
        btnMeasure.addEventListener('click', () => {
            modalMeasure.classList.add('active');
            isMeasuring = true;
            map.getContainer().style.cursor = 'crosshair';
        });

        if (btnCloseMeasure) {
            btnCloseMeasure.addEventListener('click', () => {
                modalMeasure.classList.remove('active');
                isMeasuring = false;
                map.getContainer().style.cursor = '';
            });
        }
    }

    if (btnMeasureDist && btnMeasureArea) {
        btnMeasureDist.addEventListener('click', () => {
            measureMode = 'dist';
            btnMeasureDist.classList.add('active');
            btnMeasureArea.classList.remove('active');
            clearMeasurement();
        });

        btnMeasureArea.addEventListener('click', () => {
            measureMode = 'area';
            btnMeasureArea.classList.add('active');
            btnMeasureDist.classList.remove('active');
            clearMeasurement();
        });
    }

    if (btnClearMeasure) {
        btnClearMeasure.addEventListener('click', clearMeasurement);
    }

    function clearMeasurement() {
        measurePoints = [];
        measureMarkers.forEach(m => map.removeLayer(m));
        measureMarkers = [];
        if (measureLine) map.removeLayer(measureLine);
        if (measurePolygon) map.removeLayer(measurePolygon);
        measureLine = null;
        measurePolygon = null;
        if (measureValDisplay) measureValDisplay.textContent = 'Clique no mapa para iniciar';
    }

    map.on('click', (e) => {
        if (!isMeasuring) return;

        const pt = e.latlng;
        measurePoints.push(pt);

        const marker = L.circleMarker(pt, {
            pane: 'paneTools',
            radius: 5,
            color: '#0055ff',
            fillColor: '#ffffff',
            fillOpacity: 1
        }).addTo(map);
        measureMarkers.push(marker);

        if (measureMode === 'dist') {
            if (measureLine) map.removeLayer(measureLine);
            measureLine = L.polyline(measurePoints, { pane: 'paneTools', color: '#0055ff', weight: 2.5, dashArray: '5, 5' }).addTo(map);

            let totalDistMeters = 0;
            for (let i = 0; i < measurePoints.length - 1; i++) {
                totalDistMeters += measurePoints[i].distanceTo(measurePoints[i + 1]);
            }

            if (measureValDisplay) {
                if (totalDistMeters >= 1000) {
                    measureValDisplay.textContent = `${(totalDistMeters / 1000).toFixed(2)} km (${totalDistMeters.toFixed(0)} m)`;
                } else {
                    measureValDisplay.textContent = `${totalDistMeters.toFixed(1)} m`;
                }
            }
        } else if (measureMode === 'area') {
            if (measurePolygon) map.removeLayer(measurePolygon);
            measurePolygon = L.polygon(measurePoints, {
                pane: 'paneTools',
                color: '#ffd700',
                fillColor: '#ffd700',
                fillOpacity: 0.3
            }).addTo(map);

            if (measurePoints.length >= 3 && measureValDisplay) {
                const areaSqm = calculatePolygonArea(measurePoints);
                const areaHa = areaSqm / 10000;
                measureValDisplay.textContent = `${areaHa.toFixed(2)} ha (${areaSqm.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m²)`;
            }
        }
    });

    function calculatePolygonArea(latlngs) {
        if (latlngs.length < 3) return 0;
        let area = 0;
        const R = 6378137;
        for (let i = 0; i < latlngs.length; i++) {
            const p1 = latlngs[i];
            const p2 = latlngs[(i + 1) % latlngs.length];
            const x1 = (p1.lng * Math.PI) / 180;
            const y1 = (p1.lat * Math.PI) / 180;
            const x2 = (p2.lng * Math.PI) / 180;
            const y2 = (p2.lat * Math.PI) / 180;
            area += (x2 - x1) * (2 + Math.sin(y1) + Math.sin(y2));
        }
        return Math.abs((area * R * R) / 2.0);
    }

    // -------------------------------------------------------------------------
    // 13. MODAIS & NAVEGAÇÃO
    // -------------------------------------------------------------------------
    const modalTable = document.getElementById('modal-table');
    const btnOpenTable = document.getElementById('btn-open-table');
    const btnCloseTable = document.getElementById('btn-close-table');

    if (btnOpenTable && modalTable) {
        btnOpenTable.addEventListener('click', () => modalTable.classList.add('active'));
        if (btnCloseTable) btnCloseTable.addEventListener('click', () => modalTable.classList.remove('active'));
    }

    const modalCatalog = document.getElementById('modal-catalog');
    const btnOpenCatalog = document.getElementById('btn-open-catalog');
    const btnCloseCatalog = document.getElementById('btn-close-catalog');

    if (btnOpenCatalog && modalCatalog) {
        btnOpenCatalog.addEventListener('click', () => modalCatalog.classList.add('active'));
        if (btnCloseCatalog) btnCloseCatalog.addEventListener('click', () => modalCatalog.classList.remove('active'));
    }

    const btnOpenInfo = document.getElementById('btn-open-info');
    if (btnOpenInfo) {
        btnOpenInfo.addEventListener('click', () => {
            showPanel();
            const sobreTabBtn = document.querySelector('.floating-tabs [data-tab="tab-sobre"]');
            if (sobreTabBtn) sobreTabBtn.click();
        });
    }

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.remove('active');
                if (overlay.id === 'modal-measure') {
                    isMeasuring = false;
                    map.getContainer().style.cursor = '';
                }
            }
        });
    });

    const btnFullscreen = document.getElementById('btn-fullscreen');
    if (btnFullscreen) {
        btnFullscreen.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(err => console.log(err));
            } else {
                document.exitFullscreen();
            }
        });
    }

    const btnHomeExtent = document.getElementById('btn-home-extent');
    if (btnHomeExtent) {
        btnHomeExtent.addEventListener('click', () => {
            if (layers.limite_df) {
                map.fitBounds(layers.limite_df.getBounds(), { padding: window.innerWidth <= 640 ? [6, 6] : [20, 20] });
            } else {
                map.setView(DF_CENTER, DEFAULT_ZOOM);
            }
        });
    }

    const btnZoomRural = document.getElementById('btn-zoom-rural');
    if (btnZoomRural) {
        btnZoomRural.addEventListener('click', () => {
            if (layers.zona_rural) {
                map.fitBounds(layers.zona_rural.getBounds(), { padding: [30, 30] });
            }
        });
    }

    const btnGeolocate = document.getElementById('btn-geolocate');
    if (btnGeolocate) {
        btnGeolocate.addEventListener('click', () => {
            map.locate({ setView: true, maxZoom: 15 });
        });
        map.on('locationfound', (e) => {
            L.circleMarker(e.latlng, { pane: 'paneTools', radius: 7, color: '#0055ff', fillColor: '#38bdf8', fillOpacity: 0.85 })
                .addTo(map)
                .bindPopup('Sua Localização')
                .openPopup();
        });
    }

    // -------------------------------------------------------------------------
    // 14. IDENTIFICAÇÃO EM TEMPO REAL DA RA AO PASSAR O CURSOR
    // -------------------------------------------------------------------------
    const mouseCoordsDisplay = document.getElementById('mouse-coords');
    const currentZoomDisplay = document.getElementById('current-zoom');
    const hoverRaName = document.getElementById('hover-ra-name');

    function isPointInRing(pt, ring) {
        const x = pt[0], y = pt[1];
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1];
            const xj = ring[j][0], yj = ring[j][1];
            const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    function isPointInFeature(pt, feature) {
        const geom = feature.geometry;
        if (!geom) return false;
        // Dentro do anel externo e fora dos buracos
        const inPolygon = rings => rings.length > 0 && isPointInRing(pt, rings[0]) &&
            !rings.slice(1).some(hole => isPointInRing(pt, hole));
        if (geom.type === 'Polygon') return inPolygon(geom.coordinates);
        if (geom.type === 'MultiPolygon') return geom.coordinates.some(inPolygon);
        return false;
    }

    // Retângulo envolvente de cada RA: descarta rápido as RAs longe do cursor
    let raBounds = [];
    function precomputeRABounds() {
        const feats = (rawLayerData['ra'] && rawLayerData['ra'].features) || [];
        raBounds = feats.map(f => {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            const walk = c => {
                if (typeof c[0] === 'number') {
                    if (c[0] < minX) minX = c[0]; if (c[0] > maxX) maxX = c[0];
                    if (c[1] < minY) minY = c[1]; if (c[1] > maxY) maxY = c[1];
                } else c.forEach(walk);
            };
            if (f.geometry) walk(f.geometry.coordinates);
            return [minX, minY, maxX, maxY];
        });
    }

    function getRAAtLatLng(latlng) {
        if (!rawLayerData['ra'] || !rawLayerData['ra'].features) return null;
        const pt = [latlng.lng, latlng.lat];
        const feats = rawLayerData['ra'].features;
        for (let i = 0; i < feats.length; i++) {
            const b = raBounds[i];
            if (b && (pt[0] < b[0] || pt[0] > b[2] || pt[1] < b[1] || pt[1] > b[3])) continue;
            const feature = feats[i];
            if (isPointInFeature(pt, feature)) return feature;
        }
        return null;
    }

    // Destaque + tooltip "Águas Claras - RA XX" da RA sob o cursor
    const raTooltip = L.tooltip({ direction: 'top', offset: [0, -10], className: 'ra-tooltip-clean' });
    let hoveredRALayer = null;

    function clearRAHover() {
        if (hoveredRALayer) hoveredRALayer.setStyle(layerStyles.ra);
        hoveredRALayer = null;
        map.closeTooltip(raTooltip);
    }

    map.on('mousemove', (e) => {
        if (mouseCoordsDisplay) {
            mouseCoordsDisplay.innerHTML = `<i class="fa-regular fa-compass"></i> Lat: ${e.latlng.lat.toFixed(4)} | Lon: ${e.latlng.lng.toFixed(4)}`;
        }
        const raFeature = getRAAtLatLng(e.latlng);
        const raName = raFeature ? getFormattedRAName(raFeature.properties) : null;
        if (hoverRaName) {
            hoverRaName.innerHTML = raName ? `RA: <strong>${raName}</strong>` : `Região Administrativa: Passe o cursor`;
        }

        const raVisible = layers.ra && map.hasLayer(layers.ra);
        if (raVisible && raFeature && !isMeasuring) {
            const raLayer = raLayerByFeature.get(raFeature);
            if (raLayer !== hoveredRALayer) {
                if (hoveredRALayer) hoveredRALayer.setStyle(layerStyles.ra);
                if (raLayer) raLayer.setStyle(layerStyles.ra_hover);
                hoveredRALayer = raLayer || null;
            }
            raTooltip.setLatLng(e.latlng).setContent(raName);
            if (!map.hasLayer(raTooltip)) map.openTooltip(raTooltip);
        } else {
            clearRAHover();
        }
    });

    map.on('mouseout', clearRAHover);

    // -------------------------------------------------------------------------
    // 15. IDENTIFICAÇÃO POR CLIQUE (respeita a ordem do painel)
    // -------------------------------------------------------------------------
    const CLICKABLE_LAYERS = new Set(['rede_agua_clip', 'rede_esgoto_clip', 'assentamentos', 'ocupacoes',
                                      'ra', 'rede_agua_full', 'rede_esgoto_full', 'saneamento_ra', 'pocos', 'drenagem', 'assent_ocup']);

    function findFeatureLayerAt(group, layerPoint) {
        const subs = group._layers;
        for (const id in subs) {
            const l = subs[id];
            if (l._layers) {
                const inner = findFeatureLayerAt(l, layerPoint);
                if (inner) return inner;
                continue;
            }
            if (l._pxBounds && l._containsPoint && l._pxBounds.contains(layerPoint) && l._containsPoint(layerPoint)) return l;
        }
        return null;
    }

    map.on('click', async (e) => {
        if (isMeasuring) return;
        // As RAs cobrem o DF inteiro: ficam por último, só quando nenhuma outra feição foi clicada
        const ordem = getPanelOrder().filter(k => k !== 'ra').concat('ra');
        for (const key of ordem) {
            const group = layers[key];
            if (!CLICKABLE_LAYERS.has(key) || !group || !map.hasLayer(group)) continue;
            if (group.hitTest) {
                if (await group.hitTest(e)) return;
                continue;
            }
            const hit = findFeatureLayerAt(group, e.layerPoint);
            if (hit) {
                hit.fire('click', {
                    latlng: e.latlng,
                    layerPoint: e.layerPoint,
                    containerPoint: e.containerPoint,
                    originalEvent: e.originalEvent
                }, true);
                return;
            }
        }
    });

    map.on('zoomend', () => {
        if (currentZoomDisplay) {
            currentZoomDisplay.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> Zoom: ${map.getZoom()}`;
        }
    });

    // -------------------------------------------------------------------------
    // 6i. EXPORTAR MAPA (PNG ou PDF) com título, legenda, escala, norte e fontes
    //     Desenha num canvas os blocos do mapa de fundo e as camadas (todas em canvas);
    //     o PDF é montado à mão com a imagem JPEG (sem bibliotecas externas).
    // -------------------------------------------------------------------------
    const modalExport = document.getElementById('modal-export');
    const btnOpenExport = document.getElementById('btn-open-export');
    if (btnOpenExport && modalExport) {
        btnOpenExport.addEventListener('click', () => modalExport.classList.add('active'));
        document.getElementById('btn-close-export').addEventListener('click', () => modalExport.classList.remove('active'));
        document.getElementById('btn-export-gerar').addEventListener('click', gerarExportacao);
    }

    function paneZ(el) {
        let z = 0, mult = 1;
        // soma os z-index dos panes (pane do Leaflet dentro de pane) para ordenar
        const chain = [];
        for (let p = el.parentElement; p && p !== map.getContainer(); p = p.parentElement) {
            if (p.classList && p.classList.contains('leaflet-pane')) chain.unshift(parseInt(getComputedStyle(p).zIndex) || 0);
        }
        chain.forEach(v => { z = z * 1000 + v; mult *= 1000; });
        return z;
    }

    function desenharMapa(ctx, ox, oy, s) {
        const box = map.getContainer().getBoundingClientRect();
        const els = [...map.getContainer().querySelectorAll('.leaflet-pane img.leaflet-tile, .leaflet-pane canvas, .leaflet-marker-pane .papa-icon')]
            .filter(el => getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none');
        const itens = els.map((el, i) => ({ el, i, z: paneZ(el) })).sort((a, b) => a.z - b.z || a.i - b.i);
        let tainted = false;
        for (const { el } of itens) {
            const r = el.getBoundingClientRect();
            if (r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom || !r.width) continue;
            const x = ox + (r.left - box.left) * s, y = oy + (r.top - box.top) * s;
            if (el.classList.contains('papa-icon')) {
                ctx.beginPath(); ctx.arc(x + r.width * s / 2, y + r.height * s / 2, r.width * s / 2, 0, 2 * Math.PI);
                ctx.fillStyle = '#78350f'; ctx.fill(); ctx.lineWidth = 2 * s; ctx.strokeStyle = '#fff'; ctx.stroke();
                continue;
            }
            if (el.tagName === 'IMG' && (!el.complete || !el.naturalWidth)) continue;
            const op = parseFloat(getComputedStyle(el.closest('.leaflet-layer') || el).opacity);
            ctx.globalAlpha = isNaN(op) ? 1 : op;
            try { ctx.drawImage(el, x, y, r.width * s, r.height * s); } catch (e) { tainted = true; }
            ctx.globalAlpha = 1;
        }
        return tainted;
    }

    function quebrarTexto(ctx, texto, largura) {
        const linhas = []; let atual = '';
        String(texto).split(/\s+/).forEach(p => {
            const t = atual ? atual + ' ' + p : p;
            if (ctx.measureText(t).width > largura && atual) { linhas.push(atual); atual = p; } else atual = t;
        });
        if (atual) linhas.push(atual);
        return linhas;
    }

    // Cores muito claras (feitas para o painel escuro) somem no papel branco
    function claro(cor) {
        const m = String(cor).match(/\d+(\.\d+)?/g);
        if (!m || m.length < 3) return false;
        const [r, g, b] = m.map(Number);
        return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.85;
    }
    // Desenha o símbolo de um item da legenda a partir do estilo do elemento da legenda
    function desenharSimbolo(ctx, el, x, y, s) {
        const cs = getComputedStyle(el);
        const w = Math.min(parseFloat(cs.width) || 16, 22) * s, hCss = parseFloat(cs.height);
        const h = Math.min(isNaN(hCss) ? 12 : Math.max(hCss, 0), 14) * s;
        const cy = y + 7 * s;
        const bt = parseFloat(cs.borderTopWidth) || 0;
        if (h <= 2 * s && bt) { // linha (tracejada/pontilhada/contínua)
            ctx.save(); ctx.strokeStyle = claro(cs.borderTopColor) ? '#111827' : cs.borderTopColor; ctx.lineWidth = Math.max(2, bt) * s;
            ctx.setLineDash(cs.borderTopStyle === 'dashed' ? [5 * s, 3 * s] : cs.borderTopStyle === 'dotted' ? [2 * s, 2 * s] : []);
            ctx.beginPath(); ctx.moveTo(x, cy); ctx.lineTo(x + 20 * s, cy); ctx.stroke(); ctx.restore();
            return;
        }
        const hh = Math.max(h, 3 * s), yy = cy - hh / 2;
        const redondo = cs.borderRadius && cs.borderRadius.includes('50%');
        ctx.save();
        ctx.beginPath();
        if (redondo) ctx.arc(x + w / 2, cy, Math.min(w, hh) / 2, 0, 2 * Math.PI); else ctx.rect(x, yy, w, hh);
        const bg = cs.backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
            ctx.fillStyle = bg; ctx.fill();
            if (claro(bg) && !bt) { ctx.lineWidth = 1 * s; ctx.strokeStyle = '#9ca3af'; ctx.stroke(); }
        }
        if (el.classList.contains('symbol-hatch')) {
            ctx.save(); ctx.clip(); ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.2 * s;
            for (let k = -hh; k < w + hh; k += 4 * s) { ctx.beginPath(); ctx.moveTo(x + k, yy + hh); ctx.lineTo(x + k + hh, yy); ctx.stroke(); }
            ctx.restore();
        }
        if (bt && cs.borderTopStyle !== 'none') { ctx.lineWidth = Math.min(bt, 3) * s; ctx.strokeStyle = cs.borderTopColor; ctx.stroke(); }
        ctx.restore();
    }

    function itensLegenda() {
        const box = document.getElementById('legend-dynamic-content');
        const out = [];
        if (!box) return out;
        box.querySelectorAll('.legend-clean-item, .legend-ramp-title, .legend-ramp-row').forEach(el => {
            if (el.classList.contains('legend-ramp-title')) { out.push({ tipo: 'sub', texto: el.textContent.trim() }); return; }
            const sym = el.querySelector('.layer-symbol, .legend-swatch, .legend-line-dashed, .legend-line-solid, .legend-line-dotted, span[class^="legend-"]');
            out.push({ tipo: el.classList.contains('legend-ramp-row') ? 'classe' : 'camada', sym, texto: el.textContent.trim() });
        });
        return out;
    }

    function escalaGrafica(ctx, x, y, s) {
        const size = map.getSize(), c = L.point(size.x / 2, size.y / 2);
        const mpp = map.distance(map.containerPointToLatLng(c), map.containerPointToLatLng(c.add([100, 0]))) / 100;
        const alvo = mpp * 120;
        const pot = Math.pow(10, Math.floor(Math.log10(alvo)));
        const nice = [5, 2, 1].map(k => k * pot).find(v => v <= alvo) || pot;
        const px = nice / mpp * s;
        const rot = nice >= 1000 ? `${(nice / 1000).toLocaleString('pt-BR')} km` : `${nice} m`;
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(x - 8 * s, y - 22 * s, px + 16 * s + 50 * s, 34 * s);
        ctx.fillStyle = '#111827';
        ctx.fillRect(x, y, px / 2, 5 * s); ctx.strokeStyle = '#111827'; ctx.lineWidth = 1 * s; ctx.strokeRect(x, y, px, 5 * s);
        ctx.font = `${11 * s}px Inter, Arial, sans-serif`; ctx.textBaseline = 'bottom';
        ctx.fillText('0', x - 3 * s, y - 2 * s); ctx.fillText(rot, x + px - ctx.measureText(rot).width / 2, y - 2 * s);
        ctx.restore();
    }

    function rosaNorte(ctx, x, y, s) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(x, y, 22 * s, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath(); ctx.moveTo(x, y - 16 * s); ctx.lineTo(x + 7 * s, y + 8 * s); ctx.lineTo(x, y + 3 * s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#9ca3af';
        ctx.beginPath(); ctx.moveTo(x, y - 16 * s); ctx.lineTo(x - 7 * s, y + 8 * s); ctx.lineTo(x, y + 3 * s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#111827'; ctx.font = `bold ${10 * s}px Inter, Arial, sans-serif`; ctx.textAlign = 'center';
        ctx.fillText('N', x, y + 18 * s);
        ctx.restore();
    }

    function montarImagem(titulo, comLegenda) {
        const s = 2;
        const size = map.getSize();
        const mapW = size.x * s, mapH = size.y * s;
        const legW = comLegenda ? 300 * s : 0;
        const headH = 64 * s, footH = 46 * s, pad = 16 * s;
        const W = mapW + legW + pad * (comLegenda ? 3 : 2);
        // altura mínima para caber a legenda
        const tmp = document.createElement('canvas').getContext('2d');
        tmp.font = `${11 * s}px Inter, Arial, sans-serif`;
        const leg = comLegenda ? itensLegenda() : [];
        let legH = 30 * s;
        leg.forEach(it => { legH += quebrarTexto(tmp, it.texto, legW - 40 * s).length * 14 * s + 6 * s; });
        const H = headH + Math.max(mapH, legH) + footH + pad;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
        // cabeçalho
        ctx.fillStyle = '#003366'; ctx.fillRect(0, 0, W, headH - 8 * s);
        ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${20 * s}px Inter, Arial, sans-serif`;
        ctx.fillText(titulo, pad, 22 * s);
        ctx.font = `${11 * s}px Inter, Arial, sans-serif`;
        ctx.fillText('Geoportal de Saneamento Rural do DF • PIBIC – Universidade de Brasília', pad, 44 * s);
        // mapa
        const mx = pad, my = headH;
        ctx.save(); ctx.beginPath(); ctx.rect(mx, my, mapW, mapH); ctx.clip();
        ctx.fillStyle = '#e5e7eb'; ctx.fillRect(mx, my, mapW, mapH);
        const tainted = desenharMapa(ctx, mx, my, s);
        ctx.restore();
        ctx.strokeStyle = '#111827'; ctx.lineWidth = 1 * s; ctx.strokeRect(mx, my, mapW, mapH);
        rosaNorte(ctx, mx + mapW - 34 * s, my + 34 * s, s);
        escalaGrafica(ctx, mx + 18 * s, my + mapH - 18 * s, s);
        // legenda
        if (comLegenda) {
            const lx = mx + mapW + pad; let ly = my;
            ctx.fillStyle = '#111827'; ctx.textBaseline = 'top';
            ctx.font = `bold ${13 * s}px Inter, Arial, sans-serif`; ctx.fillText('Legenda', lx, ly); ly += 24 * s;
            leg.forEach(it => {
                ctx.font = it.tipo === 'camada' ? `600 ${11 * s}px Inter, Arial, sans-serif` : it.tipo === 'sub' ? `italic ${10 * s}px Inter, Arial, sans-serif` : `${10.5 * s}px Inter, Arial, sans-serif`;
                const recuo = it.tipo === 'camada' ? 0 : 10 * s;
                const textoX = lx + recuo + (it.tipo === 'sub' ? 0 : 28 * s);
                const linhas = quebrarTexto(ctx, it.texto, legW - (textoX - lx) - 4 * s);
                if (it.sym) desenharSimbolo(ctx, it.sym, lx + recuo, ly, s);
                ctx.fillStyle = it.tipo === 'sub' ? '#374151' : '#111827';
                linhas.forEach((t, k) => ctx.fillText(t, textoX, ly + k * 14 * s));
                ly += linhas.length * 14 * s + 6 * s;
            });
        }
        // rodapé
        const fy = H - footH + 6 * s;
        ctx.fillStyle = '#374151'; ctx.textBaseline = 'top'; ctx.font = `${9.5 * s}px Inter, Arial, sans-serif`;
        const hoje = new Date().toLocaleDateString('pt-BR');
        const fontes = 'Fontes: CAESB (redes), SEDUH/SITURB (RAs), PDOT-DF (Zona Rural), IPEDF (ocupações), INCRA (assentamentos), IBGE – Censo 2022, SGB/SIAGAS (poços), SLU/DF. Mapa de fundo: ' +
            (activeBasemap === 'osm' ? '© OpenStreetMap' : 'Esri World Imagery') + '. Datum SIRGAS 2000 / WGS 84 (coordenadas geográficas).';
        quebrarTexto(ctx, fontes, W - 2 * pad).slice(0, 2).forEach((t, k) => ctx.fillText(t, pad, fy + k * 13 * s));
        ctx.fillText(`Gerado em ${hoje} • ${location.host}${location.pathname}`, pad, fy + 27 * s);
        return { cv, tainted };
    }

    function pdfDeJpeg(dataUrl, iw, ih) {
        const bin = atob(dataUrl.split(',')[1]);
        const jpg = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) jpg[i] = bin.charCodeAt(i);
        // A4 na orientação da imagem, com margem de 20 pt
        const paisagem = iw >= ih;
        const PW = paisagem ? 842 : 595, PH = paisagem ? 595 : 842, M = 20;
        const k = Math.min((PW - 2 * M) / iw, (PH - 2 * M) / ih);
        const w = iw * k, h = ih * k, x = (PW - w) / 2, y = (PH - h) / 2;
        const enc = new TextEncoder();
        const partes = []; const offsets = []; let tam = 0;
        const add = (p) => { const b = typeof p === 'string' ? enc.encode(p) : p; partes.push(b); tam += b.length; };
        add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        const obj = (n, corpo) => { offsets[n] = tam; add(`${n} 0 obj\n`); corpo(); add('\nendobj\n'); };
        obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
        obj(2, () => add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
        obj(3, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
        obj(4, () => { add(`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); add(jpg); add('\nendstream'); });
        const cont = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
        obj(5, () => add(`<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`));
        const xref = tam;
        add(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(offsets[n]).padStart(10, '0') + ' 00000 n \n').join('')}`);
        add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
        return new Blob(partes, { type: 'application/pdf' });
    }

    function baixarBlob(blob, nome) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nome;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    async function gerarExportacao() {
        const btn = document.getElementById('btn-export-gerar');
        const msg = document.getElementById('export-msg');
        const titulo = (document.getElementById('export-titulo').value || 'Saneamento Rural no Distrito Federal').trim();
        const formato = document.querySelector('input[name="export-formato"]:checked').value;
        const comLegenda = document.getElementById('export-legenda').checked;
        btn.disabled = true; msg.textContent = 'Gerando...';
        updateLegend();
        await new Promise(r => setTimeout(r, 300));
        try {
            const { cv, tainted } = montarImagem(titulo, comLegenda);
            const nome = titulo.replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'mapa';
            if (formato === 'pdf') {
                const url = cv.toDataURL('image/jpeg', 0.92);
                baixarBlob(pdfDeJpeg(url, cv.width, cv.height), nome + '.pdf');
            } else {
                const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
                baixarBlob(blob, nome + '.png');
            }
            msg.textContent = tainted ? 'Pronto. Parte do mapa de fundo não pôde ser incluída.' : 'Pronto! O arquivo foi baixado.';
        } catch (err) {
            console.error(err);
            msg.textContent = 'Não foi possível gerar o arquivo (' + err.message + ').';
        } finally {
            btn.disabled = false;
        }
    }

    // -------------------------------------------------------------------------
    // 6j. METODOLOGIA e CELULAR
    // -------------------------------------------------------------------------
    const modalMetodo = document.getElementById('modal-metodologia');
    document.querySelectorAll('.btn-open-metodologia').forEach(b => b.addEventListener('click', (e) => { e.preventDefault(); modalMetodo.classList.add('active'); }));
    const btnCloseMetodo = document.getElementById('btn-close-metodologia');
    if (btnCloseMetodo) btnCloseMetodo.addEventListener('click', () => modalMetodo.classList.remove('active'));

    // No celular o painel começa fechado (o mapa ocupa a tela) e fecha ao tocar no mapa
    const celular = window.matchMedia('(max-width: 640px)');
    if (celular.matches) {
        hidePanel();
        // enquadra o DF inteiro na tela estreita assim que o limite carregar
        const enquadrar = setInterval(() => {
            if (layers.limite_df) { clearInterval(enquadrar); map.fitBounds(layers.limite_df.getBounds(), { padding: [6, 6] }); }
        }, 200);
        setTimeout(() => clearInterval(enquadrar), 15000);
    }
    map.on('click', () => { if (celular.matches && !document.getElementById('floating-panel').classList.contains('minimized')) hidePanel(); });



    // -------------------------------------------------------------------------
    // 6k. DISPOSITIVOS DE DRENAGEM (OpenStreetMap) — gerado por UTILITÁRIOS\drenagem_osm.py
    // -------------------------------------------------------------------------
    const DRENAGEM_TIPOS = [
        { tipo: 'Bueiro / travessia de água sob via', color: '#6d28d9', label: 'Bueiro / travessia sob via' },
        { tipo: 'Canal de drenagem', color: '#a78bfa', label: 'Canal de drenagem' },
        { tipo: 'Vala de drenagem', color: '#3b0764', label: 'Vala de drenagem' },
        { tipo: 'Bacia de detenção / retenção', color: '#c026d3', label: 'Bacia de detenção / retenção' },
        { tipo: 'Bacia de infiltração', color: '#f0abfc', label: 'Bacia de infiltração' },
        { tipo: 'Poço de visita / boca de lobo pluvial', color: '#1e1b4b', label: 'Poço de visita / boca de lobo' }
    ];
    function drenagemCor(t) { return (DRENAGEM_TIPOS.find(c => c.tipo === t) || { color: '#64748b' }).color; }
    async function loadDrenagemLayer() {
        const layer = await loadLayer('drenagem', 'dados/DISPOSITIVOS_DRENAGEM_OSM.geojson', {
            pane: 'paneDrenagem',
            renderer: canvasDrenagem,
            defaultOn: false,
            style: f => ({ pane: 'paneDrenagem', renderer: canvasDrenagem, radius: 4.5, weight: 1.2, color: '#ffffff',
                           fillColor: drenagemCor(f.properties.tipo), fillOpacity: 0.95 }),
            pointToLayer: (f, latlng) => L.circleMarker(latlng, { pane: 'paneDrenagem', renderer: canvasDrenagem })
        });
        if (layer) layer.bindPopup(l => {
            const p = l.feature.properties || {};
            const linha = (r, v) => v ? `<div class="gis-prop-row"><span class="gis-prop-label">${r}:</span><span class="gis-prop-value">${escapeHtml(v)}</span></div>` : '';
            const id = String(p.osm_id || '');
            const url = id ? `https://www.openstreetmap.org/${({ n: 'node', w: 'way', r: 'relation' })[id[0]]}/${id.slice(1)}` : '';
            return `<div class="gis-popup">
                <div class="gis-popup-header" style="background:${drenagemCor(p.tipo)};">
                    <i class="fa-solid fa-water"></i>
                    <div><h3>${escapeHtml(p.tipo)}</h3><span class="gis-popup-header-sub">Drenagem • OpenStreetMap</span></div>
                </div>
                <div class="gis-popup-body">
                    ${linha('Curso d\'água / nome', p.nome)}
                    ${linha('Zona', p.zona)}
                    ${linha('Região Administrativa', p.ra)}
                    ${linha('Parte dentro da zona rural', (p.pct_zona_rural != null && p.pct_zona_rural < 100) ? p.pct_zona_rural + '% da área' : null)}
                    ${linha('Dimensão', p.dimensao)}
                    ${url ? `<div class="gis-prop-row"><span class="gis-prop-label">Objeto no OSM:</span><span class="gis-prop-value"><a href="${url}" target="_blank" rel="noopener">${escapeHtml(id)}</a></span></div>` : ''}
                    <div class="gis-popup-note">Mapeamento colaborativo (© colaboradores do OpenStreetMap, ODbL). Não é o cadastro oficial da NOVACAP e não cobre todos os dispositivos, como bocas de lobo e galerias.</div>
                </div></div>`;
        }, { maxWidth: 320, minWidth: 260 });
        return layer;
    }
    // -------------------------------------------------------------------------
    // 6l. ASSENTAMENTOS E OCUPAÇÕES RURAIS (todas as fontes)
    //     gerado por UTILITÁRIOS\assentamentos\montar_camada.py
    // -------------------------------------------------------------------------
    // Cores fortes, para contrastar com a imagem de satélite; nenhuma repete as redes de água (azul),
    // esgoto (verde) nem o laranja das ocupações (distâncias OKLab conferidas: mínimo 17 entre os grupos e 14 contra redes e ocupações)
    const AO_GRUPOS = [
        { id: 'ra',   label: 'Reforma agrária: assentamentos e agrovilas', color: '#ffc400', stroke: '#ffc400', cats: ['Assentamento de reforma agrária (INCRA)', 'Agrovila de projeto de assentamento', 'Assentamento', 'Assentamento / acampamento (ponto)', 'Assentamento / acampamento'] },
        { id: 'ac',   label: 'Acampamentos (luta pela terra)',            color: '#e0003c', stroke: '#ff4d6d', cats: ['Acampamento'] },
        { id: 'nr',   label: 'Núcleos rurais, povoados e lugarejos',      color: '#ff00ff', stroke: '#ff00ff', cats: ['Núcleo rural / colônia agrícola', 'Povoado', 'Lugarejo', 'Aglomerado rural', 'Núcleo rural (empresa/agrovila)', 'Núcleo rural / localidade (ponto)', 'Núcleo rural / localidade'] },
        { id: 'in',   label: 'Aldeias e comunidades indígenas',           color: '#a000ff', stroke: '#c77dff', cats: ['Aldeia / comunidade indígena', 'Comunidade quilombola'] },
        { id: 'ir',   label: 'Comunidades urbanas e ocupações irregulares', color: '#ffffff', stroke: '#ffffff', cats: ['Comunidade urbana (ocupação irregular)', 'Favela ou comunidade urbana (ocupação irregular)', 'Ocupação irregular', 'Ocupação irregular (ponto)'] },
        { id: 'rg',   label: 'Áreas de regularização de interesse social (ARIS)', color: '#e5e7eb', stroke: '#ffffff', cats: ['Área de regularização de interesse social (ARIS)'] },
        { id: 'pui',  label: 'Parcelamentos urbanos isolados (PUI)',      color: '#8b4513', stroke: '#e0a060', cats: ['Parcelamento urbano isolado (PUI)'] },
        { id: 'osm',  label: 'Áreas residenciais sem classificação de renda (OSM)', color: '#808080', stroke: '#d1d5db', cats: ['Área residencial / condomínio (OSM)', 'Área residencial sem classificação de renda (OSM)'] },
        { id: 'ni',   label: 'Aglomerados de edificações sem identificação oficial (renda não classificada)', color: '#000000', stroke: '#ffffff', cats: ['Aglomerado de edificações sem identificação oficial'], dash: '5 4' }
    ];
    function aoGrupo(cat) { return AO_GRUPOS.find(g => g.cats.includes(cat)) || AO_GRUPOS[2]; }
    async function loadAssentOcupLayer() {
        const layer = await loadLayer('assent_ocup', 'dados/ASSENTAMENTOS_OCUPACOES_RURAIS.geojson', {
            pane: 'paneAssentOcup',
            renderer: canvasAssentOcup,
            defaultOn: false,
            style: f => {
                const g = aoGrupo(f.properties.categoria);
                const grande = f.properties.categoria === 'Setor habitacional de regularização';
                return { pane: 'paneAssentOcup', renderer: canvasAssentOcup, color: g.stroke || g.color, weight: 2.2, opacity: 1,
                         dashArray: g.dash || null, fillColor: g.color,
                         fillOpacity: grande ? 0.06 : (g.id === 'ni' ? 0.45 : (g.id === 'osm' ? 0.5 : 0.62)), radius: 6 };
            },
            pointToLayer: (f, latlng) => L.circleMarker(latlng, { pane: 'paneAssentOcup', renderer: canvasAssentOcup, radius: 6,
                color: '#ffffff', weight: 1.5, fillColor: aoGrupo(f.properties.categoria).color, fillOpacity: 0.95 })
        });
        if (layer) layer.bindPopup(l => {
            const p = l.feature.properties || {}; const g = aoGrupo(p.categoria);
            const linha = (r, v) => (v || v === 0) ? `<div class="gis-prop-row"><span class="gis-prop-label">${r}:</span><span class="gis-prop-value">${escapeHtml(v)}</span></div>` : '';
            const num = v => (v || v === 0) ? Number(v).toLocaleString('pt-BR') : null;
            return `<div class="gis-popup">
                <div class="gis-popup-header" style="background:${['osm', 'rg', 'ir'].includes(g.id) ? '#475569' : g.color};">
                    <i class="fa-solid fa-people-roof"></i>
                    <div><h3>${escapeHtml(p.nome || 'Sem nome')}</h3><span class="gis-popup-header-sub">${escapeHtml(p.categoria)}</span></div>
                </div>
                <div class="gis-popup-body">
                    ${linha('Situação', p.situacao_legal)}
                    ${linha('Região Administrativa', p.ra)}
                    ${linha('Área', p.area_ha ? Number(p.area_ha).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' ha' : null)}
                    ${linha('Moradores (Censo 2022)', num(p.moradores_2022))}
                    ${linha('Domicílios (Censo 2022)', num(p.domicilios_2022))}
                    ${linha('Situação no IBGE', p.situacao_ibge)}
                    ${linha('Tipo de setor no IBGE', p.tipo_setor_ibge)}
                    ${linha('Parcelas', num(p.n_parcelas))}
                    ${linha('Rede de água mais próxima (mediana das parcelas)', p.dist_agua_m != null ? fmtDist(p.dist_agua_m) : null)}
                    ${linha('Rede de esgoto mais próxima (mediana das parcelas)', p.dist_esg_m != null ? fmtDist(p.dist_esg_m) : null)}
                    ${linha('Edificações no aglomerado', num(p.n_edificacoes))}
                    ${linha('Setor habitacional', p.setor_habitacional)}
                    ${linha((g.id === 'osm' || g.id === 'ni') ? 'Renda média do responsável no setor censitário onde está (Censo 2022)' : 'Renda média do responsável (setores, 2022)', p.renda_media_resp ? 'R$ ' + Number(p.renda_media_resp).toLocaleString('pt-BR') : ((g.id === 'osm' || g.id === 'ni') ? 'sem dado no Censo' : null))}
                    ${(() => { if (!p.setores_censo) return ''; const ss = String(p.setores_censo).split(';').map(x => x.trim()).filter(Boolean);
                        if (ss.length <= 3) return linha('Setor(es) censitário(s)', ss.join('; '));
                        return `<div class="gis-prop-row"><span class="gis-prop-label">Setores censitários (${ss.length}):</span><span class="gis-prop-value">${ss.slice(0, 3).map(escapeHtml).join(';<br>')}<details><summary style="cursor:pointer;color:#2563eb;">+ ${ss.length - 3} setores (área urbana densa: o IBGE divide em setores de ~300 a 500 domicílios)</summary>${ss.slice(3).map(escapeHtml).join(';<br>')}</details></span></div>`; })()}
                    ${linha('Fonte', p.fonte)}
                    ${p.tambem_identificado ? '<div class="gis-popup-note"><b>Também identificado como:</b> ' + escapeHtml(p.tambem_identificado).split(' | ').join('<br>') + '<br>As fontes descrevem o mesmo lugar; ficou um só contorno.</div>' : ''}
                    ${p.recortado ? '<div class="gis-popup-note">' + escapeHtml(p.recortado) + ' (sobreposição com outra fonte).</div>' : ''}
                    ${p.geometria ? '<div class="gis-popup-note">A fonte traz só um ponto; o contorno foi estimado pelas ocupações mapeadas em volta dele.</div>' : ''}
                    ${(g.id === 'osm' || g.id === 'ni') ? '<div class="gis-popup-note"><b>Renda não classificada.</b> A fonte não informa quem mora aqui. A renda mostrada é a média de todo o setor censitário onde a área está, que pode incluir outras ocupações; não confirma que a área seja de baixa renda.</div>' : ''}
                    ${g.id === 'ni' ? '<div class="gis-popup-note">Concentração de edificações (a até 40 m umas das outras) que não coincide com nenhum assentamento, núcleo rural ou área de regularização das bases oficiais. Pode ser parcelamento irregular, condomínio, ocupação ou agrovila não cadastrada: precisa de verificação.</div>' : ''}
                </div></div>`;
        }, { maxWidth: 330, minWidth: 260 });
        return layer;
    }
    function assentOcupLegendHtml() {
        return `
            <div class="legend-clean-item legend-block">
                <span class="layer-symbol symbol-assent-ocup"></span>
                <span>${getLayerTitle('assent_ocup')}</span>
            </div>
            <div class="legend-ramp">
                ${AO_GRUPOS.filter(g => g.id !== 'rg').map(g => `<div class="legend-ramp-row"><span class="legend-swatch" style="background:${g.color};border:2px ${g.id === 'ni' ? 'dashed' : 'solid'} ${['osm', 'ni', 'ir'].includes(g.id) ? '#475569' : (g.stroke || g.color)};"></span>${g.label}</div>`).join('')}
            </div>`;
    }
    function drenagemLegendHtml() {
        return `
            <div class="legend-clean-item legend-block">
                <span class="layer-symbol symbol-drenagem"></span>
                <span>${getLayerTitle('drenagem')}</span>
            </div>
            <div class="legend-ramp">
                ${DRENAGEM_TIPOS.map(c => `<div class="legend-ramp-row"><span class="legend-swatch legend-swatch-round" style="background:${c.color}"></span>${c.label}</div>`).join('')}
            </div>`;
    }



    // -------------------------------------------------------------------------
    // 6l. FILTRO GLOBAL DE ZONA (Todo o DF / Zona rural / Zona urbana)
    //     Zona rural = Macrozona Rural do PDOT. Pontos e polígonos são testados numa
    //     máscara da Zona Rural (grade de ~25 m); redes e áreas já separadas por zona
    //     são ligadas ou escondidas inteiras.
    // -------------------------------------------------------------------------

    function camadaPermitida(key) {
        if (filtroZona === 'rural') return !SO_URBANA.includes(key);
        if (filtroZona === 'urbana') return !SO_RURAL.includes(key);
        return true;
    }

    function mascaraRural() {
        if (MASK.dados) return MASK.dados;
        const fc = rawLayerData.zona_rural;
        if (!fc) return null;
        const cv = document.createElement('canvas'); cv.width = MASK.w; cv.height = MASK.h;
        const ctx = cv.getContext('2d');
        const px = (lon, lat) => [(lon - MASK.lon0) / (MASK.lon1 - MASK.lon0) * MASK.w, (MASK.lat1 - lat) / (MASK.lat1 - MASK.lat0) * MASK.h];
        ctx.fillStyle = '#000';
        (fc.features || []).forEach(f => {
            const g = f.geometry; if (!g) return;
            (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(poly => {
                ctx.beginPath();
                poly.forEach(ring => ring.forEach((c, k) => { const [x, y] = px(c[0], c[1]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }));
                ctx.fill('evenodd');
            });
        });
        const img = ctx.getImageData(0, 0, MASK.w, MASK.h).data;
        const a = new Uint8Array(MASK.w * MASK.h);
        for (let i = 0; i < a.length; i++) a[i] = img[4 * i + 3] > 127 ? 1 : 0;
        MASK.dados = a;
        return a;
    }
    function ehRural(lon, lat) {
        const m = mascaraRural(); if (!m) return true;
        const x = Math.floor((lon - MASK.lon0) / (MASK.lon1 - MASK.lon0) * MASK.w);
        const y = Math.floor((MASK.lat1 - lat) / (MASK.lat1 - MASK.lat0) * MASK.h);
        if (x < 0 || y < 0 || x >= MASK.w || y >= MASK.h) return false;
        return m[y * MASK.w + x] === 1;
    }
    function zonaCombina(rural) { return filtroZona === 'todas' || (filtroZona === 'rural') === rural; }

    // Zona de cada lote mapeado (calculada uma vez, quando o filtro é usado)
    function zonaOkPt(i) {
        if (filtroZona === 'todas') return true;
        if (!ocupZona) {
            if (!ocupPts || !mascaraRural()) return true;
            ocupZona = new Uint8Array(ocupPts.n);
            for (let k = 0; k < ocupPts.n; k++) ocupZona[k] = isNaN(ocupPts.lon[k]) ? 0 : (ehRural(ocupPts.lon[k], ocupPts.lat[k]) ? 1 : 2);
        }
        return ocupZona[i] === (filtroZona === 'rural' ? 1 : 2);
    }

    function filtrarCamadaPorZona(key) {
        const layer = layers[key];
        if (!FILTRAVEIS.includes(key) || !layer || !layer.getLayers) return;
        if (!layer._todas) {
            layer._todas = layer.getLayers();
            if (filtroZona === 'todas') return;   // nada a esconder
        }
        if (filtroZona !== 'todas' && !mascaraRural()) return;
        layer.clearLayers();
        layer._todas.forEach(l => {
            if (l._rural === undefined) {
                const p = l.feature && l.feature.properties;
                if (p && p.zona) l._rural = p.zona === 'Rural';
                else {
                    try {
                        const c = l.getLatLng ? l.getLatLng() : l.getBounds().getCenter();
                        l._rural = ehRural(c.lng, c.lat);
                    } catch (e) { l._rural = null; }   // feição sem geometria
                }
            }
            if (l._rural === null || zonaCombina(l._rural)) layer.addLayer(l);
        });
    }

    async function aplicarFiltroZona(zona) {
        const anterior = filtroZona;
        filtroZona = zona;
        document.querySelectorAll('#zona-filtro button').forEach(b => b.classList.toggle('ativo', b.dataset.zona === zona));
        document.body.dataset.zona = zona;
        // Redes: ao trocar de zona, liga a versão da outra zona se a rede estava ligada
        for (const [rur, urb] of PARES_REDE) {
            const cr = document.getElementById(layerCheckboxes[rur]), cu = document.getElementById(layerCheckboxes[urb]);
            if (zona === 'urbana' && cr && cr.checked && cu && !cu.checked) { cu.checked = true; cu.dispatchEvent(new Event('change')); }
            if (zona === 'rural' && cu && cu.checked && cr && !cr.checked) { cr.checked = true; cr.dispatchEvent(new Event('change')); }
        }
        // Camadas inteiras de uma só zona
        [...SO_RURAL, ...SO_URBANA].forEach(key => {
            const chk = document.getElementById(layerCheckboxes[key]);
            const row = document.querySelector(`.layer-control-row[data-layer="${key}"]`);
            if (row) row.classList.toggle('fora-da-zona', !camadaPermitida(key));
            if (!layers[key] || !chk || !chk.checked) return;
            if (camadaPermitida(key)) layers[key].addTo(map); else map.removeLayer(layers[key]);
        });
        // Pontos e polígonos
        FILTRAVEIS.forEach(filtrarCamadaPorZona);
        if (layers.ocupacoes && layers.ocupacoes.redraw) layers.ocupacoes.redraw();
        // Saneamento (Censo 2022): mesma escolha de zona
        const cRur = document.getElementById('chk-san-rural'), cUrb = document.getElementById('chk-san-urbana');
        saneamentoState.rural = zona !== 'urbana';
        saneamentoState.urbana = zona !== 'rural';
        if (cRur) cRur.checked = saneamentoState.rural;
        if (cUrb) cUrb.checked = saneamentoState.urbana;
        if (saneamentoState.urbana && layers.saneamento_ra && !saneamentoParts.setoresU) await loadSaneamentoUrbano();
        refreshSaneamento();
        map.closePopup();
        updateLegend();
    }

    document.querySelectorAll('#zona-filtro button').forEach(b => {
        L.DomEvent.disableClickPropagation(b);
        b.addEventListener('click', () => aplicarFiltroZona(b.dataset.zona));
    });




});
