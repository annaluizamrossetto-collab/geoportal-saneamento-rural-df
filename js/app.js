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
        maxZoom: 19,
        zoomControl: false
    });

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

    const basemaps = {
        satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics'
        }),
        osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        })
    };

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
        pocos: 'panePocos'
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
            weight: 0.8,
            opacity: 0.95
        },
        rede_agua_full: {
            pane: 'paneAguaFull',
            color: '#0055ff',
            weight: 0.4,
            opacity: 0.65
        },
        // 3. Rede de Esgoto: Linha verde bem fina e delicada (#00cc44)
        rede_esgoto_clip: {
            pane: 'paneEsgoto',
            color: '#00cc44',
            weight: 0.8,
            opacity: 0.95
        },
        rede_esgoto_full: {
            pane: 'paneEsgotoFull',
            color: '#00cc44',
            weight: 0.4,
            opacity: 0.65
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

    const DATA_VERSION = '20261130d';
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
        'limite_df', 'pocos', 'rede_agua_clip', 'rede_esgoto_clip', 'zona_rural', 'assentamentos',
        'ocupacoes', 'ra', 'saneamento_ra', 'rede_agua_full', 'rede_esgoto_full'
    ];

    const LAYER_INFO = {
        limite_df:        { symbol: 'symbol-limite',        desc: 'Contorno perimetral oficial do DF.' },
        rede_agua_clip:   { symbol: 'symbol-agua',          desc: 'Rede de água recortada pela zona rural (CAESB).' },
        rede_esgoto_clip: { symbol: 'symbol-esgoto',        desc: 'Rede de esgoto recortada pela zona rural (CAESB).' },
        zona_rural:       { symbol: 'symbol-hatch',         desc: 'Macrozona rural do DF (PDOT).' },
        assentamentos:    { symbol: 'symbol-assentamentos', desc: 'Parcelas e lotes de assentamentos (INCRA).' },
        ocupacoes:        { symbol: 'symbol-ocupacoes',     desc: 'Base completa de ocupações mapeadas no DF.' },
        ra:               { symbol: 'symbol-ra',            desc: 'Polígonos das 35 RAs com link para as monografias.' },
        rede_agua_full:   { symbol: 'symbol-agua-full',     desc: 'Malha completa de água do DF (CAESB).' },
        rede_esgoto_full: { symbol: 'symbol-esgoto-full',   desc: 'Malha completa de esgoto do DF (CAESB).' },
        pocos:            { symbol: 'symbol-pocos',         desc: 'Poços tubulares e de monitoramento cadastrados no SIAGAS (Serviço Geológico do Brasil), com uso da água, profundidade, níveis e qualidade da água.' },
        saneamento_ra:    { symbol: 'symbol-saneamento',    desc: 'Domicílios da Zona Rural sem rede de água, sem rede de esgoto, com esgoto inadequado e sem coleta de lixo, por RA e por setor censitário (IBGE, Censo 2022).' }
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
    const ORDER_STORAGE_KEY = 'geoportal_ordem_camadas_v1';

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
        // Camadas novas (que não estavam salvas) vão para o fim
        LAYER_ORDER.forEach(key => {
            if (!saved.includes(key)) {
                const row = container.querySelector(`.layer-control-row[data-layer="${key}"]`);
                if (row) container.appendChild(row);
            }
        });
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
        const raPromise = loadLayer('ra', 'dados/REGIOES_ADMINISTRATIVAS.geojson', {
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

        // 2. Ocupações Identificadas (Todas as 219k feições em Laranja Puro #ff6600)
        const ocupacoesPromise = loadLayer('ocupacoes', 'dados/OCUPACOES_IDENTIFICADAS_WEB.geojson', {
            pane: 'paneOcupacoes',
            renderer: canvasOcupacoes,
            style: (f) => ocupacoesStyle(f),
            defaultOn: true
        }).then(layer => {
            if (!layer) return;
            // Um único popup para a camada inteira (economiza memória com 219 mil feições)
            layer.bindPopup(l => {
                const props = (l.feature && l.feature.properties) || {};
                const end = escapeHtml(props.e || props.endereco || props.lt_enderec || 'S/N');
                const setor = escapeHtml(props.s || props.setor || props.lt_setor || 'Zona Rural');
                const ra = escapeHtml(props.r || props.ra || props.lt_ra || 'N/D');
                return `
                    <div class="gis-popup">
                        <div class="gis-popup-header" style="background: #ff6600;">
                            <i class="fa-solid fa-house-chimney-window"></i>
                            <div>
                                <h3>${setor}</h3>
                                <span class="gis-popup-header-sub">Ocupação Identificada</span>
                            </div>
                        </div>
                        <div class="gis-popup-body">
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Endereço:</span>
                                <span class="gis-prop-value">${end}</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">Setor:</span>
                                <span class="gis-prop-value">${setor}</span>
                            </div>
                            <div class="gis-prop-row">
                                <span class="gis-prop-label">RA:</span>
                                <span class="gis-prop-value">${ra}</span>
                            </div>
                            ${ocupDistRows(l)}
                        </div>
                    </div>`;
            });
        });

        // 3. Assentamentos Rurais (Amarelo Ouro #ffd700)
        const assentamentosPromise = loadLayer('assentamentos', 'dados/ASSENTAMENTOS_RURAIS.geojson', {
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
        const zonaRuralPromise = loadLayer('zona_rural', 'dados/ZONA_RURAL_MERGE.geojson', {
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
        const esgotoPromise = loadLayer('rede_esgoto_clip', 'dados/REDE_ESGOTO_CLIP.geojson', {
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
        const aguaPromise = loadLayer('rede_agua_clip', 'dados/REDE_AGUA_CLIP.geojson', {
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
        const limitePromise = loadLayer('limite_df', 'dados/LIMITE_DF.geojson', {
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
        ivs:    { label: 'Índice de vulnerabilidade (saneamento + renda)', ra: 'ra_ivs', setor: 'ivs', indice: true }
    };
    // Valor formatado conforme o tipo do indicador (% ou índice 0–100)
    function fmtInd(v, ind) {
        if (v === null || v === undefined) return 'N/D';
        return ind && ind.indice ? Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : fmtPct(v);
    }
    // Campo equivalente na área URBANA da mesma RA (para comparação)
    const SANEAMENTO_URBANO = { agua: 'u_p_agua', esgoto: 'u_p_esgr', esginad: 'u_p_esgin', lixo: 'u_p_lixo', oc_agua: 'u_p_olag', oc_esg: 'u_p_oles', ivs: 'u_ivs' };
    const SANEAMENTO_CLASSES = [
        { max: 20,  color: '#fff3d6', label: '0 – 20%' },
        { max: 40,  color: '#fdc38a', label: '20 – 40%' },
        { max: 60,  color: '#f98c40', label: '40 – 60%' },
        { max: 80,  color: '#de4f0f', label: '60 – 80%' },
        { max: 101, color: '#8f2a04', label: '80 – 100%' }
    ];
    const SANEAMENTO_SEM_DADO = '#9ca3af';
    const saneamentoState = { indicador: 'agua', nivel: 'ra' };

    function saneamentoColor(value) {
        if (value === null || value === undefined || isNaN(value)) return SANEAMENTO_SEM_DADO;
        return SANEAMENTO_CLASSES.find(c => value < c.max).color;
    }

    // Setores censitários (modo "Por setor")
    function saneamentoStyle(feature) {
        const p = feature.properties || {};
        const ind = SANEAMENTO_INDICADORES[saneamentoState.indicador];
        const value = p.sem_dado === 1 ? null : p[ind.setor];
        return { pane: 'paneSaneamento', fillColor: saneamentoColor(value), fillOpacity: 0.78,
                 color: '#ffffff', weight: 0.5, opacity: 0.6 };
    }

    // Área rural de cada RA (RA ∩ Zona Rural do PDOT): preenchida no modo "Por RA";
    // no modo "Por setor" fica só o contorno tracejado por cima dos setores
    const LIMITE_RURAL_RA = { color: '#111827', weight: 2, opacity: 0.95, dashArray: '7 4' };
    function zonaRuralRAStyle(feature) {
        const p = feature.properties || {};
        const ind = SANEAMENTO_INDICADORES[saneamentoState.indicador];
        if (saneamentoState.nivel === 'setor') {
            return Object.assign({ pane: 'paneSaneamento', fill: false }, LIMITE_RURAL_RA);
        }
        return Object.assign({ pane: 'paneSaneamento', fill: true, fillColor: saneamentoColor(p[ind.ra]), fillOpacity: 0.78 },
                             LIMITE_RURAL_RA);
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

    function saneamentoPopup(layer) {
        const p = (layer.feature && layer.feature.properties) || {};
        const linha = (label, n, pct, destaque) => `
            <div class="gis-prop-row${destaque ? ' gis-prop-row-hl' : ''}">
                <span class="gis-prop-label">${label}:</span>
                <span class="gis-prop-value">${fmtInt(n)} <small>(${fmtPct(pct)})</small></span>
            </div>`;
        const ativo = saneamentoState.indicador;
        const linhaPct = (label, pct, destaque) => `
            <div class="gis-prop-row${destaque ? ' gis-prop-row-hl' : ''}">
                <span class="gis-prop-label">${label}:</span>
                <span class="gis-prop-value">${fmtPct(pct)}</span>
            </div>`;
        const raBloco = `
            <div class="gis-popup-section-title">Zona Rural da RA • ${fmtInt(p.ra_dom)} domicílios • ${fmtInt(p.ra_morad)} moradores</div>
            ${linha('Sem rede de água', p.ra_s_agua, p.ra_p_agua, ativo === 'agua')}
            ${linha('Sem rede de esgoto', p.ra_s_esgr, p.ra_p_esgr, ativo === 'esgoto')}
            ${linha('Esgoto inadequado', p.ra_esg_ina, p.ra_p_esgin, ativo === 'esginad')}
            ${linha('Sem coleta de lixo', p.ra_s_lixo, p.ra_p_lixo, ativo === 'lixo')}
            ${linha('Sem banheiro', p.ra_s_banh, p.ra_p_banh, false)}
            <div class="gis-prop-row${ativo === 'ivs' ? ' gis-prop-row-hl' : ''}"><span class="gis-prop-label">Índice de vulnerabilidade:</span><span class="gis-prop-value">${fmtInd(p.ra_ivs, { indice: true })} <small>/ 100</small></span></div>
            <div class="gis-prop-row"><span class="gis-prop-label">Renda média do responsável:</span><span class="gis-prop-value">${fmtReais(p.ra_renda)}</span></div>
            <div class="gis-popup-section-title">Ocupações mapeadas na área rural da RA • ${fmtInt(p.ra_n_ocup)}</div>
            ${linhaPct('A mais de 100 m da rede de água', p.ra_p_olag, ativo === 'oc_agua')}
            ${linhaPct('A mais de 100 m da rede de esgoto', p.ra_p_oles, ativo === 'oc_esg')}
            <div class="gis-popup-section-title">Comparação: área urbana da mesma RA${p.u_dom ? ` • ${fmtInt(p.u_dom)} domicílios` : ''}</div>
            ${p.u_dom ? `
            ${linhaPct('Sem rede de água', p.u_p_agua, ativo === 'agua')}
            ${linhaPct('Sem rede de esgoto', p.u_p_esgr, ativo === 'esgoto')}
            ${linhaPct('Esgoto inadequado', p.u_p_esgin, ativo === 'esginad')}
            ${linhaPct('Sem coleta de lixo', p.u_p_lixo, ativo === 'lixo')}
            <div class="gis-prop-row${ativo === 'ivs' ? ' gis-prop-row-hl' : ''}"><span class="gis-prop-label">Índice de vulnerabilidade:</span><span class="gis-prop-value">${fmtInd(p.u_ivs, { indice: true })} <small>/ 100</small></span></div>
            <div class="gis-prop-row"><span class="gis-prop-label">Renda média do responsável:</span><span class="gis-prop-value">${fmtReais(p.u_renda)}</span></div>` : '<div class="gis-popup-note">RA sem área urbana com dados do Censo.</div>'}`;
        const setorBloco = p.cd_setor === undefined
            ? `<div class="gis-popup-note">Área rural da RA: ${fmtInt(p.area_ha)} ha${p.ra_setores ? ` • ${p.ra_setores} setores censitários` : ''}. Use "Por setor" para ver o detalhe dentro da RA.</div>`
            : p.sem_dado === 1
            ? `<div class="gis-popup-section-title">Setor ${escapeHtml(p.cd_setor)}</div>
               <div class="gis-popup-note">Setor sem dados detalhados divulgados pelo IBGE (sigilo ou sem domicílios).</div>`
            : `<div class="gis-popup-section-title">Setor ${escapeHtml(p.cd_setor)} (${escapeHtml(p.situacao)}) • ${fmtInt(p.dom)} domicílios</div>
               ${linha('Sem rede de água', p.s_ag_rede, p.p_s_agua, ativo === 'agua')}
               ${linha('Sem rede de esgoto', p.s_esg_rede, p.p_s_esgr, ativo === 'esgoto')}
               ${linha('Esgoto inadequado', p.esg_inad, p.p_esg_inad, ativo === 'esginad')}
               ${linha('Sem coleta de lixo', p.s_col_lixo, p.p_s_lixo, ativo === 'lixo')}
               <div class="gis-prop-row${ativo === 'ivs' ? ' gis-prop-row-hl' : ''}"><span class="gis-prop-label">Índice de vulnerabilidade:</span><span class="gis-prop-value">${fmtInd(p.ivs, { indice: true })} <small>/ 100</small></span></div>
               <div class="gis-prop-row"><span class="gis-prop-label">Renda do responsável (média / mediana):</span><span class="gis-prop-value">${fmtReais(p.renda_med)} / ${fmtReais(p.renda_mdn)}</span></div>
               ${p.p_pav !== null && p.p_pav !== undefined ? `
               <div class="gis-prop-row"><span class="gis-prop-label">Entorno: via pavimentada / bueiro:</span><span class="gis-prop-value">${fmtPct(p.p_pav)} / ${fmtPct(p.p_bueiro)}</span></div>
               <div class="gis-prop-row"><span class="gis-prop-label">Entorno: iluminação / calçada:</span><span class="gis-prop-value">${fmtPct(p.p_ilum)} / ${fmtPct(p.p_calcada)}</span></div>` : ''}
               ${p.n_ocup ? `${linhaPct(`Ocupações (${fmtInt(p.n_ocup)}) a +100 m da água`, p.p_oc_lag, ativo === 'oc_agua')}
               ${linhaPct('Ocupações a +100 m do esgoto', p.p_oc_les, ativo === 'oc_esg')}` : ''}
               ${p.estimado === 1 ? '<div class="gis-popup-note">Parte dos valores deste setor é estimada (células sigilosas do IBGE).</div>' : ''}`;
        return `
            <div class="gis-popup gis-popup-wide">
                <div class="gis-popup-header" style="background: #de4f0f;">
                    <i class="fa-solid fa-house-flood-water"></i>
                    <div>
                        <h3>${escapeHtml(p.ra_nome || 'RA')}</h3>
                        <span class="gis-popup-header-sub">Saneamento na Zona Rural • IBGE, Censo 2022</span>
                    </div>
                </div>
                <div class="gis-popup-body">
                    ${raBloco}
                    ${setorBloco}
                    <div class="gis-popup-note">Esgoto inadequado: fossa rudimentar, vala, rio/lago, outra forma ou sem banheiro (PLANSAB). Distância das ocupações medida até a rede CAESB mais próxima (centro do lote). Índice de vulnerabilidade = média de % sem rede de água, % esgoto inadequado, % sem coleta de lixo e renda (invertida). Entorno: só setores pesquisados pelo IBGE.</div>
                </div>
            </div>`;
    }

    const saneamentoParts = { setores: null, areasRA: null };

    async function loadSaneamentoLayer() {
        try {
            const [setoresData, areasData] = await Promise.all([
                fetch(`dados/SANEAMENTO_RURAL_RA_CENSO2022.geojson?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
                fetch(`dados/ZONA_RURAL_POR_RA.geojson?v=${DATA_VERSION}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
            ]);
            rawLayerData.saneamento_ra = setoresData;
            const popupOpts = { maxWidth: 360, minWidth: 300 };
            saneamentoParts.setores = L.geoJSON(setoresData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: saneamentoStyle })
                .bindPopup(saneamentoPopup, popupOpts);
            saneamentoParts.areasRA = L.geoJSON(areasData, { pane: 'paneSaneamento', renderer: canvasSaneamento, style: zonaRuralRAStyle })
                .bindPopup(saneamentoPopup, popupOpts);
            layers.saneamento_ra = L.featureGroup();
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
        // No modo "Por setor" os setores ficam por baixo e o contorno da área rural da RA por cima
        if (saneamentoState.nivel === 'setor') group.addLayer(saneamentoParts.setores);
        group.addLayer(saneamentoParts.areasRA);
        saneamentoParts.setores.setStyle(saneamentoStyle);
        saneamentoParts.areasRA.setStyle(zonaRuralRAStyle);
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
        const nivel = saneamentoState.nivel === 'ra' ? 'por RA' : 'por setor censitário';
        return `
            <div class="legend-clean-item legend-block">
                <span class="layer-symbol symbol-saneamento"></span>
                <span>${getLayerTitle('saneamento_ra')}</span>
            </div>
            <div class="legend-ramp">
                <div class="legend-ramp-title">${ind.label} (${ind.indice ? '0 = menor, 100 = maior vulnerabilidade' : '% ' + (ind.unidade || 'dos domicílios')}, ${nivel})</div>
                ${SANEAMENTO_CLASSES.map(c => `<div class="legend-ramp-row"><span class="legend-swatch" style="background:${c.color}"></span>${ind.indice ? c.label.replace(/%/g, '') : c.label}</div>`).join('')}
                <div class="legend-ramp-row"><span class="legend-swatch" style="background:${SANEAMENTO_SEM_DADO}"></span>Sem dados (sigilo IBGE)</div>
                <div class="legend-ramp-row legend-ramp-gap"><span class="legend-line-dashed"></span>Limite da área rural da RA</div>
                <div class="legend-ramp-row"><span class="legend-line-solid"></span>Limite da RA</div>
            </div>`;
    }


    // -------------------------------------------------------------------------
    // 6c. OCUPAÇÕES: DISTÂNCIA ATÉ A REDE CAESB MAIS PRÓXIMA
    //     dados/OCUPACOES_DIST_REDE.json: arrays na mesma ordem das feições de
    //     OCUPACOES_IDENTIFICADAS_WEB.geojson (gerado por UTILITÁRIOS\censo2022\distancias_rede.py)
    // -------------------------------------------------------------------------
    const OCUP_DIST_CLASSES = [
        { max: 100,      color: '#16a34a', label: 'Até 100 m' },
        { max: 500,      color: '#facc15', label: '100 – 500 m' },
        { max: 1000,     color: '#f97316', label: '500 m – 1 km' },
        { max: Infinity, color: '#b91c1c', label: 'Mais de 1 km' }
    ];
    let ocupDist = null;
    let ocupDistPromise = null;
    let ocupCorModo = 'padrao';

    function tagOcupIndex() {
        if (!layers.ocupacoes || layers.ocupacoes.__indexed) return;
        let i = 0;
        layers.ocupacoes.eachLayer(l => { if (l.feature) l.feature.__i = i++; });
        layers.ocupacoes.__indexed = true;
    }

    function loadOcupDist() {
        if (!ocupDistPromise) {
            ocupDistPromise = fetch(`dados/OCUPACOES_DIST_REDE.json?v=${DATA_VERSION}`)
                .then(r => r.ok ? r.json() : null)
                .then(d => {
                    const n = rawLayerData.ocupacoes && rawLayerData.ocupacoes.features.length;
                    if (d && n && d.n === n) { ocupDist = d; tagOcupIndex(); }
                    else if (d) console.warn('OCUPACOES_DIST_REDE.json não corresponde ao arquivo de ocupações; refaça o cálculo.');
                    return ocupDist;
                })
                .catch(() => null);
        }
        return ocupDistPromise;
    }

    function ocupDistValue(feature, tipo) {
        if (!ocupDist || !feature || feature.__i === undefined) return null;
        return ocupDist[tipo][feature.__i];
    }

    function ocupDistRows(l) {
        const f = l && l.feature;
        const a = ocupDistValue(f, 'agua'), e = ocupDistValue(f, 'esgoto');
        if (a === null) return '';
        return `
            <div class="gis-prop-row"><span class="gis-prop-label">Rede de água mais próxima:</span><span class="gis-prop-value">${fmtDist(a)}</span></div>
            <div class="gis-prop-row"><span class="gis-prop-label">Rede de esgoto mais próxima:</span><span class="gis-prop-value">${fmtDist(e)}</span></div>`;
    }

    function ocupacoesStyle(feature) {
        if (ocupCorModo === 'padrao' || !ocupDist) return layerStyles.ocupacoes;
        const d = ocupDistValue(feature, ocupCorModo);
        const cls = OCUP_DIST_CLASSES.find(c => d <= c.max) || OCUP_DIST_CLASSES[OCUP_DIST_CLASSES.length - 1];
        return Object.assign({}, layerStyles.ocupacoes, { fillColor: cls.color, color: cls.color, fillOpacity: 0.9 });
    }

    const selOcupCor = document.getElementById('sel-ocup-cor');
    if (selOcupCor) selOcupCor.addEventListener('change', async (e) => {
        ocupCorModo = e.target.value;
        if (ocupCorModo !== 'padrao') {
            setRowLoading('ocupacoes', true);
            await loadOcupDist();
            setRowLoading('ocupacoes', false);
        }
        if (layers.ocupacoes) layers.ocupacoes.setStyle(ocupacoesStyle);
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
                <div class="legend-ramp-title">Distância até a rede de ${ocupCorModo === 'agua' ? 'água' : 'esgoto'} (CAESB)</div>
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
                    <div class="rank-bar rank-bar-rur" style="width:${Math.max(0.5, r.rur)}%; background:${saneamentoColor(r.rur)}"></div>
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
        { label: 'Abastecimento doméstico / múltiplo', color: '#2563eb', test: u => /dom[ée]stico|m[úu]ltiplo|p[úu]blico/i.test(u || '') },
        { label: 'Irrigação',                          color: '#16a34a', test: u => /irriga/i.test(u || '') },
        { label: 'Industrial',                         color: '#9333ea', test: u => /industrial/i.test(u || '') },
        { label: 'Outros / sem uso / não informado',   color: '#6b7280', test: () => true }
    ];
    const POCOS_QUAL = [
        { label: 'Dentro do VMP (cor e turbidez)', value: 'Dentro do VMP', color: '#16a34a' },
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
        pocos: 'chk-pocos'
    };

    // Camadas que só são baixadas quando o usuário liga (ou dá zoom)
    const LAZY_LOADERS = {
        rede_agua_full: () => loadLayer('rede_agua_full', 'dados/REDE_AGUA.geojson', {
            pane: 'paneAguaFull',
            renderer: canvasAguaFull,
            style: layerStyles.rede_agua_full,
            defaultOn: false
        }),
        rede_esgoto_full: () => loadLayer('rede_esgoto_full', 'dados/REDE_ESGOTO.geojson', {
            pane: 'paneEsgotoFull',
            renderer: canvasEsgotoFull,
            style: layerStyles.rede_esgoto_full,
            defaultOn: false
        }),
        saneamento_ra: () => loadSaneamentoLayer(),
        pocos: () => loadPocosLayer()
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
                    if (e.target.checked) {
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

        const html = getPanelOrder()
            .filter(key => layers[key] && map.hasLayer(layers[key]))
            .map(key => key === 'saneamento_ra' ? saneamentoLegendHtml() : key === 'ocupacoes' ? ocupLegendHtml() : key === 'pocos' ? pocosLegendHtml() : `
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

        const cardsHtml = LAYER_ORDER.map(key => {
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
        LAYER_ORDER.forEach(async key => {
            let label = 'SHP';
            try {
                const resp = await fetch(getShapefileUrl(key), { method: 'HEAD', cache: 'no-store' });
                const bytes = Number(resp.headers.get('Content-Length'));
                if (!resp.ok) label = 'SHP · indisponível';
                else if (bytes) label = `SHP · ${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB`;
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
                map.fitBounds(layers.limite_df.getBounds(), { padding: [20, 20] });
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
                                      'ra', 'rede_agua_full', 'rede_esgoto_full', 'saneamento_ra', 'pocos']);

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

    map.on('click', (e) => {
        if (isMeasuring) return;
        // As RAs cobrem o DF inteiro: ficam por último, só quando nenhuma outra feição foi clicada
        const ordem = getPanelOrder().filter(k => k !== 'ra').concat('ra');
        for (const key of ordem) {
            const group = layers[key];
            if (!CLICKABLE_LAYERS.has(key) || !group || !map.hasLayer(group)) continue;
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
});
