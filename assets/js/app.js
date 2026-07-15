function appendArrayParams(params, key , arr){
    // Helper principal para query arrays (similares: tmNormalizarLista en helpers.php, normalizarOpcionesCodigos en este archivo).
    // Agrega cada valor no vacío como parámetro repetido: ?codigo=A&codigo=B
    if (!Array.isArray(arr) || arr.length === 0 ) return;
    arr.forEach(v => {
        // Evita enviar nulos/undefined/blancos que romperían filtros backend.
        if (v !== null && v !== undefined && String(v).trim() !== ''){
            params.append(key, String(v));
        }
    });
}



/* == Estado global de la aplicación ==
    Navegación, filtros y estado compartido del dashboard. */
function dashboard() {
    return {
          /* == Estado de navegación ==
              Guarda la vista activa y el paso que debe mostrarse. */
        paso: 0,
        vistaActiva: Alpine.$persist(null).as('tm_vistaActiva'),
        vistaAnterior: null,
        mensajeVista: '',
        modalEstadisticas: {
            abierto: false,
            tipo: 'downtime',
        },
        modalTendencia: {
            abierto: false,
        tipo: 'tendencia',
        },
        modalExportacionCargando: false,
        solicitudesOpcionesExportacionEnCurso: {},

        vistasDisponibles: [
            {
                id: 'ponderacion',
                titulo: 'Ponderación',
                descripcion: 'Ranking inicial de equipos por horas y eventos.',
                nota: 'Ideal para arrancar el análisis sin elegir un código.',
            },
            {
                id: 'riesgo',
                titulo: 'Riesgo',
                descripcion: 'Dispersión de códigos de falla sobre horas y eventos.',
                nota: 'Sirve para explorar qué códigos dominan el downtime.',
            },
            {
                id: 'tendencia',
                titulo: 'Tendencia',
                descripcion: 'Evolución mensual del código seleccionado.',
                nota: 'Requiere seleccionar un código de tiempo muerto.',
            },
            {
                id: 'estadisticas',
                titulo: 'Estadísticas',
                descripcion: 'Histogramas de uptime y downtime del código.',
                nota: 'Requiere seleccionar un código de tiempo muerto.',
            },
        ],

        tieneBinsEstadisticas(tipo) {
            const clave = tipo === 'uptime' ? 'uptime' : 'downtime';
            const bins = this.datosEstadisticas?.[clave]?.bins;
            return Array.isArray(bins) && bins.length > 0;
        },

        async abrirModalEstadisticas(tipo) {
            const tipoModal = (tipo === 'uptime') ? 'uptime' : 'downtime';

            if (!this.filtrosValidosParaVista('estadisticas')) {
                this.mensajeVista = this.obtenerMensajeFiltrosRequeridos('estadisticas');
                return;
            }

            if (!this.tieneBinsEstadisticas(tipoModal)) {
                await this.cargarEstadisticas();
            }

            this.modalEstadisticas.tipo = tipoModal;
            this.modalEstadisticas.abierto = true;

            await this.esperarRender();
            await this.dibujarEstadisticasEnModal();
        },

        cerrarModalEstadisticas() {
            this.modalEstadisticas.abierto = false;
            if (this.charts.histEstadisticasModal) {
                this.charts.histEstadisticasModal.destroy();
                this.charts.histEstadisticasModal = null;
            }
        },

        async abrirModalTendencia(tipo) {
            const tipoModal = (tipo === 'uptime') ? 'uptime' : 'tendencia';

            if(!this.filtrosValidosParaVista('tendencia')) {
                this.mensajeVista = this.obtenerMensajeFiltrosRequeridos('tendencia');
                return;
            }

            this.modalTendencia.tipo = tipoModal;
            this.modalTendencia.abierto = true;

            await this.esperarRender();

            if (tipoModal === 'tendencia') {
                await this.cargarTendencia();
            } else {
                await this.cargarUptimeVsDowntime();
            }
        },

        cerrarModalTendencia(){
            this.modalTendencia.abierto = false;

            if (this.charts.uptimeVsDowntime) {
                this.charts.uptimeVsDowntime.destroy();
                this.charts.uptimeVsDowntime = null;
            }
            this.disposeTendenciaAmcharts();
        },

        cerarModalTendencia(){
            this.cerrarModalTendencia();
        },

        agregarTituloEje(axis, root, texto, orientacion = 'x', tamanoEje = 12) {
            if (!axis || !root || !texto) return;

            const fontSizeEje = Number(tamanoEje || 12);
            const renderer = typeof axis.get === 'function' ? axis.get('renderer') : null;
            if (renderer?.labels?.template?.setAll) {
                renderer.labels.template.setAll({
                    fontSize: fontSizeEje,
                });
            }

            const etiqueta = am5.Label.new(root, {
                text: String(texto),
                fontSize: fontSizeEje,
                fontWeight: '600',
                fill: am5.color(0x111827),
            });

            if (orientacion === 'y') {
                etiqueta.setAll({
                    rotation: -90,
                    y: am5.p50,
                    centerX: am5.p50,
                    centerY: am5.p50,
                    paddingRight: 12,
                });
                axis.children.unshift(etiqueta);
                return;
            }

            etiqueta.setAll({
                x: am5.p50,
                centerX: am5.p50,
                paddingTop: 10,
            });
            axis.children.push(etiqueta);
        },

        agregarMarcadoresLineaSerie(root, serie, opciones = {}) {
            if (!root || !serie || !serie.bullets || typeof serie.bullets.push !== 'function') return;

            const radio = Math.max(2, Number(opciones?.radio || 4));
            const grosorBorde = Math.max(0, Number(opciones?.grosorBorde || 1.5));
            const colorBorde = opciones?.colorBorde || am5.color(0xffffff);
            const colorFallback = opciones?.colorFallback || am5.color(0x0f766e);

            serie.bullets.push((_root, linea) => {
                const colorSerie = (linea && typeof linea.get === 'function')
                    ? (linea.get('stroke') || linea.get('fill') || colorFallback)
                    : colorFallback;

                const marcador = am5.Circle.new(root, {
                    radius: radio,
                    fill: colorSerie,
                    stroke: colorBorde,
                    strokeWidth: grosorBorde,
                });

                return am5.Bullet.new(root, { sprite: marcador });
            });
        },

        crearTooltipRiesgo(root, punto) {
            const indice = Number(punto?.indice || 0);
            const codigo = String(punto?.codigo || '').trim();
            const descripcion = String(punto?.descripcion || '').trim();
            const horas = Number(punto?.x || 0);
            const eventos = Number(punto?.y || 0);

            const tooltip = am5.Tooltip.new(root, {
                pointerOrientation: 'right',
                autoTextColor: false,
                getFillFromSprite: false,
                getStrokeFromSprite: false,
                keepTargetHover: true,
            });

            tooltip.label.setAll({
                fill: am5.color(0x111827),
                fontSize: 11,
                text: `[bold][${indice}] ${codigo}[/]\n${descripcion}\nHoras: ${horas.toFixed(2)}\nEventos: ${eventos}`,
            });

            tooltip.get('background').setAll({
                fill: am5.color(0xffffff),
                fillOpacity: 0.98,
                stroke: am5.color(0x000000),
                strokeWidth: 1,
                pointerLength: 28,
                pointerBaseWidth: 2,
            });

            return tooltip;
        },

        crearMarcadorRiesgo(root, punto, opciones = {}) {
            // Valores base del marcador; permiten ajustar tamano sin alterar la logica de click.
            const radio = Number(opciones.radio || 10);
            const fontSize = Number(opciones.fontSize || 12);
            const dimension = Number(opciones.dimension || 24);
            const interactivo = opciones.interactivo !== false;
            const usarTooltip = opciones.usarTooltip === true;
            const resaltado = opciones.resaltado === true;
            const onSelect = typeof opciones.onSelect === 'function' ? opciones.onSelect : null;

            const marker = am5.Container.new(root, {
                width: dimension,
                height: dimension,
                centerX: am5.p50,
                centerY: am5.p50,
                interactive: interactivo,
                interactiveChildren: true,
                cursorOverStyle: interactivo ? 'pointer' : 'default',
            });

            const hitArea = am5.Circle.new(root, {
                radius: Math.max(radio + 4, radio * 1.35),
                fill: am5.color(0xffffff),
                fillOpacity: 0.01,
                strokeOpacity: 0,
                centerX: am5.p50,
                centerY: am5.p50,
                interactive: interactivo,
                cursorOverStyle: interactivo ? 'pointer' : 'default',
            });

            const circle = am5.Circle.new(root, {
                radius: radio,
                fill: am5.color(0xdc2626),
                stroke: resaltado ? am5.color(0xfacc15) : am5.color(0x000000),
                strokeWidth: resaltado ? 2.5 : 1,
                centerX: am5.p50,
                centerY: am5.p50,
                interactive: interactivo,
                cursorOverStyle: interactivo ? 'pointer' : 'default',
            });

            if (resaltado) {
                const halo = am5.Circle.new(root, {
                    radius: radio + 4,
                    fill: am5.color(0xfacc15),
                    fillOpacity: 0.16,
                    stroke: am5.color(0xfacc15),
                    strokeOpacity: 0.95,
                    strokeWidth: 1.2,
                    centerX: am5.p50,
                    centerY: am5.p50,
                    interactive: false,
                });
                marker.children.push(halo);
            }

            const label = am5.Label.new(root, {
                text: String(punto?.indice ?? ''),
                centerX: am5.p50,
                centerY: am5.p50,
                fill: am5.color(0xffffff),
                fontSize,
                fontWeight: '700',
                interactive: interactivo,
                cursorOverStyle: interactivo ? 'pointer' : 'default',
            });

            marker.children.push(hitArea);
            marker.children.push(circle);
            marker.children.push(label);

            // Un unico handler para que cualquier parte del punto haga lo mismo.
            const seleccionar = () => {
                if (onSelect) onSelect(punto);
            };

            if (interactivo && usarTooltip) {
                const tooltip = this.crearTooltipRiesgo(root, punto);
                marker.setAll({
                    tooltip,
                    tooltipPosition: 'pointer',
                });
                hitArea.set('tooltip', tooltip);
                circle.set('tooltip', tooltip);

                const activar = () => {
                    marker.showTooltip();
                };
                const desactivar = () => {
                    marker.hideTooltip();
                };

                marker.events.on('pointerover', activar);
                marker.events.on('pointerout', desactivar);
                hitArea.events.on('pointerover', activar);
                hitArea.events.on('pointerout', desactivar);
                circle.events.on('pointerover', activar);
                circle.events.on('pointerout', desactivar);

                marker.events.on('click', seleccionar);
                hitArea.events.on('click', seleccionar);
                circle.events.on('click', seleccionar);
                // El indice del punto tambien es clickeable (no solo el circulo).
                label.events.on('click', seleccionar);
                return marker;
            }

            if (interactivo) {
                marker.events.on('click', seleccionar);
                hitArea.events.on('click', seleccionar);
                circle.events.on('click', seleccionar);
                label.events.on('click', seleccionar);
            }

            return marker;
        },

        async dibujarEstadisticasEnModal() {
            if (this.charts.histEstadisticasModal) this.charts.histEstadisticasModal.destroy();

            await this.esperarRender();
            const contenedor = document.getElementById('chart-hist-estadisticas-modal');
            if (!contenedor) return;
            contenedor.innerHTML = '';
            const host = document.createElement('div');
            host.className = 'grafica-amcharts';
            host.style.width = '100%';
            host.style.height = '100%';
            contenedor.appendChild(host);

            const esUptime = this.modalEstadisticas.tipo === 'uptime';
            const bins = esUptime ? (this.datosEstadisticas.uptime?.bins || []) : (this.datosEstadisticas.downtime?.bins || []);
            const etiqueta = esUptime ? 'Uptime (Horas)' : 'Downtime (Horas)';
            const color = esUptime ? '#2ecc71' : '#e74c3c';

            if (bins.length === 0) return;

            const root = am5.Root.new(host);
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: false,
                panY: false,
                wheelX: 'none',
                wheelY: 'none',
            }));

            const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
                categoryField: 'intervalo',
                renderer: am5xy.AxisRendererX.new(root, {
                    minGridDistance: 40,
                }),
            }));
            xAxis.get('renderer').labels.template.setAll({
                rotation: -25,
                centerY: am5.p50,
                centerX: am5.p100,
                oversizedBehavior: 'truncate',
                maxWidth: 90,
            });

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                strictMinMax: false,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Intervalo (horas)', 'x');
            this.agregarTituloEje(yAxis, root, 'Frecuencia', 'y');

            const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                name: etiqueta,
                xAxis,
                yAxis,
                valueYField: 'frecuencia',
                categoryXField: 'intervalo',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{name}[/]\n{categoryX}\nFrecuencia: {valueY}',
                }),
            }));

            const colorCol = am5.color(color);
            series.columns.template.setAll({
                fill: colorCol,
                stroke: colorCol,
                width: am5.percent(88),
            });

            const data = bins.map((b) => ({
                intervalo: `${Number(b.inicio).toFixed(2)} - ${Number(b.fin).toFixed(2)}`,
                frecuencia: Number(b.frecuencia || 0),
            }));
            xAxis.data.setAll(data);
            series.data.setAll(data);

            const exporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: esUptime ? 'estadisticas_uptime' : 'estadisticas_downtime',
                pngOptions: { quality: 1 },
            });

            this.charts.histEstadisticasModal = {
                root,
                hostEl: host,
                exporting,
                destroy() {
                    if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                    if (root && typeof root.dispose === 'function') root.dispose();
                    if (host) host.innerHTML = '';
                },
            };

            const botonDescargaModal = document.getElementById('descargar-estadisticas-modal');
            if (botonDescargaModal) {
                botonDescargaModal.onclick = async () => {
                    if (!this.charts.histEstadisticasModal) return;
                    const subtitulo = esUptime ? 'Uptime' : 'Downtime';
                    const titulo = this.tituloGrafica('estadisticas', subtitulo);
                    const archivo = esUptime ? 'estadisticas_uptime.png' : 'estadisticas_downtime.png';
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.charts.histEstadisticasModal.exporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, archivo, titulo);
                };
            }
        },
        
                /* == Filtros globales ==
                     Base común que alimenta todas las consultas y gráficos. */
        filtros: Alpine.$persist ({
                    fechaIni: '',
                    fechaFin: '',
            planta: '',
            mini: '',
            equipo: '',
            programado: '',
            asignacion: '',
            codigos: [],
            codigosRiesgo: [],
            codigo: '',
            descripcion: '',
            pesoHoras: 0.5,
            pesoEventos: 0.5,
        }).as('tm_filtros'),
        seleccion: {
            planta: null,
            equipo: null,
            codigo: null,
            descripcion: null,
        },
        chipsCodigosAbiertos: false,
                /* == Datos de cada paso ==
                     Conserva lo que devuelve cada consulta para reutilizarlo en pantalla. */
                opcionesEquipos: [],
            opcionesAsignaciones: [],
        opcionesCodigos: [],
        datosRiesgo: [],
        datosUptimeVsDowntime: [],
                riesgoCodigoResaltado: '',
        riesgoTablaBusqueda: '',
        riesgoTablaPaginaActual: 1,
        riesgoTablaTamPagina: 25,
        riesgoTablaMostrarTodos: false,
        datosEstadisticas: {
            downtime: {bins: []},
            uptime: {bins: []},
        },
        periodoTendencia: Alpine.$persist('mes').as('tm_periodo_tendencia'),
        periodoUptime: Alpine.$persist('mes').as('tm_periodo_uptime'),
        
                /* == Gráficos y exportación ==
                     Mantiene los charts activos y el modal de descarga sincronizado. */
        charts: {},
        tendenciaAmchartsRoot: null,
        tendenciaAmchartsExporting: null,
        tendenciaAmchartsChart: null,
        tendenciaAmchartsXAxis: null,
        tendenciaAmchartsYAxis: null,
        tendenciaAmchartsLegend: null,
        tendenciaAmchartsHostEl: null,
        tendenciaTotalAmchartsRoot: null,
        tendenciaTotalAmchartsExporting: null,
        tendenciaTotalAmchartsChart: null,
        tendenciaTotalAmchartsXAxis: null,
        tendenciaTotalAmchartsYAxis: null,
        tendenciaTotalAmchartsHostEl: null,
        tendenciaPeriodoAmcharts: {
            mes: null,
            semana: null,
            dia: null,
            donut: null,
        },
        tendenciaRenderToken: 0,
        vistaCargaEnCurso: null,
        vistaCargaEnCursoClave: '',
        _imgPonderacionOffscreen: null,
        _imgRiesgoOffscreen: null,
        _imgTendenciaMesOffscreen: null,
        _imgTendenciaSemanaOffscreen: null,
        _imgTendenciaDiaOffscreen: null,
        _imgTendenciaTotalOffscreen: null,
        _imgTendenciaFormatoOffscreen: null,
        _imgUptimeVsDowntimeMesOffscreen: null,
        _imgUptimeVsDowntimeSemanaOffscreen: null,
        _imgUptimeVsDowntimeDiaOffscreen: null,
        _imgUptimeVsDowntimeOffscreen: null,
        _imgEstadisticasDowntimeOffscreen: null,
        _imgEstadisticasUptimeOffscreen: null,
        _datosRiesgoExportacion: [],
        _filasTendenciaExportacion: [],
        modalExportar:{
            abierto: false,
            comunes: {
                fechaIni: '',
                fechaFin: '',
                pesoHoras: 0.5,
                pesoEventos: 0.5,
            },
            secciones: {
                ponderacion: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                    },
                },
                riesgo: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                    },
                },
                tendencia: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                    },
                },
                estadisticas: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                        tipoEstadistica: 'ambos',
                    },
                },
            },
            opciones: {
                ponderacion: { equipos: [] },
                riesgo: { equipos: [], codigos: [] },
                estadisticas: { equipos: [], codigos: [] },
            },
        },
        modalExportarReporte: {
            abierto: false,
            comunes: {
                fechaIni: '',
                fechaFin: '',
                pesoHoras: 0.5,
                pesoEventos: 0.5,
            },
            secciones: {
                ponderacion: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                    },
                },
                riesgo: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                    },
                },
                tendencia: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                    },
                },
                estadisticas: {
                    filtros: {
                        planta: '',
                        equipo: '',
                        programado: '',
                        codigo: '',
                        codigos: [],
                        tipoEstadistica: 'ambos',
                    },
                },
            },
            opciones: {
                ponderacion: { equipos: [] },
                riesgo: { equipos: [], codigos: [] },
                tendencia: { equipos: [], codigos: [] },
                estadisticas: { equipos: [], codigos: [] },
            },
            opcionesPdf: {
                incluirGraficas: true,
                mimeImagen: 'image/png',
            },
        },

        /* == Inicialización y navegación ==
           Arranca la vista y prepara los datos dependientes del contexto actual. */
        async init() {
            await this.esperarRender();
            this.normalizarFechasIniciales();
            this.actualizarPesoEventos();
            this.modalExportar.secciones = this.crearFiltrosExportacionBase();
            this.modalExportarReporte.secciones = this.crearFiltrosExportacionBase();
            // Carga las opciones dependientes para que el panel no arranque vacío.
            await Promise.all([
                this.cargarOpcionesEquipos(),
                this.cargarOpcionesAsignaciones(),
                this.cargarOpcionesCodigos(),
            ]);

            if (this.vistaActiva) {
                this.paso = this.pasoDesdeVista(this.vistaActiva);
                await this.cargarVistaActual();
            }
        },

        normalizarFechasIniciales() {
            const fechasPorDefecto = new Set(['2025-01-01', '2025-06-30']);

            if (fechasPorDefecto.has(this.filtros.fechaIni)) {
                this.filtros.fechaIni = '';
            }
            if (fechasPorDefecto.has(this.filtros.fechaFin)) {
                this.filtros.fechaFin = '';
            }

            if (this.modalExportar?.comunes) {
                if (fechasPorDefecto.has(this.modalExportar.comunes.fechaIni)) {
                    this.modalExportar.comunes.fechaIni = '';
                }
                if (fechasPorDefecto.has(this.modalExportar.comunes.fechaFin)) {
                    this.modalExportar.comunes.fechaFin = '';
                }
            }

            if (this.modalExportarReporte?.comunes) {
                if (fechasPorDefecto.has(this.modalExportarReporte.comunes.fechaIni)) {
                    this.modalExportarReporte.comunes.fechaIni = '';
                }
                if (fechasPorDefecto.has(this.modalExportarReporte.comunes.fechaFin)) {
                    this.modalExportarReporte.comunes.fechaFin = '';
                }
            }
        },

        // Traduce el paso actual al nombre de la vista correspondiente.
        vistaDesdePaso(paso) {
            return ({
                1: 'ponderacion',
                2: 'riesgo',
                3: 'tendencia',
                4: 'estadisticas',
            })[paso] || null;
        },

        // Traduce el nombre de la vista al paso que usa el breadcrumb.
        pasoDesdeVista(vista) {
            return ({
                ponderacion: 1,
                riesgo: 2,
                tendencia: 3,
                estadisticas: 4,
            })[vista] || 0;
        },

        obtenerCodigoSeleccionado() {
            // Usa el primer código como referencia porque las gráficas leen un solo código activo.
            if (Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                const codigo = String(this.filtros.codigos[0] || '').trim();
                const descripcion = codigo
                    ? (this.opcionesCodigos.find(item => item.Codigo === codigo)?.Descripcion || this.filtros.descripcion || this.seleccion.descripcion || '')
                    : '';
                return { codigo: codigo, descripcion: descripcion };
            }

            if (this.filtros.codigo) {
                const separador = this.filtros.codigo.indexOf('|');
                return {
                    codigo: separador >= 0 ? this.filtros.codigo.slice(0, separador) : this.filtros.codigo,
                    descripcion: separador >= 0 ? this.filtros.codigo.slice(separador + 1) : this.filtros.descripcion,
                };
            }

            if (this.seleccion.codigo) {
                return {
                    codigo: this.seleccion.codigo,
                    descripcion: this.seleccion.descripcion || '',
                };
            }

            return { codigo: '', descripcion: '' };
        },

        formatearFechaGrafica(fecha) {
            if (!fecha) return '';
            const partes = String(fecha).split('-');
            if (partes.length !== 3) return String(fecha);

            const [anioTexto, mesTexto, diaTexto] = partes;
            const fechaNormalizada = new Date(Number(anioTexto), Number(mesTexto) - 1, Number(diaTexto));
            if (Number.isNaN(fechaNormalizada.getTime())) {
                return String(fecha);
            }

            const dia = String(fechaNormalizada.getDate()).padStart(2, '0');
            const mes = new Intl.DateTimeFormat('es-MX', { month: 'long' }).format(fechaNormalizada);
            const anio = fechaNormalizada.getFullYear();

            return `${dia} ${mes} ${anio}`;
        },

        obtenerFechaTituloGrafica() {
            const fechaIni = this.formatearFechaGrafica(this.filtros.fechaIni);
            const fechaFin = this.formatearFechaGrafica(this.filtros.fechaFin);

            if (!fechaIni && !fechaFin) return '';
            if (!fechaFin || fechaIni === fechaFin) return fechaIni || fechaFin;
            return `${fechaIni} a ${fechaFin}`;
        },

        obtenerPlantaEquipoTitulo() {
            const planta = this.normalizarTextoGrafica(this.filtros.planta);
            const equipo = this.normalizarTextoGrafica(this.filtros.equipo);
            return [planta, equipo].filter(Boolean).join(' ').trim();
        },

        obtenerCodigosTitulo(vista = this.vistaActiva) {
            // Helper principal de codigos para titulado (similares: obtenerCodigosDrilldownActivos, obtenerCodigoUnicoTendencia).
            if (vista === 'tendencia') {
                const codigo = this.obtenerCodigoUnicoTendencia();
                return codigo ? [this.normalizarTextoGrafica(codigo)] : [];
            }
            const codigos = this.obtenerCodigosDrilldownActivos();
            return [...new Set(codigos.map(codigo => this.normalizarTextoGrafica(codigo)).filter(Boolean))];
        },

        obtenerCodigoUnicoTendencia() {
            const codigos = Array.isArray(this.filtros.codigos)
                ? [...new Set(this.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];

            if (codigos.length === 1) {
                return codigos[0];
            }

            if (codigos.length > 1) {
                return '';
            }

            const codigoActual = this.obtenerCodigoSeleccionado().codigo;
            return String(codigoActual || '').trim();
        },

        tieneCodigoUnicoParaTendencia() {
            return Boolean(this.obtenerCodigoUnicoTendencia());
        },

        construirTituloGrafica(vista, tituloBase) {
            // Constructor de títulos enriquecidos (similares: tituloGrafica y obtenerContextoGrafica).
            const partes = [];
            const plantaEquipo = this.obtenerPlantaEquipoTitulo();
            const codigos = vista === 'tendencia' || vista === 'estadisticas' ? this.obtenerCodigosTitulo(vista) : [];
            const fecha = this.obtenerFechaTituloGrafica();

            if (plantaEquipo) {
                partes.push(`${this.normalizarTextoGrafica(tituloBase)} ${plantaEquipo}`.trim());
            } else {
                partes.push(this.normalizarTextoGrafica(tituloBase));
            }

            if (vista === 'riesgo' || vista === 'tendencia' || vista === 'estadisticas') {
                // Formato corto para vistas analíticas centradas en TM específico.
                if (codigos.length > 0) {
                    partes.push(codigos.join(', '));
                }
                if (fecha) {
                    partes.push(fecha);
                }
                return partes.join(' / ');
            }

            return this.obtenerContextoGrafica({ incluirTm: true }) ? `${tituloBase} / ${this.obtenerContextoGrafica({ incluirTm: true })}` : tituloBase;
        },

        normalizarTextoGrafica(texto) {
            return String(texto).replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
        },

        etiquetaCodigoGrafica(codigo) {
            return this.normalizarTextoGrafica(this.etiquetaCodigo(codigo));
        },

        obtenerContextoGrafica({ incluirTm = true } = {}) {
            // Builder de contexto reutilizable (similares: construirTituloGrafica, tituloGrafica).
            const partes = [];

            if (this.filtros.planta) {
                partes.push(this.normalizarTextoGrafica(this.filtros.planta));
            }
            if (this.filtros.equipo) {
                const equipo = this.normalizarTextoGrafica(this.filtros.equipo);
                if (partes.length > 0) {
                    partes[partes.length - 1] = `${partes[partes.length - 1]} ${equipo}`.trim();
                } else {
                    partes.push(equipo);
                }
            }

            if (incluirTm) {
                const codigos = this.obtenerCodigosDrilldownActivos();
                if (codigos.length > 0) {
                    partes.push(codigos.map(codigo => this.etiquetaCodigoGrafica(codigo)).join(', '));
                }
            }

            if (this.filtros.programado) {
                partes.push(this.normalizarTextoGrafica(this.filtros.programado));
            }

            const fechaIni = this.formatearFechaGrafica(this.filtros.fechaIni);
            const fechaFin = this.formatearFechaGrafica(this.filtros.fechaFin);
            if (fechaIni || fechaFin) {
                partes.push(`${fechaIni || 'sin inicio'} a ${fechaFin || 'sin fin'}`);
            }

            return partes.join(' / ');
        },

        tituloGrafica(vista, tituloBase, opciones = {}) {
            if (vista === 'riesgo' || vista === 'tendencia' || vista === 'estadisticas') {
                return this.construirTituloGrafica(vista, tituloBase);
            }

            if (vista === 'ponderacion') {
                const contextoPonderacion = this.obtenerContextoGrafica({ incluirTm: false });
                return contextoPonderacion ? `${tituloBase} / ${contextoPonderacion}` : tituloBase;
            }

            const contexto = this.obtenerContextoGrafica({ incluirTm: opciones.incluirTm !== false });
            return contexto ? `${tituloBase} / ${contexto}` : tituloBase;
        },

        tituloGraficaVisible(vista, tituloBase, opciones = {}) {
            return this.tituloGrafica(vista, tituloBase, opciones);
        },

        tituloUptimeReincidencia() {
            const codigo = this.obtenerCodigoSeleccionado().codigo || '';
            return `Uptime hasta reincidencia de código ${codigo}`.trim();
        },

        tituloGraficaSolo(tituloBase) {
            return tituloBase;
        },

        obtenerCodigosDrilldownActivos() {
            const codigosChips = Array.isArray(this.filtros.codigos)
                ? [...new Set(this.filtros.codigos)].filter(Boolean)
                : [];

            if (codigosChips.length > 0) {
                return codigosChips;
            }

            const codigoActual = this.obtenerCodigoSeleccionado();
            return codigoActual.codigo ? [codigoActual.codigo] : [];
        },

        /* == Sincronización entre dashboard y modales ==
           Mantiene consistencia entre el estado actual (filtros + códigos drilldown)
           y los modales de exportación CSV y PDF.
           
           Problema resuelto: si el usuario hace drill-down en Riesgo (selecciona un código),
           abre exportación, pero no sincronizamos -> exporta datos antiguos de otra sesión.
           
           Solución: cada cambio de filtro/código llama a sincronizarModal*() que copia
           valores actuales al modal, asegurando que la exportación siempre es coherente.
        */
        sincronizarModalExportacionDrilldown() {
            const codigos = this.obtenerCodigosDrilldownActivos();
            const codigoPrincipal = codigos[0] || '';
            const descripcionPrincipal = codigoPrincipal
                ? (this.opcionesCodigos.find(item => item.Codigo === codigoPrincipal)?.Descripcion || '') : '';

            const modales = [this.modalExportar, this.modalExportarReporte];
            for (const modal of modales) {
                if (!modal?.secciones) continue;
                modal.secciones.riesgo.filtros.codigos = [...codigos];
                modal.secciones.riesgo.filtros.codigo = codigos.join(',');

                modal.secciones.tendencia.filtros.codigos = [...codigos];
                modal.secciones.tendencia.filtros.codigo = codigos.join(',');

                modal.secciones.estadisticas.filtros.codigos = [...codigos];
                modal.secciones.estadisticas.filtros.codigo = codigos.join(',');
                modal.secciones.estadisticas.filtros.descripcion = descripcionPrincipal;
            }
        },

        hayModalExportacionAbierto() {
            return Boolean(this.modalExportar?.abierto || this.modalExportarReporte?.abierto);
        },

        obtenerModalExportacion(tipoModal = 'csv') {
            return tipoModal === 'reporte' ? this.modalExportarReporte : this.modalExportar;
        },

        /* == Validación de filtros por vista ==
           Cada vista requiere un conjunto mínimo de filtros para renderizar datos significativos.
           Esta función gating previene que se lance consultas incompletas al servidor:
           
           - ponderacion: solo fechas (análisis top-level)
           - riesgo: fechas + planta + equipo (necesario para scoping)
           - tendencia/estadisticas: fechas + planta + equipo + código (análisis de un TM específico)
           
           Si filtrosValidosParaVista() retorna false, se muestran datos vacíos y mensaje de ayuda.
        */
        obtenerMensajeFiltrosRequeridos(vista = this.vistaActiva) {
            if (vista === 'ponderacion') {
                return 'Selecciona una planta y un equipo para ver la gráfica.';
            }
            if (vista === 'riesgo') {
                return 'Selecciona fecha inicio, fecha fin, planta y equipo para ver la gráfica.';
            }

            return 'Debes seleccionar una planta, un equipo y un código de TM para mostrar la gráfica.';
        },

        filtrosValidosParaVista(vista = this.vistaActiva) {
            if (vista === 'ponderacion') {
                return Boolean(this.filtros.fechaIni && this.filtros.fechaFin);
            }

            if (vista === 'riesgo') {
                return Boolean(this.filtros.fechaIni && this.filtros.fechaFin && this.filtros.planta && this.filtros.equipo);
            }

            if (vista === 'tendencia') {
                return Boolean(this.filtros.fechaIni && this.filtros.fechaFin && this.filtros.planta && this.filtros.equipo && this.tieneCodigoUnicoParaTendencia());
            }

            if (vista === 'estadisticas') {
                return Boolean(this.filtros.fechaIni && this.filtros.fechaFin && this.filtros.planta && this.filtros.equipo && this.obtenerCodigoSeleccionado().codigo);
            }

            return true;
        },

        // Selecciona el código de riesgo y salta a la vista de tendencia.
        seleccionarCodigoRiesgo(codigo){
            // Resuelve descripcion para mantener etiqueta consistente en las vistas siguientes.
            const descripcion = this.opcionesCodigos.find(item => item.Codigo === codigo)?.Descripcion || '';
            // Riesgo fuerza seleccion unica para analizar un solo TM en Tendencia.
            this.filtros.codigos = [codigo];
            this.filtros.codigo = codigo ? `${codigo}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = codigo || null;
            this.seleccion.descripcion = descripcion || null;

            // Si hay modal de exportacion abierto, replica el drill-down tambien ahi.
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();

            // Avanza a la siguiente vista analitica.
            this.seleccionarVista('tendencia');
        },

        // Selecciona el código para estadísticas y abre esa vista.
        seleccionarCodigoEstadisticas(codigo){
            const codigoLimpio = String(codigo || '').trim();
            if (!codigoLimpio) return;

            const etiqueta = codigoLimpio.toLowerCase();
            if (etiqueta === 'otros tm' || etiqueta === 'uptime') return;

            const codigoNormalizado = etiqueta.startsWith('tm ')
                ? codigoLimpio.slice(3).trim()
                : codigoLimpio;
            if (!codigoNormalizado) return;

            const descripcion = this.opcionesCodigos.find(item => item.Codigo === codigoNormalizado)?.Descripcion || '';
            this.filtros.codigos = [codigoNormalizado];
            this.filtros.codigo = codigoNormalizado ? `${codigoNormalizado}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = codigoNormalizado || null;
            this.seleccion.descripcion = descripcion || null;

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();

            this.seleccionarVista('estadisticas');
        },

        // Construye el bloque base del modal para copiar los filtros activos.
        crearFiltrosExportacionBase() {
            return {
                comunes: {
                    fechaIni: this.filtros.fechaIni,
                    fechaFin: this.filtros.fechaFin,
                    pesoHoras: this.filtros.pesoHoras,
                    pesoEventos: this.filtros.pesoEventos,
                },
                ponderacion: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
                        asignacion: this.filtros.asignacion,
                    },
                },
                riesgo: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
                        asignacion: this.filtros.asignacion,
                        codigo: '',
                        codigos: [],
                    },
                },
                tendencia: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
                        asignacion: this.filtros.asignacion,
                        codigo: '',
                        codigos: [],
                    },
                },
                estadisticas: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
                        asignacion: this.filtros.asignacion,
                        codigo: '',
                        codigos: [],
                        tipoEstadistica: 'ambos',
                    },
                },
            };
        },

                /* == Exportación CSV y sincronización ==
                     Mantiene alineado el código visible con el payload que se descargará. */
        sincronizarCodigoSeleccionado(codigo, descripcion) {
            this.filtros.codigo = codigo || '';
            this.filtros.descripcion = descripcion || '';
            this.sincronizarModalExportacionDrilldown();
        },

        async abrirModalExportacion(tipoModal = 'csv') {
            if (this.modalExportacionCargando) return;
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;

            this.modalExportacionCargando = true;

            try {

                modal.secciones = this.crearFiltrosExportacionBase();
                modal.comunes.fechaIni = this.filtros.fechaIni;
                modal.comunes.fechaFin = this.filtros.fechaFin;
                modal.comunes.pesoHoras = this.filtros.pesoHoras;
                modal.comunes.pesoEventos = this.filtros.pesoEventos;

                this.sincronizarModalExportacionDrilldown();

                await Promise.all([
                    this.cargarOpcionesExportacionSeccion('ponderacion', tipoModal),
                    this.cargarOpcionesExportacionSeccion('riesgo', tipoModal),
                    this.cargarOpcionesExportacionSeccion('tendencia', tipoModal),
                    this.cargarOpcionesExportacionSeccion('estadisticas', tipoModal),
                    this.cargarOpcionesCodigosExportacion('riesgo', tipoModal),
                    this.cargarOpcionesCodigosExportacion('tendencia', tipoModal),
                    this.cargarOpcionesCodigosExportacion('estadisticas', tipoModal),
                ]);

                // Reaplica filtros tras cargar opciones: x-model puede vaciar selects ocultos antes de abrir.
                modal.secciones = this.crearFiltrosExportacionBase();
                this.sincronizarModalExportacionDrilldown();

                if (tipoModal === 'reporte') {
                    this.modalExportar.abierto = false;
                } else {
                    this.modalExportarReporte.abierto = false;
                }

                modal.abierto = true;
            } finally {
                this.modalExportacionCargando = false;
            }
        },

        // Abre el modal de exportación con una copia de los filtros actuales.
        async abrirModalExportar(){
            await this.abrirModalExportacion('csv');
        },

        // Abre el modal de exportación de reporte PDF con filtros iniciales del dashboard.
        async abrirModalExportarReporte() {
            await this.abrirModalExportacion('reporte');
        },

        // Cierra el modal de exportación sin tocar el estado del dashboard.
        cerrarModalExportar(){
            this.cerrarModalExportacion('csv');
        },

        cerrarModalExportarReporte() {
            this.cerrarModalExportacion('reporte');
        },

        cerrarModalExportacion(tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;
            modal.abierto = false;
            if (tipoModal === 'reporte') {
                this._imgPonderacionOffscreen = null;
                this._imgRiesgoOffscreen = null;
                this._imgTendenciaMesOffscreen = null;
                this._imgTendenciaSemanaOffscreen = null;
                this._imgTendenciaDiaOffscreen = null;
                this._imgTendenciaTotalOffscreen = null;
                this._imgTendenciaFormatoOffscreen = null;
                this._imgUptimeVsDowntimeMesOffscreen = null;
                this._imgUptimeVsDowntimeSemanaOffscreen = null;
                this._imgUptimeVsDowntimeDiaOffscreen = null;
                this._imgUptimeVsDowntimeOffscreen = null;
                this._imgEstadisticasDowntimeOffscreen = null;
                this._imgEstadisticasUptimeOffscreen = null;
                this._datosRiesgoExportacion = [];
                this._filasTendenciaExportacion = [];
            }
        },

        construirFilasTablaTendenciaPdf(datos, codigoSeleccionado = '') {
            const filas = Array.isArray(datos) ? datos : [];
            const codigo = String(codigoSeleccionado || '').trim();

            const totalPorFormato = new Map();
            let totalTmGeneral = 0;

            for (const fila of filas) {
                const formato = String(fila?.Formato ?? '').trim() || 'SIN_FORMATO';
                const horas = Number(fila?.TotalHoras ?? 0);
                const horasValidas = Number.isFinite(horas) ? Number(horas) : 0;
                totalTmGeneral += horasValidas;
                totalPorFormato.set(formato, Number(totalPorFormato.get(formato) || 0) + horasValidas);
            }

            return filas
                .map((fila, indice) => {
                    const fechaInicio = String(fila?.FechaInicio ?? '').trim();
                    const fechaFin = String(fila?.FechaFin ?? '').trim();
                    const formato = String(fila?.Formato ?? '').trim() || 'SIN_FORMATO';
                    const horas = Number(fila?.TotalHoras ?? 0);
                    const totalFormato = Number(totalPorFormato.get(formato) || 0);
                    const porcentajeFormatoTm = totalTmGeneral > 0
                        ? (totalFormato / totalTmGeneral) * 100
                        : 0;

                    return {
                        indice: indice + 1,
                        codigo,
                        porcentajeFormatoTm: Number.isFinite(porcentajeFormatoTm) ? Number(porcentajeFormatoTm) : 0,
                        formato,
                        fechaInicio,
                        fechaFin,
                        duracionTmHoras: Number.isFinite(horas) ? Number(horas) : 0,
                    };
                })
                .filter((fila) => fila.formato || fila.duracionTmHoras > 0 || fila.porcentajeFormatoTm > 0);
        },

        /* == Payload de exportación multi-sección ==
           Estructura JSON que agrupa filtros + datos para cada sección (ponderación, riesgo, tendencia, estadísticas).
           El backend (exportar_excel.php, exportar_reporte.php) recibe este payload y genera el archivo final.
           
           Protocolo:
           - contrato: versión del formato (para evolución futura)
           - orden: secuencia de secciones en el archivo (determinista)
           - comunes: pesos y fechas compartidas por todas las secciones
           - secciones[]: cada sección tiene clave, filtros y (opcionalmente) data/opciones
        */
        construirPayloadExportacionBase(tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal?.secciones) return null;

            const fechaIni = modal.comunes?.fechaIni || '';
            const fechaFin = modal.comunes?.fechaFin || '';
            const pesoHoras = this.normalizarPeso(modal.comunes?.pesoHoras);
            const pesoEventos = Number((1 - pesoHoras).toFixed(2));
            const codigosRiesgo = Array.isArray(modal.secciones.riesgo.filtros.codigos)
                ? [...new Set(modal.secciones.riesgo.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];
            const codigosEstadisticas = Array.isArray(modal.secciones.estadisticas.filtros.codigos)
                ? [...new Set(modal.secciones.estadisticas.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];

            return {
                contrato: 'exportacion-unificada',
                orden: ['ponderacion', 'riesgo', 'tendencia', 'estadisticas'],
                comunes: {
                    fechaIni,
                    fechaFin,
                    pesoHoras,
                    pesoEventos,
                },
                secciones: [
                    {
                        clave: 'ponderacion',
                        filtros: {
                            ...modal.secciones.ponderacion.filtros,
                            fechaIni,
                            fechaFin,
                            pesoHoras,
                            pesoEventos,
                        },
                    },
                    {
                        clave: 'riesgo',
                        filtros: {
                            ...modal.secciones.riesgo.filtros,
                            fechaIni,
                            fechaFin,
                            codigo: codigosRiesgo.join(','),
                            codigos: codigosRiesgo,
                        },
                    },
                    {
                        clave: 'tendencia',
                        filtros: {
                            ...modal.secciones.tendencia.filtros,
                            fechaIni,
                            fechaFin,
                            codigo: (Array.isArray(modal.secciones.tendencia.filtros.codigos) && modal.secciones.tendencia.filtros.codigos.length > 0)
                                ? modal.secciones.tendencia.filtros.codigos.join(',')
                                : (modal.secciones.tendencia.filtros.codigo || ''),
                            codigos: Array.isArray(modal.secciones.tendencia.filtros.codigos)
                                ? [...new Set(modal.secciones.tendencia.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                                : [],
                        },
                    },
                    {
                        clave: 'estadisticas',
                        filtros: {
                            ...modal.secciones.estadisticas.filtros,
                            fechaIni,
                            fechaFin,
                            codigo: codigosEstadisticas.join(','),
                            codigos: codigosEstadisticas,
                        },
                    },
                ],
            };
        },

        /* == Envío de payload a servidor (técnica POST dinámico) ==
           Crea un formulario HTML temporal, serializa el payload JSON como campo oculto,
           y lo POSTea al endpoint. El servidor responde con archivo descargable (CSV o PDF).
           
           Ventajas sobre fetch:
           - El navegador maneja la descarga de archivo automáticamente
           - Sin CORS complications para descargas
           - Compatible con Content-Disposition: attachment
           
           Seguridad: incluye token CSRF del servidor para proteger contra ataques cross-site.
        */
        enviarPayloadExportacion({ endpoint, payload }) {
            if (!endpoint || !payload) return;

            const form = document.createElement('form');
            form.method = 'POST';
            form.action = endpoint;
            form.target = '_blank';
            form.style.display = 'none';

            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = 'payload';
            input.value = JSON.stringify(payload);
            form.appendChild(input);

            const csrfInput = document.createElement('input');
            csrfInput.type = 'hidden';
            csrfInput.name = 'csrf_token';
            csrfInput.value = String(window.TM_CSRF_TOKEN || '');
            form.appendChild(csrfInput);

            document.body.appendChild(form);
            form.submit();
            form.remove();
        },

        normalizarMimeImagenPdf(mimeImagen) {
            // Helper principal de formato de salida (similares: normalizarCalidadImagenPdf y capturarImagenGraficaPdf).
            // Fuerza whitelist para evitar tipos no soportados por los endpoints de exportación.
            return mimeImagen === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        },

        normalizarCalidadImagenPdf(calidadImagen) {
            // Normaliza calidad al rango permitido por canvas.toDataURL y export plugins.
            const calidad = Number(calidadImagen);
            if (!Number.isFinite(calidad)) return 0.92;
            if (calidad < 0.1) return 0.1;
            if (calidad > 1) return 1;
            return Number(calidad.toFixed(2));
        },

        capturarImagenGraficaPdf(grafica, mimeImagen, calidadImagen) {
            // Captura directa desde canvas activo (similar: obtenerDataUriDesdeExporting para offscreen amCharts).
            if (!grafica?.canvas) return '';

            const mime = this.normalizarMimeImagenPdf(mimeImagen);
            const calidad = this.normalizarCalidadImagenPdf(calidadImagen);
            try {
                return grafica.canvas.toDataURL(mime, calidad);
            } catch (err) {
                console.warn('No se pudo exportar la imagen de la gráfica con el formato indicado:', err);
                return grafica.canvas.toDataURL('image/png');
            }
        },

        construirFilasTablaEstadisticasPdf(tipo) {
            const clave = tipo === 'uptime' ? 'uptime' : 'downtime';
            const bins = Array.isArray(this.datosEstadisticas?.[clave]?.bins) ? this.datosEstadisticas[clave].bins : [];

            return bins.map((bin, indice) => ({
                indice: indice + 1,
                inicio: Number(bin.inicio || 0),
                fin: Number(bin.fin || 0),
                frecuencia: Number(bin.frecuencia || 0),
                densidad: Number(bin.densidad || 0),
                densidadAcumulada: Number(bin.densidadAcumulada || 0),
            }));
        },

        construirFilasIndiceRiesgoPdf() {
            const datos = Array.isArray(this._datosRiesgoExportacion) ? this._datosRiesgoExportacion : [];
            const acumulado = new Map();

            datos.forEach((fila) => {
                const codigo = String(fila?.Codigo || '').trim();
                if (!codigo) return;

                const actual = acumulado.get(codigo) || {
                    codigo,
                    descripcion: String(fila?.Descripcion || '').trim(),
                    totalEventos: 0,
                    totalHoras: 0,
                };

                actual.descripcion = actual.descripcion || String(fila?.Descripcion || '').trim();
                actual.totalEventos += Number(fila?.TotalEventos || 0);
                actual.totalHoras += Number(fila?.TotalHoras || 0);
                acumulado.set(codigo, actual);
            });

            return Array.from(acumulado.values()).map((fila, indice) => ({
                indice: indice + 1,
                codigo: fila.codigo,
                descripcion: fila.descripcion,
                totalEventos: Number(fila.totalEventos || 0),
                totalHoras: Number(fila.totalHoras || 0),
            }));
        },

        construirFilasIndiceRiesgoVista() {
            const datos = Array.isArray(this.datosRiesgo) ? this.datosRiesgo : [];

            return datos
                .map((fila, indice) => ({
                    indice: indice + 1,
                    codigo: String(fila?.Codigo || '').trim(),
                    descripcion: String(fila?.Descripcion || '').trim(),
                    totalEventos: Number(fila?.TotalEventos || 0),
                    totalHoras: Number(fila?.TotalHoras || 0),
                }))
                .filter((fila) => fila.codigo);
        },

        construirFilasIndiceRiesgoVistaFiltradas() {
            const filas = this.construirFilasIndiceRiesgoVista();
            const termino = String(this.riesgoTablaBusqueda || '').trim().toLowerCase();
            if (!termino) return filas;

            return filas.filter((fila) => {
                const codigo = String(fila.codigo || '').toLowerCase();
                const descripcion = String(fila.descripcion || '').toLowerCase();
                return codigo.includes(termino) || descripcion.includes(termino);
            });
        },

        totalPaginasIndiceRiesgoVista() {
            if (this.riesgoTablaMostrarTodos) return 1;
            const totalFilas = this.construirFilasIndiceRiesgoVistaFiltradas().length;
            const tam = Math.max(1, Number(this.riesgoTablaTamPagina || 25));
            return Math.max(1, Math.ceil(totalFilas / tam));
        },

        construirFilasIndiceRiesgoVistaPaginadas() {
            const filas = this.construirFilasIndiceRiesgoVistaFiltradas();
            if (this.riesgoTablaMostrarTodos) {
                this.riesgoTablaPaginaActual = 1;
                return filas;
            }

            const tam = Math.max(1, Number(this.riesgoTablaTamPagina || 25));
            const totalPaginas = Math.max(1, Math.ceil(filas.length / tam));
            const pagina = Math.min(Math.max(1, Number(this.riesgoTablaPaginaActual || 1)), totalPaginas);
            this.riesgoTablaPaginaActual = pagina;

            const inicio = (pagina - 1) * tam;
            return filas.slice(inicio, inicio + tam);
        },

        avanzarPaginaIndiceRiesgoVista() {
            const total = this.totalPaginasIndiceRiesgoVista();
            this.riesgoTablaPaginaActual = Math.min(total, Number(this.riesgoTablaPaginaActual || 1) + 1);
        },

        retrocederPaginaIndiceRiesgoVista() {
            this.riesgoTablaPaginaActual = Math.max(1, Number(this.riesgoTablaPaginaActual || 1) - 1);
        },

        onBuscarIndiceRiesgoVista() {
            this.riesgoTablaPaginaActual = 1;
        },

        toggleMostrarTodosIndiceRiesgoVista() {
            this.riesgoTablaMostrarTodos = !this.riesgoTablaMostrarTodos;
            this.riesgoTablaPaginaActual = 1;
        },

        normalizarCodigoRiesgo(codigo) {
            return String(codigo || '').trim().toUpperCase();
        },

        esCodigoRiesgoResaltado(codigo) {
            const actual = this.normalizarCodigoRiesgo(this.riesgoCodigoResaltado);
            const comparado = this.normalizarCodigoRiesgo(codigo);
            return Boolean(actual) && actual === comparado;
        },

        async seleccionarCodigoTablaRiesgo(codigo) {
            const codigoNormalizado = this.normalizarCodigoRiesgo(codigo);
            if (!codigoNormalizado) return;

            // Toggle de resaltado: click en el mismo codigo limpia la seleccion.
            this.riesgoCodigoResaltado = this.esCodigoRiesgoResaltado(codigoNormalizado)
                ? ''
                : codigoNormalizado;

            // Redibuja usando dataset completo para conservar escala y posicion relativa del punto.
            if (Array.isArray(this.datosRiesgo) && this.datosRiesgo.length > 0) {
                await this.dibujarRiesgo(this.datosRiesgo);
            }
        },

        obtenerDatosRiesgoParaGrafica(datos = []) {
            const lista = Array.isArray(datos) ? datos : [];
            // Metadata auxiliar para preservar indice visual original y comparar codigo normalizado.
            const listaNormalizada = lista.map((fila, indice) => ({
                ...fila,
                __indiceOriginal: indice + 1,
                __codigoNormalizado: this.normalizarCodigoRiesgo(fila?.Codigo || ''),
            }));

            const codigoSeleccionado = this.normalizarCodigoRiesgo(this.riesgoCodigoResaltado);
            // Sin resaltado activo se grafica todo el universo de codigos.
            if (!codigoSeleccionado) return listaNormalizada;

            // Con resaltado activo solo se dibuja el codigo seleccionado en la tabla indice.
            return listaNormalizada.filter((fila) => fila.__codigoNormalizado === codigoSeleccionado);
        },

        construirSeccionesReportePdf(opcionesPdf = {}) {
            // Orquestador principal del contrato PDF (similares: construirPayloadExportacionBase y cargarGraficasParaReporte).
            // Devuelve graficas + tablas en una estructura estable para exportar_reporte.php.
            const incluirGraficas = opcionesPdf.incluirGraficas !== false;
            const mimeImagen = this.normalizarMimeImagenPdf(opcionesPdf.mimeImagen);
            const calidadImagen = this.normalizarCalidadImagenPdf();

            const capturaOCanvas = (clave, chart) => {
                // Prioridad 1: canvas visible (cuando la vista ya está renderizada).
                if (!incluirGraficas) return '';
                const ids = {
                    ponderacion: 'chart-ponderacion',
                    
                    riesgo: 'chart-riesgo',
                    uptime_vs_downtime: 'chart-uptime',
                };
                const id = ids[clave];
                const canvas = id ? document.getElementById(id) : null;
                const rect = canvas?.getBoundingClientRect();

                if (chart?.canvas && rect && rect.width > 0) {
                    return this.capturarImagenGraficaPdf(chart, mimeImagen, calidadImagen);
                }

                // Prioridad 2: imagen offscreen precalculada para exportación.
                const offscreen = {
                    ponderacion: this._imgPonderacionOffscreen,
                    riesgo: this._imgRiesgoOffscreen,
                    tendencia_mes: this._imgTendenciaMesOffscreen,
                    tendencia_semana: this._imgTendenciaSemanaOffscreen,
                    tendencia_dia: this._imgTendenciaDiaOffscreen,
                    uptime_vs_downtime_mes: this._imgUptimeVsDowntimeMesOffscreen,
                    uptime_vs_downtime_semana: this._imgUptimeVsDowntimeSemanaOffscreen,
                    uptime_vs_downtime_dia: this._imgUptimeVsDowntimeDiaOffscreen,
                    uptime_vs_downtime: this._imgUptimeVsDowntimeOffscreen,
                    estadisticas_downtime: this._imgEstadisticasDowntimeOffscreen,
                    estadisticas_uptime: this._imgEstadisticasUptimeOffscreen,
                };

                return offscreen[clave] || '';
            };

            // Catálogo de gráficas a incluir en el reporte y su estado de inclusión.
            const graficas = [
                { clave: 'ponderacion', titulo: this.tituloGrafica('ponderacion', 'Top de equipos de tiempos muertos'), imagen: capturaOCanvas('ponderacion', this.charts.ponderacion) },
                { clave: 'riesgo', titulo: this.tituloGrafica('riesgo', 'Riesgo', { incluirTm: false }), imagen: capturaOCanvas('riesgo', this.charts.riesgo) },
                { clave: 'tendencia_mes', titulo: this.tituloGrafica('tendencia', 'Tendencia por Mes'), imagen: capturaOCanvas('tendencia_mes', null) },
                { clave: 'tendencia_semana', titulo: this.tituloGrafica('tendencia', 'Tendencia por Semana'), imagen: capturaOCanvas('tendencia_semana', null) },
                { clave: 'tendencia_dia', titulo: this.tituloGrafica('tendencia', 'Tendencia por Día'), imagen: capturaOCanvas('tendencia_dia', null) },
                { clave: 'uptime_vs_downtime_mes', titulo: this.tituloGrafica('tendencia', 'Tiempo disponible por Mes'), imagen: capturaOCanvas('uptime_vs_downtime_mes', this.charts.uptimeVsDowntime) },
                { clave: 'uptime_vs_downtime_semana', titulo: this.tituloGrafica('tendencia', 'Tiempo disponible por Semana'), imagen: capturaOCanvas('uptime_vs_downtime_semana', null) },
                { clave: 'uptime_vs_downtime_dia', titulo: this.tituloGrafica('tendencia', 'Tiempo disponible por Día'), imagen: capturaOCanvas('uptime_vs_downtime_dia', null) },
                { clave: 'estadisticas_downtime', titulo: this.tituloGrafica('estadisticas', 'Downtime'), imagen: capturaOCanvas('estadisticas_downtime', null) },
                { clave: 'estadisticas_uptime', titulo: this.tituloGrafica('estadisticas', 'Uptime'), imagen: capturaOCanvas('estadisticas_uptime', null) },
            ].map(item => ({ ...item, mimeImagen, incluida: Boolean(item.imagen) }));

            const tablaDowntime = this.construirFilasTablaEstadisticasPdf('downtime');
            const tablaUptime = this.construirFilasTablaEstadisticasPdf('uptime');
            const tablaIndiceRiesgo = this.construirFilasIndiceRiesgoPdf();
            const tablaTendencia = Array.isArray(this._filasTendenciaExportacion)
                ? this._filasTendenciaExportacion
                : [];

            return {
                graficas,
                // Bloques tabulares consumidos por el backend PDF.
                tablas: {
                    riesgo: {
                        indices: {
                            titulo: 'Riesgo - Índice de códigos TM',
                            filas: tablaIndiceRiesgo,
                        },
                    },
                    estadisticas: {
                        downtime: {
                            titulo: 'Tabla de intervalos (Downtime)',
                            filas: tablaDowntime,
                            totalFrecuencia: tablaDowntime.reduce((s, f) => s + Number(f.frecuencia || 0), 0),
                        },
                        uptime: {
                            titulo: 'Tabla de intervalos (Uptime)',
                            filas: tablaUptime,
                            totalFrecuencia: tablaUptime.reduce((s, f) => s + Number(f.frecuencia || 0), 0),
                        },
                    },
                    tendencia: {
                        detalle: {
                            titulo: 'Tabla de tendencia (detalle por formato)',
                            filas: tablaTendencia,
                        },
                    },
                },
            };
        },

        crearCanvasOffscreen(ancho = 900, alto = 450) {
            const canvas = document.createElement('canvas');
            canvas.width = ancho;
            canvas.height = alto;
            return canvas;
        },

        obtenerEscalaGraficasReporte() {
            return 1.2;
        },

        obtenerEscalaDatosReporte() {
            return 1.25;
        },

        escalarTamanoDatoReporte(valorBase) {
            const base = Number(valorBase || 0);
            const escala = Number(this.obtenerEscalaDatosReporte() || 1);
            return Math.max(1, Math.round(base * escala));
        },

        obtenerFactorTituloEjePdf() {
            return 1.265;
        },

        escalarTituloEjeReporte(valorBase = 12) {
            const tamanoBase = this.escalarTamanoDatoReporte(valorBase);
            const factor = Number(this.obtenerFactorTituloEjePdf() || 1);
            return Math.max(1, Math.round(tamanoBase * factor));
        },

        configurarEtiquetasEjeXReporte(axis, rotacion = -55) {
            const renderer = typeof axis?.get === 'function' ? axis.get('renderer') : null;
            const labels = renderer?.labels?.template;
            if (!labels?.setAll) return;

            labels.setAll({
                rotation: Number(rotacion),
                centerY: am5.p50,
                centerX: am5.p100,
                oversizedBehavior: 'truncate',
                maxWidth: 110,
            });
        },

        async renderizarPonderacionOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const data = [...datos]
                .sort((a, b) => Number(b?.Ponderacion || 0) - Number(a?.Ponderacion || 0))
                .slice(0, 20)
                .map((d) => ({
                    equipoEtiqueta: `${d.Planta} - ${d.Equipo}`,
                    ponderacion: Number(d.Ponderacion || 0),
                }));

            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const tamanoEtiquetaPonderacion = this.escalarTamanoDatoReporte(9);
            const alturaGrafica = Math.round(Math.max(520, (data.length * 22) + 140) * escala);
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1200 * escala)}px`;
            host.style.height = `${alturaGrafica}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;
            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: false,
                    panY: true,
                    wheelX: 'none',
                    wheelY: 'none',
                }));

                const yRenderer = am5xy.AxisRendererY.new(root, {
                    minGridDistance: 10,
                });
                const yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
                    categoryField: 'equipoEtiqueta',
                    renderer: yRenderer,
                }));
                yAxis.get('renderer').set('inversed', true);
                yRenderer.labels.template.setAll({
                    fontSize: tamanoEtiquetaPonderacion,
                    oversizedBehavior: 'truncate',
                    maxWidth: 380,
                });
                const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
                    min: 0,
                    renderer: am5xy.AxisRendererX.new(root, {}),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -50);
                this.agregarTituloEje(xAxis, root, 'Ponderacion', 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Equipo', 'y', tamanoEjeReporte);

                const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name: 'Ponderación',
                    xAxis,
                    yAxis,
                    valueXField: 'ponderacion',
                    categoryYField: 'equipoEtiqueta',
                }));
                const color = am5.color(0xf08080);
                series.columns.template.setAll({ fill: color, stroke: color, height: am5.percent(68) });

                yAxis.data.setAll(data);
                series.data.setAll(data);

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: 'grafico_ponderacion_pdf',
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        agregarFondoCriticidadRiesgo(root, chart, divisiones = 6) {
            if (!root || !chart) return;

            const overlay = am5.Container.new(root, {
                width: am5.percent(100),
                height: am5.percent(100),
                isMeasured: false,
                interactive: false,
            });

            chart.plotContainer.children.unshift(overlay);

            const total = Math.max(2, Number(divisiones || 5));
            const paso = 100 / total;

            const colorCelda = (fila, columna) => {
                const intensidad = ((columna / (total - 1)) + ((total - 1 - fila) / (total - 1))) / 2;

                if (intensidad >= 0.68) {
                    return am5.color(0xdc2626);
                }
                if (intensidad >= 0.48) {
                    return am5.color(0xfacc15);
                }
                return am5.color(0xffffff);
            };

            const opacidadCelda = (fila, columna) => {
                const intensidad = ((columna / (total - 1)) + ((total - 1 - fila) / (total - 1))) / 2;
                if (intensidad >= 0.68) return 0.30;
                if (intensidad >= 0.48) return 0.22;
                return 0.14;
            };

            for (let fila = 0; fila < total; fila++) {
                for (let columna = 0; columna < total; columna++) {
                    overlay.children.push(am5.Rectangle.new(root, {
                        x: am5.percent(columna * paso),
                        y: am5.percent(fila * paso),
                        width: am5.percent(paso),
                        height: am5.percent(paso),
                        fill: colorCelda(fila, columna),
                        fillOpacity: opacidadCelda(fila, columna),
                        stroke: am5.color(0xffffff),
                        strokeOpacity: 0.45,
                        strokeWidth: 1,
                    }));
                }
            }
        },

        async renderizarRiesgoOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const dimensionMarcador = this.escalarTamanoDatoReporte(30);
            const radioMarcador = this.escalarTamanoDatoReporte(12);
            const tamanoIndiceMarcador = this.escalarTamanoDatoReporte(14);
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1200 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;
            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: false,
                    panY: false,
                    wheelX: 'none',
                    wheelY: 'none',
                    layout: root.verticalLayout,
                }));

                const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
                    min: 0,
                    renderer: am5xy.AxisRendererX.new(root, {}),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -50);
                const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                    min: 0,
                    renderer: am5xy.AxisRendererY.new(root, {}),
                }));
                this.agregarTituloEje(xAxis, root, 'Horas acumuladas', 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Eventos', 'y', tamanoEjeReporte);

                this.agregarFondoCriticidadRiesgo(root, chart, 6);

                const series = chart.series.push(am5xy.LineSeries.new(root, {
                    name: 'TM',
                    xAxis,
                    yAxis,
                    valueXField: 'x',
                    valueYField: 'y',
                }));
                series.strokes.template.setAll({ visible: false, strokeOpacity: 0 });
                series.fills.template.setAll({ visible: false, fillOpacity: 0 });
                series.bullets.push((_root, _series, dataItem) => {
                    const marker = this.crearMarcadorRiesgo(root, dataItem?.dataContext || {}, {
                        dimension: dimensionMarcador,
                        radio: radioMarcador,
                        fontSize: tamanoIndiceMarcador,
                        interactivo: false,
                    });
                    return am5.Bullet.new(root, { sprite: marker });
                });

                const data = datos.map((d, indice) => ({
                    x: Number(parseFloat(d.TotalHoras) || 0),
                    y: Number(parseInt(d.TotalEventos, 10) || 0),
                    indice: indice + 1,
                }));
                series.data.setAll(data);

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: 'grafico_riesgo_pdf',
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async renderizarTendenciaOffscreen(datos, mime, calidad) {
            return await this.renderizarTendenciaFormatoAmchartsOffscreen(datos, mime, calidad);
        },

        obtenerClavePeriodoTendencia(fechaTs, periodo) {
            const fecha = new Date(fechaTs);
            if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) {
                return null;
            }

            const anio = fecha.getUTCFullYear();
            const mes = String(fecha.getUTCMonth() + 1).padStart(2, '0');
            const dia = String(fecha.getUTCDate()).padStart(2, '0');

            if (periodo === 'dia') {
                return {
                    clave: `${anio}-${mes}-${dia}`,
                    etiqueta: `${dia}/${mes}/${anio}`,
                };
            }

            if (periodo === 'semana') {
                const fechaIso = new Date(fechaTs);
                fechaIso.setUTCHours(0, 0, 0, 0);
                const diaSemana = fechaIso.getUTCDay() || 7;
                fechaIso.setUTCDate(fechaIso.getUTCDate() + 4 - diaSemana);
                const anioSemana = fechaIso.getUTCFullYear();
                const inicioAnio = new Date(Date.UTC(anioSemana, 0, 1));
                const semana = Math.ceil((((fechaIso - inicioAnio) / 86400000) + 1) / 7);
                const semanaClave = String(semana).padStart(2, '0');
                return {
                    clave: `${anioSemana}-W${semanaClave}`,
                    etiqueta: `${anioSemana}-W${semanaClave}`,
                };
            }

            return {
                clave: `${anio}-${mes}`,
                etiqueta: `${anio}-${mes}`,
            };
        },

        agruparTendenciaTotalPorPeriodo(datos, periodo) {
            const filas = Array.isArray(datos) ? datos : [];
            const periodosMap = new Map();

            for (const fila of filas) {
                const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                if (!fechaTexto) continue;

                const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                if (!Number.isFinite(fechaTs)) continue;

                const clavePeriodo = this.obtenerClavePeriodoTendencia(fechaTs, periodo);
                if (!clavePeriodo) continue;

                const totalHoras = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(totalHoras) ? totalHoras : 0;

                if (!periodosMap.has(clavePeriodo.clave)) {
                    periodosMap.set(clavePeriodo.clave, {
                        periodo: clavePeriodo.etiqueta,
                        totalHoras: 0,
                        _sortKey: clavePeriodo.clave,
                    });
                }

                const item = periodosMap.get(clavePeriodo.clave);
                item.totalHoras += horas;
            }

            return Array.from(periodosMap.values())
                .sort((a, b) => String(a._sortKey).localeCompare(String(b._sortKey)))
                .map((item) => {
                    const limpio = { ...item };
                    delete limpio._sortKey;
                    return limpio;
                });
        },

        agruparTendenciaPorPeriodoYFormato(datos, periodo) {
            const filas = Array.isArray(datos) ? datos : [];
            const formatosSet = new Set();
            const periodosMap = new Map();

            for (const fila of filas) {
                const formatoBruto = String(fila?.Formato ?? '').trim();
                const formato = formatoBruto || 'SIN_FORMATO';
                const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                if (!fechaTexto) continue;

                const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                if (!Number.isFinite(fechaTs)) continue;

                const clavePeriodo = this.obtenerClavePeriodoTendencia(fechaTs, periodo);
                if (!clavePeriodo) continue;

                const totalHoras = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(totalHoras) ? totalHoras : 0;

                formatosSet.add(formato);

                if (!periodosMap.has(clavePeriodo.clave)) {
                    periodosMap.set(clavePeriodo.clave, {
                        periodo: clavePeriodo.etiqueta,
                        fechaTs,
                        totalHorasPeriodo: 0,
                        _sortKey: clavePeriodo.clave,
                    });
                }

                const item = periodosMap.get(clavePeriodo.clave);
                if (!Number.isFinite(item.fechaTs) || fechaTs < item.fechaTs) {
                    item.fechaTs = fechaTs;
                }
                item[formato] = Number(item[formato] || 0) + horas;
                item.totalHorasPeriodo += horas;
            }

            const formatos = Array.from(formatosSet).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
            const series = Array.from(periodosMap.values())
                .sort((a, b) => String(a._sortKey).localeCompare(String(b._sortKey)))
                .map((item) => {
                    const limpio = { ...item };
                    delete limpio._sortKey;
                    for (const formato of formatos) {
                        limpio[formato] = Number(limpio[formato] || 0);
                    }
                    return limpio;
                });

            return { series, formatos };
        },

        construirDatosTendenciaDonut(datos) {
            const filas = Array.isArray(datos) ? datos : [];
            const acumuladoFormato = new Map();
            let totalTm = 0;

            for (const fila of filas) {
                const formatoBruto = String(fila?.Formato ?? '').trim();
                const formato = formatoBruto || 'SIN_FORMATO';
                const totalHoras = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(totalHoras) ? totalHoras : 0;

                totalTm += horas;
                acumuladoFormato.set(formato, Number(acumuladoFormato.get(formato) || 0) + horas);
            }

            const formatos = Array.from(acumuladoFormato.entries())
                .map(([formato, horas]) => ({ formato, horas: Number(horas || 0) }))
                .filter((item) => item.horas > 0)
                .sort((a, b) => b.horas - a.horas);

            return {
                totalTm: Number(totalTm || 0),
                formatos,
            };
        },

        construirMapaColoresFormatosTendencia(datos) {
            const filas = Array.isArray(datos) ? datos : [];
            const formatos = [...new Set(filas.map((fila) => {
                const formatoBruto = String(fila?.Formato ?? '').trim();
                return formatoBruto || 'SIN_FORMATO';
            }))].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

            const mapa = new Map();
            formatos.forEach((formato, indice) => {
                mapa.set(formato, this.getColorFormatoPorIndice(indice));
            });

            return mapa;
        },

        async dibujarTendenciaNestedDonut(datos, token = this.tendenciaRenderToken) {
            if (token !== this.tendenciaRenderToken) return;
            await this.esperarRender();
            if (token !== this.tendenciaRenderToken) return;

            const contenedor = document.getElementById('chart-tendencia-donut');
            if (!contenedor) return;

            this.disposeTendenciaPeriodo('donut');

            const host = this.obtenerHostTendenciaPeriodo(contenedor, 'donut');
            if (!(host instanceof Element)) return;

            const datosDonut = this.construirDatosTendenciaDonut(datos);
            if (!datosDonut.totalTm || !Array.isArray(datosDonut.formatos) || datosDonut.formatos.length === 0) {
                return;
            }

            const coloresFormato = this.construirMapaColoresFormatosTendencia(datos);

            const root = am5.Root.new(host);
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5percent.PieChart.new(root, {
                layout: root.verticalLayout,
                innerRadius: am5.percent(32),
            }));

            const innerData = datosDonut.formatos.map((item, indice) => {
                const colorHex = coloresFormato.get(item.formato) || this.getColorFormatoPorIndice(indice);
                return {
                    category: `Formato ${item.formato}`,
                    value: Number(item.horas || 0),
                    fill: typeof colorHex === 'string' && colorHex.startsWith('#') ? am5.color(colorHex) : am5.color(0x2563eb),
                };
            });

            const innerSeries = chart.series.push(am5percent.PieSeries.new(root, {
                name: 'Formatos',
                valueField: 'value',
                categoryField: 'category',
                radius: am5.percent(64),
                innerRadius: am5.percent(36),
                legendLabelText: '{category}',
                legendValueText: '{valuePercentTotal.formatNumber("#,##0.0")}%',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{category}[/]\nHoras: {value.formatNumber("#,##0.00")} h\nParticipacion: {valuePercentTotal.formatNumber("#,##0.0")}% ',
                }),
            }));
            innerSeries.data.setAll(innerData);
            innerSeries.slices.template.adapters.add('fill', (_fill, target) => target.dataItem?.dataContext?.fill || am5.color(0x2563eb));
            innerSeries.slices.template.adapters.add('stroke', (_stroke, target) => target.dataItem?.dataContext?.fill || am5.color(0x2563eb));
            innerSeries.labels.template.setAll({ fontSize: 11, oversizedBehavior: 'wrap' });

            const outerSeries = chart.series.push(am5percent.PieSeries.new(root, {
                name: 'Total TM',
                valueField: 'value',
                categoryField: 'category',
                radius: am5.percent(92),
                innerRadius: am5.percent(68),
                legendLabelText: '{category}',
                legendValueText: '{value.formatNumber("#,##0.00")} h',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{category}[/]\nHoras: {value.formatNumber("#,##0.00")} h',
                }),
            }));
            outerSeries.data.setAll([
                {
                    category: 'Total TM',
                    value: Number(datosDonut.totalTm || 0),
                    fill: am5.color(0x4b5563),
                },
            ]);
            outerSeries.slices.template.adapters.add('fill', (_fill, target) => target.dataItem?.dataContext?.fill || am5.color(0x4b5563));
            outerSeries.slices.template.adapters.add('stroke', (_stroke, target) => target.dataItem?.dataContext?.fill || am5.color(0x4b5563));
            outerSeries.labels.template.set('forceHidden', true);
            outerSeries.ticks.template.set('forceHidden', true);

            const legend = chart.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
                layout: am5.GridLayout.new(root, {
                    maxColumns: 3,
                    fixedWidthGrid: true,
                }),
            }));
            legend.labels.template.setAll({ fontSize: 11, fontWeight: '500' });
            legend.data.setAll(innerSeries.dataItems);

            const etiquetaCentro = chart.seriesContainer.children.push(am5.Label.new(root, {
                text: `Total TM\n${Number(datosDonut.totalTm || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} h`,
                centerX: am5.percent(50),
                centerY: am5.percent(50),
                textAlign: 'center',
                fontSize: 13,
                fontWeight: '600',
                fill: am5.color(0x1f2937),
            }));
            etiquetaCentro.setAll({ x: am5.percent(50), y: am5.percent(50) });

            this.tendenciaPeriodoAmcharts.donut = {
                root,
                chart,
                legend,
                hostEl: host,
                exporting: null,
            };
        },

        construirDatosTendenciaMesZoom(datos) {
            const filas = Array.isArray(datos) ? datos : [];
            const formatosSet = new Set();
            const porFecha = new Map();

            for (const fila of filas) {
                const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                if (!fechaTexto) continue;

                const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                if (!Number.isFinite(fechaTs)) continue;

                const formatoBruto = String(fila?.Formato ?? '').trim();
                const formato = formatoBruto || 'SIN_FORMATO';
                const totalHoras = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(totalHoras) ? totalHoras : 0;

                if (!porFecha.has(fechaTs)) {
                    porFecha.set(fechaTs, {
                        fechaTs,
                        totalCodigo: 0,
                    });
                }

                const item = porFecha.get(fechaTs);
                item.totalCodigo += horas;
                item[formato] = Number(item[formato] || 0) + horas;
                formatosSet.add(formato);
            }

            const formatos = Array.from(formatosSet).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
            const series = Array.from(porFecha.values())
                .sort((a, b) => Number(a.fechaTs) - Number(b.fechaTs))
                .map((item) => {
                    const limpio = {
                        fechaTs: Number(item.fechaTs),
                        totalCodigo: Number(item.totalCodigo || 0),
                    };
                    for (const formato of formatos) {
                        limpio[formato] = Number(item[formato] || 0);
                    }
                    return limpio;
                });

            return { series, formatos };
        },

        construirMarcadoresFormatoTendencia(datos, coloresFormato) {
            const filas = Array.isArray(datos) ? datos : [];
            const porFecha = new Map();

            for (const fila of filas) {
                const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                if (!fechaTexto) continue;

                const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                if (!Number.isFinite(fechaTs)) continue;

                const formatoBruto = String(fila?.Formato ?? '').trim();
                const formato = formatoBruto || 'SIN_FORMATO';
                const horasValor = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(horasValor) ? horasValor : 0;

                const actual = porFecha.get(fechaTs);
                if (!actual || horas > Number(actual.horas || 0)) {
                    porFecha.set(fechaTs, { fechaTs, formato, horas });
                }
            }

            return Array.from(porFecha.values())
                .sort((a, b) => Number(a.fechaTs) - Number(b.fechaTs))
                .map((item) => {
                    const colorHex = coloresFormato.get(item.formato) || '#60a5fa';
                    return {
                        fechaTs: Number(item.fechaTs),
                        formato: item.formato,
                        colorHex,
                    };
                });
        },

        construirBloquesMarcadoresFormatoTendencia(marcadores) {
            const lista = Array.isArray(marcadores)
                ? marcadores
                    .filter((item) => Number.isFinite(Number(item?.fechaTs)) && String(item?.formato || '').trim())
                    .sort((a, b) => Number(a.fechaTs) - Number(b.fechaTs))
                : [];

            if (lista.length === 0) return [];

            const unDiaMs = 1000 * 60 * 60 * 24;
            const bloques = [];
            let bloqueActual = {
                inicioTs: Number(lista[0].fechaTs),
                finTs: Number(lista[0].fechaTs),
                formato: lista[0].formato,
                colorHex: lista[0].colorHex,
            };

            for (let i = 1; i < lista.length; i++) {
                const item = lista[i];
                const fechaTs = Number(item.fechaTs);
                const continua = fechaTs === (Number(bloqueActual.finTs) + unDiaMs);
                const mismoFormato = String(item.formato) === String(bloqueActual.formato);

                if (continua && mismoFormato) {
                    bloqueActual.finTs = fechaTs;
                    continue;
                }

                bloques.push(bloqueActual);
                bloqueActual = {
                    inicioTs: fechaTs,
                    finTs: fechaTs,
                    formato: item.formato,
                    colorHex: item.colorHex,
                };
            }

            bloques.push(bloqueActual);
            return bloques;
        },

        construirMapaColoresMarcadoresTendencia(formatos = []) {
            const paleta = ['#facc15', '#ef4444', '#22c55e', '#0ea5e9', '#f97316', '#a855f7'];
            const mapa = new Map();
            const lista = Array.isArray(formatos) ? formatos : [];
            lista.forEach((formato, indice) => {
                mapa.set(formato, paleta[indice % paleta.length]);
            });
            return mapa;
        },

        construirGraficaTendenciaModalStackedAreaAmcharts(root, host, datos, opciones = {}) {
            const tendencia = this.construirDatosTendenciaMesZoom(datos);
            if (!Array.isArray(tendencia.series) || tendencia.series.length === 0 || !Array.isArray(tendencia.formatos) || tendencia.formatos.length === 0) {
                return null;
            }

            const intervaloForzado = String(opciones?.intervaloForzado || '').trim().toLowerCase();
            const modoEstatico = opciones?.modoEstatico === true;
            const escalaTexto = Number(opciones?.escalaTexto || 1);
            const escalaLeyendaInteractiva = Number(opciones?.escalaLeyendaInteractiva || 1);
            const tamanoEje = Number(opciones?.tamanoEje) > 0
                ? Number(opciones.tamanoEje)
                : Math.max(1, Math.round(12 * escalaTexto));
            const tamanoLeyenda = Math.max(1, Math.round(11 * escalaTexto * escalaLeyendaInteractiva));
            const tamanoEtiquetaFormato = Math.max(1, Math.round(10 * escalaTexto));
            const tamanoMarcadorLeyenda = Math.max(1, Math.round(11 * escalaLeyendaInteractiva));

            const alturaEtiquetaFormato = 3.0;

            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: !modoEstatico,
                panY: false,
                wheelX: modoEstatico ? 'none' : 'panX',
                wheelY: modoEstatico ? 'none' : 'zoomX',
                pinchZoomX: !modoEstatico,
                wheelZoomPositionX: 0.5,
            }));

            const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                baseInterval: { timeUnit: 'day', count: 1 },
                groupData: true,
                groupCount: 80,
                groupIntervals: [
                    { timeUnit: 'day', count: 1 },
                    { timeUnit: 'week', count: 1 },
                    { timeUnit: 'month', count: 1 },
                ],
                renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 70 }),
                tooltip: am5.Tooltip.new(root, {}),
            }));
            if (modoEstatico) {
                this.configurarEtiquetasEjeXReporte(xAxis, -55);
            }
            xAxis.get('dateFormats')['day'] = 'dd/MM';
            xAxis.get('dateFormats')['week'] = "'Sem' ww";
            xAxis.get('dateFormats')['month'] = 'MMM yyyy';

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                strictMinMax: true,
                extraMin: 0.03,
                extraMax: 0.16,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Fecha', 'x', tamanoEje);
            this.agregarTituloEje(yAxis, root, 'Horas', 'y', tamanoEje);

            const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                width: am5.percent(100),
                layout: root.verticalLayout,
                paddingBottom: 2,
            }));

            const legendGridLayout = am5.GridLayout.new(root, {
                maxColumns: 4,
                fixedWidthGrid: true,
            });

            const legend = legendHost.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
                height: 44,
                layout: legendGridLayout,
                verticalScrollbar: am5.Scrollbar.new(root, { orientation: 'vertical' }),
            }));
            legend.valueLabels.template.set('forceHidden', true);
            legend.markers.template.setAll({ width: tamanoMarcadorLeyenda, height: tamanoMarcadorLeyenda, centerY: am5.p50 });
            legend.markerRectangles.template.setAll({
                width: tamanoMarcadorLeyenda,
                height: tamanoMarcadorLeyenda,
                cornerRadiusTL: 1,
                cornerRadiusTR: 1,
                cornerRadiusBL: 1,
                cornerRadiusBR: 1,
                strokeOpacity: 1,
            });
            legend.markerRectangles.template.adapters.add('fill', (fill, target) => {
                const serie = target?.dataItem?.dataContext;
                if (serie && typeof serie.get === 'function') {
                    return serie.get('fill') || serie.get('stroke') || fill;
                }
                return fill;
            });
            legend.markerRectangles.template.adapters.add('stroke', (stroke, target) => {
                const serie = target?.dataItem?.dataContext;
                if (serie && typeof serie.get === 'function') {
                    return serie.get('stroke') || serie.get('fill') || stroke;
                }
                return stroke;
            });
            legend.labels.template.setAll({ fontSize: tamanoLeyenda, fontWeight: '500' });

            const coloresFormato = this.construirMapaColoresMarcadoresTendencia(tendencia.formatos);

            const serieTotal = chart.series.push(am5xy.LineSeries.new(root, {
                name: 'Tendencia general TM',
                xAxis,
                yAxis,
                valueYField: 'totalCodigo',
                valueXField: 'fechaTs',
                valueYGrouped: 'sum',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h',
                }),
            }));
            serieTotal.strokes.template.setAll({
                strokeWidth: 4,
                stroke: am5.color(0xffd60a),
                strokeOpacity: 1,
            });
            serieTotal.fills.template.setAll({
                visible: true,
                fillOpacity: 0.42,
                fill: am5.color(0xffd60a),
            });
            this.agregarMarcadoresLineaSerie(root, serieTotal, {
                radio: Math.max(3, Math.round(4 * escalaTexto)),
                colorFallback: am5.color(0xffd60a),
            });
            serieTotal.data.setAll(tendencia.series);
            const maxSerieTotal = tendencia.series.reduce(
                (maximo, fila) => Math.max(maximo, Number(fila?.totalCodigo || 0)),
                0
            );
            const acumuladoPorMes = new Map();
            for (const fila of (Array.isArray(datos) ? datos : [])) {
                const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                if (!fechaTexto) continue;

                const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                if (!Number.isFinite(fechaTs)) continue;

                const fecha = new Date(fechaTs);
                const claveMes = `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}`;
                const horasValor = Number(fila?.TotalHoras ?? 0);
                const horas = Number.isFinite(horasValor) ? horasValor : 0;
                acumuladoPorMes.set(claveMes, Number(acumuladoPorMes.get(claveMes) || 0) + horas);
            }
            const maxAgrupadoMes = Array.from(acumuladoPorMes.values()).reduce(
                (maximo, valor) => Math.max(maximo, Number(valor || 0)),
                0
            );
            const maximoReferencia = Math.max(maxSerieTotal, maxAgrupadoMes);
            const maximoEjeY = Math.max(alturaEtiquetaFormato + 0.6, maximoReferencia * 1.12);
            yAxis.set('max', maximoEjeY);

            const calcularMaximoVisibleAgrupado = (timeUnit, minTs, maxTs) => {
                const filas = Array.isArray(datos) ? datos : [];
                const acumulado = new Map();

                const obtenerClaveSemanaIso = (fechaTs) => {
                    const fechaIso = new Date(fechaTs);
                    fechaIso.setUTCHours(0, 0, 0, 0);
                    const diaSemana = fechaIso.getUTCDay() || 7;
                    fechaIso.setUTCDate(fechaIso.getUTCDate() + 4 - diaSemana);
                    const anioSemana = fechaIso.getUTCFullYear();
                    const inicioAnio = new Date(Date.UTC(anioSemana, 0, 1));
                    const semana = Math.ceil((((fechaIso - inicioAnio) / 86400000) + 1) / 7);
                    return `${anioSemana}-W${String(semana).padStart(2, '0')}`;
                };

                for (const fila of filas) {
                    const fechaTexto = String(fila?.FechaInicio ?? fila?.FechaFin ?? '').trim();
                    if (!fechaTexto) continue;

                    const fechaTs = Date.parse(`${fechaTexto}T00:00:00Z`);
                    if (!Number.isFinite(fechaTs)) continue;
                    if (Number.isFinite(minTs) && fechaTs < minTs) continue;
                    if (Number.isFinite(maxTs) && fechaTs > maxTs) continue;

                    const fecha = new Date(fechaTs);
                    let clavePeriodo = '';
                    if (timeUnit === 'day') {
                        clavePeriodo = `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}-${String(fecha.getUTCDate()).padStart(2, '0')}`;
                    } else if (timeUnit === 'week') {
                        clavePeriodo = obtenerClaveSemanaIso(fechaTs);
                    } else {
                        clavePeriodo = `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}`;
                    }

                    const horasValor = Number(fila?.TotalHoras ?? 0);
                    const horas = Number.isFinite(horasValor) ? horasValor : 0;
                    acumulado.set(clavePeriodo, Number(acumulado.get(clavePeriodo) || 0) + horas);
                }

                return Array.from(acumulado.values()).reduce(
                    (maximo, valor) => Math.max(maximo, Number(valor || 0)),
                    0
                );
            };
            serieTotal.set('layer', -10);
            legend.data.unshift(serieTotal);

            const marcadores = this.construirMarcadoresFormatoTendencia(datos, coloresFormato);
            const bloquesMarcadores = this.construirBloquesMarcadoresFormatoTendencia(marcadores);
            const marcadoresRango = [];
            const unDiaMs = 1000 * 60 * 60 * 24;
            for (const bloque of bloquesMarcadores) {
                const colorColumna = (typeof bloque.colorHex === 'string' && bloque.colorHex.startsWith('#'))
                    ? am5.color(bloque.colorHex)
                    : am5.color(0xa16207);
                const dataItem = xAxis.makeDataItem({
                    value: Number(bloque.inicioTs),
                    endValue: Number(bloque.finTs) + unDiaMs,
                });
                xAxis.createAxisRange(dataItem);

                dataItem.get('grid').setAll({
                    stroke: am5.color(0x000000),
                    strokeOpacity: 1,
                    strokeWidth: 2,
                    visible: true,
                });
                dataItem.get('axisFill').setAll({
                    visible: true,
                    fill: colorColumna,
                    fillOpacity: 0.34,
                    stroke: am5.color(0x000000),
                    strokeOpacity: 1,
                    strokeWidth: 2,
                    interactive: true,
                    tooltipText: `Formato ${bloque.formato}`,
                    tooltip: am5.Tooltip.new(root, {
                        labelText: `Formato ${bloque.formato}`,
                    }),
                });
                dataItem.get('label').setAll({
                    forceHidden: true,
                });

                marcadoresRango.push({
                    dataItem,
                    formato: String(bloque.formato || ''),
                });
            }

            const visibilidadFormato = new Map(
                tendencia.formatos.map((formato) => [String(formato || ''), true])
            );

            const seriesFormatoControl = [];
            for (const formato of tendencia.formatos) {
                const formatoTexto = String(formato || '');
                const colorHex = coloresFormato.get(formatoTexto) || '#60a5fa';
                const color = (typeof colorHex === 'string' && colorHex.startsWith('#'))
                    ? am5.color(colorHex)
                    : am5.color(0x60a5fa);

                const serieControl = chart.series.push(am5xy.LineSeries.new(root, {
                    name: `Formato ${formatoTexto}`,
                    xAxis,
                    yAxis,
                    valueYField: 'totalCodigo',
                    valueXField: 'fechaTs',
                }));

                serieControl.strokes.template.setAll({
                    stroke: color,
                    strokeWidth: 3,
                    strokeOpacity: 1,
                });
                serieControl.setAll({
                    stroke: color,
                    fill: color,
                });
                serieControl.fills.template.setAll({
                    visible: false,
                    fillOpacity: 0,
                });

                seriesFormatoControl.push({ formato: formatoTexto, serie: serieControl });
                legend.data.push(serieControl);
            }

            const serieEtiquetasFormato = chart.series.push(am5xy.LineSeries.new(root, {
                xAxis,
                yAxis,
                valueYField: 'yEtiqueta',
                valueXField: 'fechaTs',
                calculateAggregates: false,
                groupDataDisabled: true,
            }));
            serieEtiquetasFormato.set('layer', 30);
            serieEtiquetasFormato.strokes.template.setAll({
                strokeOpacity: 0,
                visible: false,
            });
            serieEtiquetasFormato.fills.template.setAll({
                fillOpacity: 0,
                visible: false,
            });
            serieEtiquetasFormato.bullets.push((_root, _series, dataItem) => {
                const etiquetaTexto = String(dataItem?.dataContext?.textoEtiqueta || '');
                const etiqueta = am5.Label.new(root, {
                    text: etiquetaTexto,
                    fill: am5.color(0x111827),
                    fontSize: tamanoEtiquetaFormato,
                    fontWeight: '600',
                    rotation: 90,
                    centerX: am5.p50,
                    centerY: am5.p50,
                    oversizedBehavior: 'truncate',
                    maxWidth: 130,
                });
                return am5.Bullet.new(root, {
                    locationX: 0.5,
                    locationY: 0.5,
                    sprite: etiqueta,
                });
            });

            const datosEtiquetasMarcador = bloquesMarcadores.map((bloque) => ({
                fechaTs: Number(bloque.inicioTs) + ((Number(bloque.finTs) - Number(bloque.inicioTs) + unDiaMs) / 2),
                yEtiqueta: alturaEtiquetaFormato,
                textoEtiqueta: `Formato ${bloque.formato}`,
                formato: String(bloque.formato || ''),
            }));
            serieEtiquetasFormato.data.setAll(datosEtiquetasMarcador);

            const actualizarNivelZoom = () => {
                const minSel = Number(xAxis.getPrivate('selectionMin'));
                const maxSel = Number(xAxis.getPrivate('selectionMax'));
                const minBase = Number(xAxis.getPrivate('min'));
                const maxBase = Number(xAxis.getPrivate('max'));

                const rangoVisible = Number.isFinite(minSel) && Number.isFinite(maxSel)
                    ? Math.max(0, maxSel - minSel)
                    : (Number.isFinite(minBase) && Number.isFinite(maxBase)
                        ? Math.max(0, maxBase - minBase)
                        : Number.POSITIVE_INFINITY);

                const mesMs = 1000 * 60 * 60 * 24 * 120;
                const semanaMs = 1000 * 60 * 60 * 24 * 45;
                const rangoBase = Number.isFinite(minBase) && Number.isFinite(maxBase)
                    ? Math.max(0, maxBase - minBase)
                    : Number.NaN;
                const rangoSeleccion = Number.isFinite(minSel) && Number.isFinite(maxSel)
                    ? Math.max(0, maxSel - minSel)
                    : Number.NaN;
                const hayZoomManual = Number.isFinite(rangoBase)
                    && Number.isFinite(rangoSeleccion)
                    && rangoBase > 0
                    && rangoSeleccion < (rangoBase * 0.995);

                let intervaloActivo = { timeUnit: 'day', count: 1 };
                const debeForzarIntervalo = intervaloForzado === 'month' || intervaloForzado === 'week' || intervaloForzado === 'day';
                if (debeForzarIntervalo && (modoEstatico || !hayZoomManual)) {
                    xAxis.set('groupInterval', { timeUnit: intervaloForzado, count: 1 });
                    intervaloActivo = { timeUnit: intervaloForzado, count: 1 };
                } else if (rangoVisible > mesMs) {
                    xAxis.set('groupInterval', { timeUnit: 'month', count: 1 });
                    intervaloActivo = { timeUnit: 'month', count: 1 };
                } else if (rangoVisible > semanaMs) {
                    xAxis.set('groupInterval', { timeUnit: 'week', count: 1 });
                    intervaloActivo = { timeUnit: 'week', count: 1 };
                } else {
                    xAxis.set('groupInterval', { timeUnit: 'day', count: 1 });
                    intervaloActivo = { timeUnit: 'day', count: 1 };
                }

                const minVisible = Number.isFinite(minSel) ? minSel : minBase;
                const maxVisible = Number.isFinite(maxSel) ? maxSel : maxBase;
                const maxVisibleAgrupado = calcularMaximoVisibleAgrupado(
                    String(intervaloActivo.timeUnit || 'day'),
                    minVisible,
                    maxVisible
                );
                const maximoDinamico = Math.max(alturaEtiquetaFormato + 0.6, Number(maxVisibleAgrupado || 0) * 1.12);
                yAxis.set('max', maximoDinamico);

                const itemsEtiqueta = Array.isArray(serieEtiquetasFormato.dataItems)
                    ? [...serieEtiquetasFormato.dataItems]
                        .sort((a, b) => Number(a.get('valueX') || 0) - Number(b.get('valueX') || 0))
                    : [];

                for (const item of itemsEtiqueta) {
                    const valueX = Number(item.get('valueX'));
                    const formato = String(item?.dataContext?.formato || '');
                    const formatoVisible = visibilidadFormato.get(formato) !== false;
                    const bullet = Array.isArray(item.bullets)
                        ? item.bullets[0]
                        : (item.bullets && typeof item.bullets.getIndex === 'function'
                            ? item.bullets.getIndex(0)
                            : null);
                    const etiqueta = bullet?.get('sprite');
                    if (!etiqueta || !Number.isFinite(valueX)) continue;
                    etiqueta.set('forceHidden', !formatoVisible);
                }

                for (const marcador of marcadoresRango) {
                    const formatoVisible = visibilidadFormato.get(String(marcador.formato || '')) !== false;
                    marcador.dataItem.get('axisFill').set('visible', formatoVisible);
                    marcador.dataItem.get('grid').set('visible', formatoVisible);
                }
            };

            for (const item of seriesFormatoControl) {
                item.serie.on('visible', (visible) => {
                    visibilidadFormato.set(item.formato, visible !== false);
                    actualizarNivelZoom();
                });
            }

            xAxis.onPrivate('selectionMin', actualizarNivelZoom);
            xAxis.onPrivate('selectionMax', actualizarNivelZoom);
            xAxis.events.on('startendchanged', actualizarNivelZoom);
            actualizarNivelZoom();

            this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, tendencia.formatos.length + 1);
            if (!modoEstatico) {
                chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
                chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));
            }

            return { root, chart, xAxis, yAxis, legend, hostEl: host };
        },

        construirGraficaTendenciaMesZoomAmcharts(root, host, datos) {
            const tendenciaMes = this.construirDatosTendenciaMesZoom(datos);
            if (tendenciaMes.series.length === 0) return null;

            const codigo = this.obtenerCodigoSeleccionado().codigo || 'TM';

            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: true,
                panY: false,
                wheelX: 'panX',
                wheelY: 'zoomX',
                pinchZoomX: true,
                wheelZoomPositionX: 0.5,
            }));

            const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                baseInterval: { timeUnit: 'day', count: 1 },
                groupData: true,
                groupCount: 80,
                groupIntervals: [
                    { timeUnit: 'day', count: 1 },
                    { timeUnit: 'week', count: 1 },
                    { timeUnit: 'month', count: 1 },
                ],
                renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 70 }),
                tooltip: am5.Tooltip.new(root, {}),
            }));
            xAxis.get('dateFormats')['day'] = 'dd/MM';
            xAxis.get('dateFormats')['week'] = "'Sem' ww";
            xAxis.get('dateFormats')['month'] = 'MMM yyyy';

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                extraMin: 0.04,
                extraMax: 0.1,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Fecha', 'x');
            this.agregarTituloEje(yAxis, root, 'Horas', 'y');

            const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                width: am5.percent(100),
                layout: root.verticalLayout,
                paddingBottom: 2,
            }));

            const legendGridLayout = am5.GridLayout.new(root, {
                maxColumns: 4,
                fixedWidthGrid: true,
            });

            const legend = legendHost.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
                height: 44,
                layout: legendGridLayout,
                verticalScrollbar: am5.Scrollbar.new(root, { orientation: 'vertical' }),
            }));

            legend.valueLabels.template.set('forceHidden', true);
            legend.markers.template.setAll({ width: 6, height: 6, centerY: am5.p50 });
            legend.labels.template.setAll({ fontSize: 11, fontWeight: '500' });

            const totalSeries = chart.series.push(am5xy.ColumnSeries.new(root, {
                name: `Codigo TM ${codigo}`,
                xAxis,
                yAxis,
                valueYField: 'totalCodigo',
                valueXField: 'fechaTs',
                valueYGrouped: 'sum',
                clustered: true,
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h',
                }),
            }));
            totalSeries.columns.template.setAll({ width: am5.percent(72), strokeWidth: 1 });
            totalSeries.setAll({ stroke: am5.color(0x2563eb), fill: am5.color(0x2563eb) });
            totalSeries.data.setAll(tendenciaMes.series);

            const seriesFormato = [];
            for (const [indice, formato] of tendenciaMes.formatos.entries()) {
                const colorHex = this.getColorFormatoPorIndice(indice);
                const color = typeof colorHex === 'string' && colorHex.startsWith('#') ? am5.color(colorHex) : am5.color(0x16a34a);

                const serie = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name: `Formato ${formato}`,
                    xAxis,
                    yAxis,
                    valueYField: formato,
                    valueXField: 'fechaTs',
                    valueYGrouped: 'sum',
                    clustered: true,
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h',
                    }),
                }));

                serie.columns.template.setAll({ width: am5.percent(46), strokeWidth: 1 });
                serie.setAll({ stroke: color, fill: color, visible: false });
                serie.data.setAll(tendenciaMes.series);
                seriesFormato.push(serie);
                legend.data.push(serie);
            }

            legend.data.unshift(totalSeries);

            const umbralDetalleMs = 1000 * 60 * 60 * 24 * 30;
            const aplicarModoDetalle = () => {
                const minSel = Number(xAxis.getPrivate('selectionMin'));
                const maxSel = Number(xAxis.getPrivate('selectionMax'));
                const minBase = Number(xAxis.getPrivate('min'));
                const maxBase = Number(xAxis.getPrivate('max'));

                const rangoVisible = Number.isFinite(minSel) && Number.isFinite(maxSel)
                    ? Math.max(0, maxSel - minSel)
                    : (Number.isFinite(minBase) && Number.isFinite(maxBase) ? Math.max(0, maxBase - minBase) : Number.POSITIVE_INFINITY);

                const mostrarDetalle = Number.isFinite(rangoVisible) && rangoVisible <= umbralDetalleMs;

                for (const serie of seriesFormato) {
                    serie.set('visible', mostrarDetalle);
                }

                totalSeries.columns.template.setAll({
                    width: mostrarDetalle ? am5.percent(38) : am5.percent(72),
                    fillOpacity: mostrarDetalle ? 0.65 : 1,
                    strokeOpacity: 1,
                });
            };

            xAxis.onPrivate('selectionMin', aplicarModoDetalle);
            xAxis.onPrivate('selectionMax', aplicarModoDetalle);
            xAxis.events.on('startendchanged', aplicarModoDetalle);
            aplicarModoDetalle();

            this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, tendenciaMes.formatos.length + 1);
            chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
            chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

            return { root, chart, xAxis, yAxis, legend, hostEl: host };
        },

        construirGraficaTendenciaAgrupadaAmcharts(root, host, datos, periodo, opciones = {}) {
            if (periodo === 'mes') {
                return this.construirGraficaTendenciaMesZoomAmcharts(root, host, datos);
            }

            const tendenciaNormalizada = this.agruparTendenciaPorPeriodoYFormato(datos, periodo);
            if (tendenciaNormalizada.series.length === 0 || tendenciaNormalizada.formatos.length === 0) return null;

            const escalaTexto = Number(opciones?.escalaTexto || 1);
            const tamanoEje = Math.max(1, Math.round(12 * escalaTexto));
            const tamanoLeyenda = Math.max(1, Math.round(11 * escalaTexto));

            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: true,
                panY: false,
                wheelX: 'panX',
                wheelY: 'zoomX',
                pinchZoomX: true,
                wheelZoomPositionX: 0.5,
            }));

            const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                baseInterval: { timeUnit: 'day', count: 1 },
                groupData: false,
                renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 70 }),
                tooltip: am5.Tooltip.new(root, {}),
            }));
            xAxis.get('dateFormats')['day'] = 'dd/MM';
            xAxis.get('dateFormats')['week'] = "'Sem' ww";
            xAxis.get('dateFormats')['month'] = 'MMM yyyy';

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                extraMin: 0.04,
                extraMax: 0.1,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Fecha', 'x', tamanoEje);
            this.agregarTituloEje(yAxis, root, 'Horas', 'y', tamanoEje);

            const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                width: am5.percent(100),
                layout: root.verticalLayout,
                paddingBottom: 2,
            }));

            const legendGridLayout = am5.GridLayout.new(root, {
                maxColumns: 4,
                fixedWidthGrid: true,
            });

            const legend = legendHost.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
                height: 44,
                layout: legendGridLayout,
                verticalScrollbar: am5.Scrollbar.new(root, { orientation: 'vertical' }),
            }));

            legend.valueLabels.template.set('forceHidden', true);
            legend.markers.template.setAll({ width: 6, height: 6, centerY: am5.p50 });
            legend.labels.template.setAll({ fontSize: tamanoLeyenda, fontWeight: '500' });

            for (const [indice, formato] of tendenciaNormalizada.formatos.entries()) {
                const colorHex = this.getColorFormatoPorIndice(indice);
                const color = typeof colorHex === 'string' && colorHex.startsWith('#') ? am5.color(colorHex) : am5.color(0x2563eb);

                const dataFormato = tendenciaNormalizada.series.map((fila) => ({
                    fechaTs: Number(fila.fechaTs),
                    valor: Number(fila[formato] || 0),
                    totalPeriodo: Number(fila.totalHorasPeriodo || 0),
                    participacion: Number(fila.totalHorasPeriodo || 0) > 0
                        ? (Number(fila[formato] || 0) / Number(fila.totalHorasPeriodo || 0)) * 100
                        : 0,
                })).filter((fila) => Number.isFinite(fila.fechaTs) && fila.fechaTs > 0);

                const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name: `Formato ${formato}`,
                    xAxis,
                    yAxis,
                    valueYField: 'valor',
                    valueXField: 'fechaTs',
                    valueYGrouped: 'sum',
                    stacked: true,
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h\nParticipacion: {participacion.formatNumber("#,##0.0")}%\nTotal periodo: {totalPeriodo.formatNumber("#,##0.00")} h',
                    }),
                }));

                series.columns.template.setAll({ width: am5.percent(92), strokeWidth: 1 });
                series.setAll({ stroke: color, fill: color });
                series.data.setAll(dataFormato);
                legend.data.push(series);
            }

            this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, tendenciaNormalizada.formatos.length);
            chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
            chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

            return { root, chart, xAxis, yAxis, legend, hostEl: host };
        },

        async renderizarTendenciaAgrupadaOffscreen(datos, periodo, mime, calidad) {
            const escala = this.obtenerEscalaGraficasReporte();
            const escalaDatos = this.obtenerEscalaDatosReporte();
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1400 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;

            try {
                root = am5.Root.new(host);
                const intervaloForzado = periodo === 'mes'
                    ? 'month'
                    : (periodo === 'semana' ? 'week' : 'day');
                const refs = this.construirGraficaTendenciaModalStackedAreaAmcharts(root, host, datos, {
                    intervaloForzado,
                    modoEstatico: true,
                    escalaTexto: escalaDatos,
                    escalaLeyendaInteractiva: 1.25,
                    tamanoEje: this.escalarTituloEjeReporte(12),
                });
                if (!refs) return '';

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: `grafico_tendencia_${periodo}_pdf`,
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async renderizarTendenciaTotalAmchartsOffscreen(datos, _mime, _calidad) {
            const tendenciaTotal = this.normalizarDatosTendenciaTotal(datos);
            if (!Array.isArray(tendenciaTotal.series) || tendenciaTotal.series.length === 0) return '';

            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1400 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;

            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: true,
                    panY: false,
                    wheelX: 'panX',
                    wheelY: 'zoomX',
                    pinchZoomX: true,
                    wheelZoomPositionX: 0.5,
                }));

                const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                    baseInterval: { timeUnit: 'day', count: 1 },
                    groupData: true,
                    groupCount: 80,
                    groupIntervals: [
                        { timeUnit: 'day', count: 1 },
                        { timeUnit: 'week', count: 1 },
                        { timeUnit: 'month', count: 1 },
                    ],
                    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 70 }),
                    tooltip: am5.Tooltip.new(root, {}),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -55);
                xAxis.get('dateFormats')['day'] = 'dd/MM';
                xAxis.get('dateFormats')['week'] = "'Sem' ww";
                xAxis.get('dateFormats')['month'] = 'MMM yyyy';

                const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                    extraMin: 0.04,
                    extraMax: 0.1,
                    renderer: am5xy.AxisRendererY.new(root, {}),
                }));
                this.agregarTituloEje(xAxis, root, 'Fecha', 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Horas', 'y', tamanoEjeReporte);

                const serieTotal = chart.series.push(am5xy.LineSeries.new(root, {
                    name: 'total TM',
                    xAxis,
                    yAxis,
                    valueYField: 'totalHoras',
                    valueXField: 'fechaTs',
                    valueYGrouped: 'sum',
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]Total TM[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h',
                    }),
                }));

                serieTotal.strokes.template.setAll({
                    strokeWidth: 3,
                    strokeOpacity: 1,
                });
                serieTotal.fills.template.setAll({
                    visible: false,
                    fillOpacity: 0,
                });
                serieTotal.setAll({
                    stroke: am5.color(0x0f766e),
                    fill: am5.color(0x0f766e),
                });
                this.agregarMarcadoresLineaSerie(root, serieTotal, {
                    radio: 4,
                    colorFallback: am5.color(0x0f766e),
                });

                serieTotal.data.setAll(tendenciaTotal.series);
                chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
                chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: 'grafico_tendencia_total_pdf',
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async renderizarTendenciaFormatoAmchartsOffscreen(datos, _mime, _calidad) {
            const tendenciaNormalizada = this.normalizarDatosTendenciaPorFormato(datos);
            if (tendenciaNormalizada.series.length === 0 || tendenciaNormalizada.formatos.length === 0) return '';

            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const tamanoLeyenda = this.escalarTamanoDatoReporte(11);
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1400 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;

            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: true,
                    panY: false,
                    wheelX: 'panX',
                    wheelY: 'zoomX',
                    pinchZoomX: true,
                    wheelZoomPositionX: 0.5,
                }));

                const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                    baseInterval: { timeUnit: 'day', count: 1 },
                    groupData: true,
                    groupCount: 80,
                    groupIntervals: [
                        { timeUnit: 'day', count: 1 },
                        { timeUnit: 'week', count: 1 },
                        { timeUnit: 'month', count: 1 },
                    ],
                    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 70 }),
                    tooltip: am5.Tooltip.new(root, {}),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -55);
                xAxis.get('dateFormats')['day'] = 'dd/MM';
                xAxis.get('dateFormats')['week'] = "'Sem' ww";
                xAxis.get('dateFormats')['month'] = 'MMM yyyy';

                const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                    extraMin: 0.04,
                    extraMax: 0.1,
                    renderer: am5xy.AxisRendererY.new(root, {}),
                }));
                this.agregarTituloEje(xAxis, root, 'Fecha', 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Horas', 'y', tamanoEjeReporte);

                const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                    width: am5.percent(100),
                    layout: root.verticalLayout,
                    paddingBottom: 2,
                }));

                const legendGridLayout = am5.GridLayout.new(root, {
                    maxColumns: 4,
                    fixedWidthGrid: true,
                });

                const legend = legendHost.children.push(am5.Legend.new(root, {
                    centerX: am5.p50,
                    x: am5.p50,
                    width: am5.percent(100),
                    height: 44,
                    layout: legendGridLayout,
                    verticalScrollbar: am5.Scrollbar.new(root, {
                        orientation: 'vertical',
                    }),
                }));

                legend.valueLabels.template.set('forceHidden', true);
                legend.markers.template.setAll({ width: 6, height: 6, centerY: am5.p50 });
                legend.labels.template.setAll({ fontSize: tamanoLeyenda, fontWeight: '500' });

                for (const [indice, formato] of tendenciaNormalizada.formatos.entries()) {
                    const colorHex = this.getColorFormatoPorIndice(indice);

                    const dataFormato = tendenciaNormalizada.series.map((fila) => ({
                        fechaTs: Number(fila.fechaTs),
                        valor: Number(fila[formato] || 0),
                        totalPeriodo: Number(fila.totalHorasPeriodo || 0),
                        participacion: Number(fila.totalHorasPeriodo || 0) > 0
                            ? (Number(fila[formato] || 0) / Number(fila.totalHorasPeriodo || 0)) * 100
                            : 0,
                    })).filter((fila) => Number.isFinite(fila.fechaTs) && fila.fechaTs > 0);

                    const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                        name: `Formato ${formato}`,
                        xAxis,
                        yAxis,
                        valueYField: 'valor',
                        valueXField: 'fechaTs',
                        valueYGrouped: 'sum',
                        stacked: true,
                        tooltip: am5.Tooltip.new(root, {
                            labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h\nParticipacion: {participacion.formatNumber("#,##0.0")}%\nTotal periodo: {totalPeriodo.formatNumber("#,##0.00")} h',
                        }),
                    }));

                    series.columns.template.setAll({ width: am5.percent(92), strokeWidth: 1 });

                    if (typeof colorHex === 'string' && colorHex.startsWith('#')) {
                        const c = am5.color(colorHex);
                        series.setAll({ stroke: c, fill: c });
                    }

                    series.data.setAll(dataFormato);
                    legend.data.push(series);
                }

                this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, tendenciaNormalizada.formatos.length);
                chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
                chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: 'grafico_tendencia_formato_pdf',
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async blobADataUri(blob) {
            if (!(blob instanceof Blob)) return '';
            return await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
                reader.onerror = () => resolve('');
                reader.readAsDataURL(blob);
            });
        },

        async obtenerDataUriDesdeExporting(exporting, hostEl = null, formato = 'png') {
            const tipo = formato === 'jpg' ? 'jpeg' : formato;

            if (exporting && typeof exporting.getImage === 'function') {
                try {
                    const dataUri = await exporting.getImage(formato);
                    if (typeof dataUri === 'string' && dataUri.startsWith('data:image/')) {
                        return dataUri;
                    }
                } catch (err) {
                    console.warn('getImage no disponible en Exporting, usando fallback:', err);
                }
            }

            if (exporting && typeof exporting.export === 'function') {
                try {
                    const resultado = await exporting.export(formato);
                    if (typeof resultado === 'string' && resultado.startsWith('data:image/')) {
                        return resultado;
                    }
                    if (resultado instanceof Blob) {
                        const dataUri = await this.blobADataUri(resultado);
                        if (dataUri) return dataUri;
                    }
                    if (resultado && resultado.blob instanceof Blob) {
                        const dataUri = await this.blobADataUri(resultado.blob);
                        if (dataUri) return dataUri;
                    }
                    if (resultado && typeof resultado.data === 'string' && resultado.data.startsWith('data:image/')) {
                        return resultado.data;
                    }
                } catch (err) {
                    console.warn('export tampoco devolvio imagen util, usando canvas fallback:', err);
                }
            }

            const canvas = hostEl instanceof Element ? hostEl.querySelector('canvas') : null;
            if (canvas && typeof canvas.toDataURL === 'function') {
                try {
                    return canvas.toDataURL(`image/${tipo}`);
                } catch (_err) {
                    return canvas.toDataURL('image/png');
                }
            }

            return '';
        },

        normalizarDatosTendenciaTotal(datos) {
            const normalizado = this.normalizarDatosTendenciaPorFormato(datos);
            const series = normalizado.series
                .map((fila) => ({
                    fechaTs: Number(fila.fechaTs),
                    totalHoras: Number(fila.totalHorasPeriodo || 0),
                }))
                .filter((fila) => Number.isFinite(fila.fechaTs) && fila.fechaTs > 0)
                .sort((a, b) => a.fechaTs - b.fechaTs);

            return { series };
        },

        normalizarDatosTendenciaPorFormato(datos) {
            const filas = Array.isArray(datos) ? datos : [];
            const formatosSet = new Set();
            const periodosMap = new Map();

            const obtenerTimestampUtc = (fechaTexto) => {
                const fecha = String(fechaTexto || '').trim();
                const partes = fecha.split('-').map((v) => Number(v));
                if (partes.length !== 3 || partes.some((v) => !Number.isFinite(v))) {
                    return Number.NaN;
                }
                const [anio, mes, dia] = partes;
                return Date.UTC(anio, mes - 1, dia, 0, 0, 0, 0);
            };

            for (const fila of filas) {
                const formatoBruto = String(fila?.Formato ?? '').trim();
                const formato = formatoBruto || 'SIN_FORMATO';
                const clavePeriodo = String(fila?.ClavePeriodo ?? '').trim();
                const etiquetaPeriodoBruta = String(fila?.EtiquetaPeriodo ?? '').trim();
                const etiquetaPeriodo = etiquetaPeriodoBruta || clavePeriodo;
                const fechaInicio = String(fila?.FechaInicio ?? '').trim();
                const totalHoras = Number(fila?.TotalHoras ?? 0);

                formatosSet.add(formato);

                if (!periodosMap.has(clavePeriodo)) {
                    const fechaTs = obtenerTimestampUtc(fechaInicio);
                    periodosMap.set(clavePeriodo, {
                        clavePeriodo,
                        periodo: etiquetaPeriodo,
                        FechaInicio: fechaInicio,
                        fechaTs: Number.isFinite(fechaTs) ? fechaTs : null,
                        totalHorasPeriodo: 0,
                        _sortKey: fechaInicio || clavePeriodo,
                    });
                }

                const filaPeriodo = periodosMap.get(clavePeriodo);
                const horas = Number.isFinite(totalHoras) ? totalHoras : 0;
                filaPeriodo[formato] = Number(filaPeriodo[formato] || 0) + horas;
                filaPeriodo.totalHorasPeriodo = Number(filaPeriodo.totalHorasPeriodo || 0) + horas;
            }

            const formatos = Array.from(formatosSet).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

            const series = Array.from(periodosMap.values())
                .sort((a, b) => String(a._sortKey).localeCompare(String(b._sortKey)))
                .map((item) => {
                    const limpio = { ...item };
                    delete limpio._sortKey;
                    for (const formato of formatos) {
                        limpio[formato] = Number(limpio[formato] || 0);
                    }
                    return limpio;
                });

            return { series, formatos };
        },

        async renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad, periodo = 'mes') {
            if (!datos?.length) return '';
            const periodoNormalizado = ['mes', 'semana', 'dia'].includes(periodo) ? periodo : 'mes';
            const data = this.normalizarDatosUptimeVsDowntimePorPeriodo(datos, periodoNormalizado);
            if (!Array.isArray(data) || data.length === 0) return '';

            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const escalaLeyendaReporte = 1.25;
            const tamanoFuenteLeyendaReporte = Math.max(1, Math.round(this.escalarTamanoDatoReporte(11) * escalaLeyendaReporte));
            const tamanoMarcadorLeyendaReporte = Math.max(1, Math.round(this.escalarTamanoDatoReporte(10) * escalaLeyendaReporte));
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1200 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;
            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: false,
                    panY: false,
                    wheelX: 'none',
                    wheelY: 'none',
                    layout: root.verticalLayout,
                }));

                const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
                    categoryField: 'periodo',
                    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -45);
                const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                    min: 0,
                    renderer: am5xy.AxisRendererY.new(root, {}),
                }));
                const etiquetaPeriodo = periodoNormalizado === 'dia'
                    ? 'Dia'
                    : (periodoNormalizado === 'semana' ? 'Semana' : 'Mes');
                this.agregarTituloEje(xAxis, root, etiquetaPeriodo, 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Horas', 'y', tamanoEjeReporte);

                const crearSerie = (name, field, colorHex) => {
                    const color = am5.color(colorHex);
                    const serie = chart.series.push(am5xy.ColumnSeries.new(root, {
                        name,
                        xAxis,
                        yAxis,
                        stacked: true,
                        valueYField: field,
                        categoryXField: 'periodo',
                    }));
                    serie.columns.template.setAll({ fill: color, stroke: color, width: am5.percent(88) });
                    return serie;
                };
                const codigoSel = this.obtenerCodigoSeleccionado().codigo;
                const serieUptime = crearSerie('Uptime', 'uptime', '#22c55e');
                const serieTm = codigoSel ? crearSerie(`TM ${codigoSel}`, 'tmSeleccionado', '#f97316') : null;
                const serieOtros = crearSerie('Otros TM', 'otrosTm', '#6b7280');

                xAxis.data.setAll(data);
                serieUptime.data.setAll(data);
                if (serieTm) serieTm.data.setAll(data);
                serieOtros.data.setAll(data);

                const altoLeyendaReporte = Math.max(28, tamanoFuenteLeyendaReporte + tamanoMarcadorLeyendaReporte + 8);
                const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                    width: am5.percent(100),
                    height: altoLeyendaReporte,
                    layout: root.verticalLayout,
                    paddingBottom: 4,
                }));
                const legend = legendHost.children.push(am5.Legend.new(root, {
                    centerX: am5.p50,
                    x: am5.p50,
                    width: am5.percent(100),
                }));
                legend.labels.template.setAll({
                    fontSize: tamanoFuenteLeyendaReporte,
                    fontWeight: '500',
                });
                legend.markers.template.setAll({
                    width: tamanoMarcadorLeyendaReporte,
                    height: tamanoMarcadorLeyendaReporte,
                    centerY: am5.p50,
                });
                legend.markerRectangles.template.setAll({
                    width: tamanoMarcadorLeyendaReporte,
                    height: tamanoMarcadorLeyendaReporte,
                });
                legend.valueLabels.template.set('forceHidden', true);
                const legendData = [serieUptime, ...(serieTm ? [serieTm] : []), serieOtros];
                legend.data.setAll(legendData);

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: `uptime_vs_downtime_${periodoNormalizado}_pdf`,
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async renderizarHistogramaEstadisticasOffscreen(tipo = 'downtime', mime, calidad) {
            const clave = tipo === 'uptime' ? 'uptime' : 'downtime';
            const esUptime = clave === 'uptime';
            const bins = Array.isArray(this.datosEstadisticas?.[clave]?.bins) ? this.datosEstadisticas[clave].bins : [];
            if (!bins.length) return '';

            const escala = this.obtenerEscalaGraficasReporte();
            const tamanoEjeReporte = this.escalarTituloEjeReporte(12);
            const host = document.createElement('div');
            host.style.position = 'fixed';
            host.style.left = '-10000px';
            host.style.top = '0';
            host.style.width = `${Math.round(1200 * escala)}px`;
            host.style.height = `${Math.round(620 * escala)}px`;
            document.body.appendChild(host);

            let root = null;
            let exporting = null;

            try {
                root = am5.Root.new(host);
                root.setThemes([am5themes_Animated.new(root)]);

                const chart = root.container.children.push(am5xy.XYChart.new(root, {
                    panX: false,
                    panY: false,
                    wheelX: 'none',
                    wheelY: 'none',
                }));

                const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
                    categoryField: 'intervalo',
                    renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }),
                }));
                this.configurarEtiquetasEjeXReporte(xAxis, -40);

                const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                    min: 0,
                    strictMinMax: false,
                    renderer: am5xy.AxisRendererY.new(root, {}),
                }));

                this.agregarTituloEje(xAxis, root, 'Intervalo (horas)', 'x', tamanoEjeReporte);
                this.agregarTituloEje(yAxis, root, 'Frecuencia', 'y', tamanoEjeReporte);

                const etiqueta = esUptime ? 'Uptime (Horas)' : 'Downtime (Horas)';
                const color = am5.color(esUptime ? '#2ecc71' : '#e74c3c');
                const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name: etiqueta,
                    xAxis,
                    yAxis,
                    valueYField: 'frecuencia',
                    categoryXField: 'intervalo',
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]{name}[/]\n{categoryX}\nFrecuencia: {valueY}',
                    }),
                }));

                series.columns.template.setAll({
                    fill: color,
                    stroke: color,
                    width: am5.percent(88),
                });

                const data = bins.map((b) => ({
                    intervalo: `${Number(b.inicio).toFixed(2)} - ${Number(b.fin).toFixed(2)}`,
                    frecuencia: Number(b.frecuencia || 0),
                }));

                xAxis.data.setAll(data);
                series.data.setAll(data);

                exporting = am5plugins_exporting.Exporting.new(root, {
                    filePrefix: esUptime ? 'estadisticas_uptime_pdf' : 'estadisticas_downtime_pdf',
                    pngOptions: { quality: 1 },
                });

                await new Promise(requestAnimationFrame);
                await new Promise(requestAnimationFrame);
                return await this.obtenerDataUriDesdeExporting(exporting, host, 'png');
            } finally {
                if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                if (root && typeof root.dispose === 'function') root.dispose();
                host.remove();
            }
        },

        async cargarGraficasParaReporte(opcionesPdf) {
            const incluirGraficas = opcionesPdf.incluirGraficas !== false;
            if (!incluirGraficas) return;

            const mime = this.normalizarMimeImagenPdf(opcionesPdf.mimeImagen);
            const calidad = this.normalizarCalidadImagenPdf();
            this._datosRiesgoExportacion = [];
            this._filasTendenciaExportacion = [];
            this._imgEstadisticasDowntimeOffscreen = '';
            this._imgEstadisticasUptimeOffscreen = '';

            // Lee los filtros del modal, no del dashboard principal
            const modal = this.modalExportarReporte;
            const fechaIni    = modal.comunes?.fechaIni  || '';
            const fechaFin    = modal.comunes?.fechaFin  || '';
            const pesoHoras   = this.normalizarPeso(modal.comunes?.pesoHoras);
            const pesoEventos = Number((1 - pesoHoras).toFixed(2));
            const fPond  = modal.secciones?.ponderacion?.filtros  || {};
            const fRiesg = modal.secciones?.riesgo?.filtros       || {};
            const fTend = modal.secciones?.tendencia?.filtros || {};
            const fEstad = modal.secciones?.estadisticas?.filtros || {};

            const plantaPond  = fPond.planta      || '';
            const equipoPond  = fPond.equipo      || '';
            const progPond    = fPond.programado  || '';
            const asigPond    = fPond.asignacion  || '';
            const plantaRiesg = fRiesg.planta     || '';
            const equipoRiesg = fRiesg.equipo     || '';
            const progRiesg   = fRiesg.programado || '';
            const asigRiesg   = fRiesg.asignacion || '';
            const plantaTend  = fTend.planta      || '';
            const equipoTend  = fTend.equipo      || '';
            const progTend    = fTend.programado  || '';
            const asigTend    = fTend.asignacion  || '';
            const codigosTendencia = Array.isArray(fTend.codigos) && fTend.codigos.length > 0
                ? fTend.codigos.map(codigo => String(codigo).trim()).filter(Boolean)
                : [];
            const codigoTendencia = codigosTendencia[0] || String(fTend.codigo || '').trim();
            const plantaEstad = fEstad.planta     || '';
            const equipoEstad = fEstad.equipo     || '';
            const progEstad   = fEstad.programado || '';
            const asigEstad   = fEstad.asignacion || '';
            const codigosEstad = Array.isArray(fEstad.codigos) && fEstad.codigos.length > 0
                ? fEstad.codigos.join(',')
                : (fEstad.codigo || '');

            const tieneFechas      = Boolean(fechaIni && fechaFin);
            const tienePlantaRiesg = Boolean(plantaRiesg && equipoRiesg);
            const tienePlantaTend  = Boolean(plantaTend && equipoTend && codigoTendencia);
            const tienePlantaEstad = Boolean(plantaEstad && equipoEstad);

            // Ponderacion
            if (tieneFechas) {
                const params = new URLSearchParams({ fechaIni, fechaFin, pesoHoras, pesoEventos });
                if (plantaPond)  params.set('planta',     plantaPond);
                if (progPond)    params.set('programado', progPond);
                if (asigPond)    params.set('asignacion', asigPond);
                const res = await fetch(`api/ponderacion.php?${params}`);
                if (res.ok) {
                    const datos = await res.json();
                    this._imgPonderacionOffscreen = await this.renderizarPonderacionOffscreen(datos, mime, calidad);
                }
            }

            // Riesgo
            if (tieneFechas && tienePlantaRiesg) {
                const params = new URLSearchParams({ fechaIni, fechaFin });
                params.set('planta', plantaRiesg);
                params.set('equipo', equipoRiesg);
                if (progRiesg) params.set('programado', progRiesg);
                if (asigRiesg) params.set('asignacion', asigRiesg);
                const res = await fetch(`api/riesgo.php?${params}`);
                if (res.ok) {
                    const datos = await res.json();
                    this._datosRiesgoExportacion = Array.isArray(datos) ? datos : [];
                    this._imgRiesgoOffscreen = await this.renderizarRiesgoOffscreen(datos, mime, calidad);
                }
            }

            // Tendencia
            if (tieneFechas && tienePlantaTend && codigoTendencia) {
                const paramsTendencia = new URLSearchParams({ fechaIni, fechaFin, periodo: 'dia' });
                paramsTendencia.set('codigo', codigoTendencia);
                if (plantaTend) paramsTendencia.set('planta', plantaTend);
                if (equipoTend) paramsTendencia.set('equipo', equipoTend);
                if (progTend) paramsTendencia.set('programado', progTend);
                if (asigTend) paramsTendencia.set('asignacion', asigTend);

                const resTendencia = await fetch(`api/tendencia.php?${paramsTendencia}`);
                if (resTendencia.ok) {
                    const datos = await resTendencia.json();
                    this._filasTendenciaExportacion = this.construirFilasTablaTendenciaPdf(datos, codigoTendencia);
                    this._imgTendenciaMesOffscreen = await this.renderizarTendenciaAgrupadaOffscreen(datos, 'mes', mime, calidad);
                    this._imgTendenciaSemanaOffscreen = await this.renderizarTendenciaAgrupadaOffscreen(datos, 'semana', mime, calidad);
                    this._imgTendenciaDiaOffscreen = await this.renderizarTendenciaAgrupadaOffscreen(datos, 'dia', mime, calidad);
                } else {
                    this._filasTendenciaExportacion = [];
                    this._imgTendenciaMesOffscreen = '';
                    this._imgTendenciaSemanaOffscreen = '';
                    this._imgTendenciaDiaOffscreen = '';
                }
            }

            // Uptime vs Downtime y Estadísticas
            if (tieneFechas && tienePlantaEstad && codigosEstad) {
                const paramsBase = new URLSearchParams({ fechaIni, fechaFin });
                paramsBase.set('codigo', codigosEstad);
                if (plantaEstad) paramsBase.set('planta', plantaEstad);
                if (equipoEstad) paramsBase.set('equipo', equipoEstad);
                if (progEstad) paramsBase.set('programado', progEstad);
                if (asigEstad) paramsBase.set('asignacion', asigEstad);

                const [resUvD, resDt, resUt] = await Promise.all([
                    fetch(`api/uptime_vs_downtime.php?${paramsBase}`),
                    fetch(`api/estadisticas_downtime.php?${paramsBase}`),
                    fetch(`api/estadisticas_uptime.php?${paramsBase}`),
                ]);

                if (resUvD.ok) {
                    const datos = await resUvD.json();
                    this._imgUptimeVsDowntimeMesOffscreen = await this.renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad, 'mes');
                    this._imgUptimeVsDowntimeSemanaOffscreen = await this.renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad, 'semana');
                    this._imgUptimeVsDowntimeDiaOffscreen = await this.renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad, 'dia');
                    this._imgUptimeVsDowntimeOffscreen = this._imgUptimeVsDowntimeMesOffscreen;
                }
                if (resDt.ok && resUt.ok) {
                    const [dataDt, dataUt] = await Promise.all([resDt.json(), resUt.json()]);
                    if (!dataDt.error && !dataUt.error) {
                        this.datosEstadisticas = { downtime: dataDt, uptime: dataUt };
                        this._imgEstadisticasDowntimeOffscreen = await this.renderizarHistogramaEstadisticasOffscreen('downtime', mime, calidad);
                        this._imgEstadisticasUptimeOffscreen = await this.renderizarHistogramaEstadisticasOffscreen('uptime', mime, calidad);
                    } else {
                        this._imgEstadisticasDowntimeOffscreen = '';
                        this._imgEstadisticasUptimeOffscreen = '';
                    }
                } else {
                    this._imgEstadisticasDowntimeOffscreen = '';
                    this._imgEstadisticasUptimeOffscreen = '';
                }
            }
        },

        async exportarReporteDesdeModal() {
            if (!this.modalExportarReporte.abierto || !this.modalExportarReporte.secciones) return;

            const payloadBase = this.construirPayloadExportacionBase('reporte');
            if (!payloadBase) return;

            const opcionesPdf = {
                incluirGraficas: this.modalExportarReporte.opcionesPdf?.incluirGraficas !== false,
                mimeImagen: this.normalizarMimeImagenPdf(this.modalExportarReporte.opcionesPdf?.mimeImagen),
            };

            await this.cargarGraficasParaReporte(opcionesPdf);

            const payload = {
                ...payloadBase,
                contrato: 'exportacion-unificada',
                endpoint: 'api/exportar_reporte',
                orden: ['ponderacion', 'riesgo', 'tendencia_mes', 'tendencia_semana', 'tendencia_dia', 'uptime_vs_downtime_mes', 'uptime_vs_downtime_semana', 'uptime_vs_downtime_dia', 'estadisticas_downtime', 'estadisticas_uptime', 'estadisticas'],
                opcionesPdf,
                seccionesPdf: this.construirSeccionesReportePdf(opcionesPdf),
            };

            this.enviarPayloadExportacion({
                endpoint: 'api/exportar_reporte.php',
                payload,
            });

            this.cerrarModalExportarReporte();
        },

        // Arma el payload y envía el CSV al endpoint de exportación.
        descargarCsvDesdeModal(){
            if (!this.modalExportar.abierto || !this.modalExportar.secciones) return;

            const payload = this.construirPayloadExportacionBase('csv');
            if (!payload) return;

            this.enviarPayloadExportacion({
                endpoint: 'api/exportar_excel.php',
                payload,
            });

            this.cerrarModalExportar();

        },

        // Devuelve los filtros de una sección mezclando el rango común de fechas.
        obtenerFiltrosSeccionExportacion(claveSeccion, tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            const filtros = modal?.secciones?.[claveSeccion]?.filtros || {};
            return {
                ...filtros,
                fechaIni: modal?.comunes?.fechaIni || filtros.fechaIni || '',
                fechaFin: modal?.comunes?.fechaFin || filtros.fechaFin || '',
            };
        },

        // Mantiene el peso de horas normalizado dentro del modal de exportación.
        actualizarPesoHorasExportacion(tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            const comunes = modal?.comunes;
            if (!comunes) return;
            comunes.pesoHoras = this.normalizarPeso(comunes.pesoHoras);
            comunes.pesoEventos = Number((1 - comunes.pesoHoras).toFixed(2));
        },

        // Mantiene el peso de eventos normalizado dentro del modal de exportación.
        actualizarPesoEventosExportacion(tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            const comunes = modal?.comunes;
            if (!comunes) return;
            comunes.pesoEventos = this.normalizarPeso(comunes.pesoEventos);
            comunes.pesoHoras = Number((1 - comunes.pesoEventos).toFixed(2));
        },

        // Copia el rango de fechas del modal a cada sección exportable.
        async onCambioFechaExportacion(tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal?.secciones || !modal?.comunes) return;

            modal.secciones.ponderacion.filtros.fechaIni = modal.comunes.fechaIni;
            modal.secciones.ponderacion.filtros.fechaFin = modal.comunes.fechaFin;
            modal.secciones.riesgo.filtros.fechaIni = modal.comunes.fechaIni;
            modal.secciones.riesgo.filtros.fechaFin = modal.comunes.fechaFin;
            modal.secciones.tendencia.filtros.fechaIni = modal.comunes.fechaIni;
            modal.secciones.tendencia.filtros.fechaFin = modal.comunes.fechaFin;
            modal.secciones.estadisticas.filtros.fechaIni = modal.comunes.fechaIni;
            modal.secciones.estadisticas.filtros.fechaFin = modal.comunes.fechaFin;

            await Promise.all([
                this.cargarOpcionesExportacionSeccion('ponderacion', tipoModal),
                this.cargarOpcionesExportacionSeccion('riesgo', tipoModal),
                this.cargarOpcionesExportacionSeccion('tendencia', tipoModal),
                this.cargarOpcionesExportacionSeccion('estadisticas', tipoModal),
                this.cargarOpcionesCodigosExportacion('riesgo', tipoModal),
                this.cargarOpcionesCodigosExportacion('tendencia', tipoModal),
                this.cargarOpcionesCodigosExportacion('estadisticas', tipoModal),
            ]);
        },

        // Carga las opciones de equipos de una sección del modal.
        async cargarOpcionesExportacionSeccion(claveSeccion, tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;

            const filtros = this.obtenerFiltrosSeccionExportacion(claveSeccion, tipoModal);
            const params = new URLSearchParams();
            if (filtros.planta) params.set('planta', filtros.planta);
            if (filtros.fechaIni) params.set('fechaIni', filtros.fechaIni);
            if (filtros.fechaFin) params.set('fechaFin', filtros.fechaFin);
            if (filtros.programado) params.set('programado', filtros.programado);
            if (filtros.asignacion) params.set('asignacion', filtros.asignacion);

            const endpoint = `api/opciones_equipos.php?${params}`;
            const claveSolicitud = `${tipoModal}:${claveSeccion}:${endpoint}`;
            if (this.solicitudesOpcionesExportacionEnCurso[claveSolicitud]) {
                await this.solicitudesOpcionesExportacionEnCurso[claveSolicitud];
                return;
            }

            const ejecutarCarga = async () => {
                let ultimoError = null;
                for (let intento = 1; intento <= 2; intento++) {
                    try {
                        const res = await fetch(endpoint);
                        if (!res.ok) {
                            const body = await res.text();
                            throw new Error(`HTTP ${res.status}: ${body}`);
                        }
                        const equipos = await res.json();

                        if (!modal.opciones[claveSeccion]) {
                            modal.opciones[claveSeccion] = {};
                        }

                        modal.opciones[claveSeccion].equipos = Array.isArray(equipos) ? equipos : [];
                        return;
                    } catch (err) {
                        ultimoError = err;
                    }
                }

                throw ultimoError;
            };

            const promesa = ejecutarCarga();
            this.solicitudesOpcionesExportacionEnCurso[claveSolicitud] = promesa;

            try {
                await promesa;
            } catch (err) {
                console.error('Error cargando equipos para exportación:', err);
                if (modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion].equipos = [];
                }
            } finally {
                delete this.solicitudesOpcionesExportacionEnCurso[claveSolicitud];
            }
        },

        // Carga los códigos disponibles para una sección del modal.
        async cargarOpcionesCodigosExportacion(claveSeccion, tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;
            try {
                const filtros = modal.secciones?.[claveSeccion]?.filtros;
                if (!filtros) return;

                const consulta = this.obtenerFiltrosSeccionExportacion(claveSeccion, tipoModal);
                const params = new URLSearchParams();

                if (consulta.planta) params.set('planta', consulta.planta);
                if (consulta.equipo) params.set('equipo', consulta.equipo);
                if (consulta.fechaIni) params.set('fechaIni', consulta.fechaIni);
                if (consulta.fechaFin) params.set('fechaFin', consulta.fechaFin);
                if (consulta.programado) params.set('programado', consulta.programado);
                if (consulta.asignacion) params.set('asignacion', consulta.asignacion);

                const res = await fetch(`api/opciones_codigos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);

                const lista = await res.json();

                if (!modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion] = {};
                }

                modal.opciones[claveSeccion].codigos = Array.isArray(lista) ? lista : [];
            } catch (err) {
                console.error('Error cargando códigos para exportación:', err);
                if (modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion].codigos = [];
                }
            }
        },

        // Recompone el código principal a partir de la lista de chips.
        refrescarCodigoPrincipalExportacion(claveSeccion, tipoModal = 'csv'){
            const modal = this.obtenerModalExportacion(tipoModal);
            const filtros = modal?.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            filtros.codigos = Array.isArray(filtros.codigos) ? [...new Set(filtros.codigos)] : [];
            filtros.codigo = filtros.codigos.join(',');
        },

        // Agrega o reemplaza un código en la sección exportable.
        seleccionarCodigoExportacion(claveSeccion, codigo, tipoModal = 'csv'){
            const modal = this.obtenerModalExportacion(tipoModal);
            const filtros = modal?.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            const opciones = modal?.opciones?.[claveSeccion]?.codigos || [];
            if (codigo === '__TODOS__') {
                filtros.codigos = opciones.map(item => item.Codigo).filter(Boolean);
            } else if (codigo) {
                const codigos = Array.isArray(filtros.codigos) ? filtros.codigos : [];
                if (!codigos.includes(codigo)) {
                    codigos.push(codigo);
                }
                filtros.codigos = codigos;
            } else {
                filtros.codigos = [];
            }

            this.refrescarCodigoPrincipalExportacion(claveSeccion, tipoModal);
        },

        // Maneja el cambio del select de códigos dentro del modal.
        onCambioCodigoExportacion(claveSeccion, selectOrValue, tipoModal = 'csv'){
            const modal = this.obtenerModalExportacion(tipoModal);
            const filtros = modal?.secciones?.[claveSeccion]?.filtros;
            const valor = String(selectOrValue || '').trim();

            if (!filtros) return;

            if (valor === '__TODOS__') {
                this.seleccionarCodigoExportacion(claveSeccion, '__TODOS__', tipoModal);
            } else if (valor) {
                this.seleccionarCodigoExportacion(claveSeccion, valor, tipoModal);
            } else {
                filtros.codigos = [];
                filtros.codigo = '';
            }

            this.refrescarCodigoPrincipalExportacion(claveSeccion, tipoModal);
        },

        // Elimina un código del conjunto exportable de una sección.
        quitarCodigoExportacion(claveSeccion, codigo, tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            const filtros = modal?.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            filtros.codigos = (Array.isArray(filtros.codigos) ? filtros.codigos : []).filter(item => item !== codigo);
            this.refrescarCodigoPrincipalExportacion(claveSeccion, tipoModal);
        },

        // Recarga filtros dependientes cuando cambia la planta dentro del modal.
        async onCambioPlantaExportacion(claveSeccion, tipoModal = 'csv') {
            await this.cargarOpcionesExportacionSeccion(claveSeccion, tipoModal);
            if (claveSeccion === 'riesgo') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
            if (claveSeccion === 'tendencia') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
        },

        // Recarga códigos cuando cambia el equipo dentro del modal.
        async onCambioEquipoExportacion(claveSeccion, tipoModal = 'csv') {
            if (claveSeccion === 'riesgo') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
            if (claveSeccion === 'tendencia') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
        },

        async cambiarPeriodoTendencia(periodo) {
            this.periodoTendencia = periodo;
            if(this.vistaActiva === 'tendencia') {
                await this.cargarVistaActual();
            }
        },

        obtenerClaveCargaVista(vista = this.vistaActiva) {
            const codigos = Array.isArray(this.filtros.codigos)
                ? [...new Set(this.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];
            const codigoActual = this.obtenerCodigoSeleccionado();

            return [
                String(vista || ''),
                String(this.filtros.fechaIni || ''),
                String(this.filtros.fechaFin || ''),
                String(this.filtros.planta || ''),
                String(this.filtros.equipo || ''),
                String(this.filtros.programado || ''),
                String(this.filtros.asignacion || ''),
                codigos.join(','),
                String(codigoActual.codigo || ''),
                vista === 'tendencia' ? String(this.periodoTendencia || '') : '',
            ].join('|');
        },

        async ejecutarCargaVistaSingleFlight(vista, ejecutarCarga) {
            let clave = this.obtenerClaveCargaVista(vista);

            if (this.vistaCargaEnCurso) {
                if (this.vistaCargaEnCursoClave === clave) {
                    return this.vistaCargaEnCurso;
                }

                try {
                    await this.vistaCargaEnCurso;
                } catch (err) {
                    console.warn('Carga previa de vista finalizo con error:', err);
                }

                if (this.vistaActiva !== vista) {
                    return;
                }

                clave = this.obtenerClaveCargaVista(vista);
                if (this.vistaCargaEnCurso && this.vistaCargaEnCursoClave === clave) {
                    return this.vistaCargaEnCurso;
                }
            }

            const promesaCarga = (async () => {
                await ejecutarCarga();
            })();

            this.vistaCargaEnCurso = promesaCarga;
            this.vistaCargaEnCursoClave = clave;

            try {
                await promesaCarga;
            } finally {
                if (this.vistaCargaEnCurso === promesaCarga) {
                    this.vistaCargaEnCurso = null;
                    this.vistaCargaEnCursoClave = '';
                }
            }

            return promesaCarga;
        },

                /* == Navegación entre vistas ==
                     Cambia la pantalla y dispara la consulta que corresponde a cada paso. */
        async seleccionarVista(vista) {
            this.vistaAnterior = this.vistaActiva;
            this.vistaActiva = vista;
            this.paso = this.pasoDesdeVista(vista);
            this.mensajeVista = '';
            await this.cargarOpcionesEquipos();
            if (vista === 'riesgo') {
                await this.cargarOpcionesCodigos();
            }
            await this.cargarVistaActual();
        },

        // Carga la vista activa según el paso elegido.
        async cargarVistaActual() {
            if (!this.vistaActiva) return;

            if (!this.filtrosValidosParaVista(this.vistaActiva)) {
                this.mensajeVista = this.obtenerMensajeFiltrosRequeridos(this.vistaActiva);
                if (this.vistaActiva === 'riesgo') {
                    this.datosRiesgo = [];
                }
                if (this.vistaActiva === 'riesgo') {
                    this.chipsCodigosAbiertos = true;
                }
                if (this.vistaActiva === 'tendencia' || this.vistaActiva === 'estadisticas') {
                    this.datosEstadisticas = { downtime: { bins: [] }, uptime: { bins: [] } };
                }
                return;
            }

            this.mensajeVista = '';
            const vistaObjetivo = this.vistaActiva;

            await this.ejecutarCargaVistaSingleFlight(vistaObjetivo, async () => {
                if (this.vistaActiva !== vistaObjetivo) return;

                if (vistaObjetivo === 'ponderacion') {
                    await this.cargarPonderacion();
                } else if (vistaObjetivo === 'riesgo') {
                    const regresoDesdeAnalisis = this.vistaAnterior === 'tendencia' || this.vistaAnterior === 'estadisticas';

                    if (regresoDesdeAnalisis) {
                        const codigoSeleccionado = this.normalizarCodigoRiesgo(this.obtenerCodigoSeleccionado().codigo || '');
                        this.riesgoCodigoResaltado = codigoSeleccionado;
                        // Al volver de Tendencia/Estadisticas, mostrar universo completo y solo resaltar el codigo elegido.
                        await this.cargarRiesgo(false, true);
                    } else {
                        await this.cargarRiesgo();
                    }
                } else if (vistaObjetivo === 'tendencia') {
                    if (!this.modalTendencia?.abierto) return;

                    if (this.modalTendencia.tipo === 'uptime') {
                        await this.cargarUptimeVsDowntime();
                    } else {
                        await this.cargarTendencia();
                    }
                } else if (vistaObjetivo === 'estadisticas') {
                    await this.cargarEstadisticas();
                }
            });
        },

        /* == Reactividad ante cambios de filtro ==
           Cuando el usuario modifica un filtro, se ejecuta una cadena de callbacks:
           1. onCambio[NombreFiltro]() → resetea dependencias downstream
           2. cargarOpciones*() → recarga selects dependientes (asincrono)
           3. aplicarFiltros() → reinicia gráficas con nuevos datos
           
           Ejemplo: cambio de planta → limpia equipos/códigos → carga equipos nuevos → recarga vista actual.
           Invariante: los datos en pantalla siempre coinciden con los filtros actuales.
        */

        // Reaplica los filtros sin salir de la vista actual.
        async aplicarFiltros() {
            if (!this.vistaActiva) return;

            if (!this.filtrosValidosParaVista(this.vistaActiva)) {
                this.mensajeVista = this.obtenerMensajeFiltrosRequeridos(this.vistaActiva);
                if (this.vistaActiva === 'riesgo') {
                    this.datosRiesgo = [];
                }
                if (this.vistaActiva === 'tendencia' || this.vistaActiva === 'estadisticas') {
                    this.datosEstadisticas = { downtime: { bins: [] }, uptime: { bins: [] } };
                }
                return;
            }

            this.mensajeVista = '';

            await this.cargarVistaActual();
        },

        // Reinicia planta y dependencias cuando cambia el filtro principal.
        onCambioPlanta() {
            this.filtros.codigos = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.filtros.equipo = '';
            this.seleccion.equipo = null;
            this.seleccion.planta = this.filtros.planta || null;
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            // Vuelve a pedir equipos y códigos porque la planta cambia el universo de opciones disponibles.
            this.cargarOpcionesEquipos();
            this.cargarOpcionesAsignaciones();
            this.cargarOpcionesCodigos();
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        // Revalida códigos cuando cambia el equipo y conserva solo los que sigan vigentes.
        async onCambioEquipo() {
            const codigosPrevios = Array.isArray(this.filtros.codigos)
                ? [...new Set(this.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];

            this.seleccion.equipo = this.filtros.equipo || null;

            // El equipo cambia el universo de códigos/asignaciones: recarga y después valida selección previa.
            await this.cargarOpcionesAsignaciones();
            await this.cargarOpcionesCodigos();

            const codigosDisponibles = new Set(
                (Array.isArray(this.opcionesCodigos) ? this.opcionesCodigos : [])
                    .map(item => String(item?.Codigo || '').trim())
                    .filter(Boolean)
            );

            const codigosVigentes = codigosPrevios.filter(codigo => codigosDisponibles.has(codigo));

            if (codigosVigentes.length > 0) {
                this.filtros.codigos = codigosVigentes;

                if (this.vistaActiva === 'riesgo') {
                    this.filtros.codigo = codigosVigentes.join(',');
                    this.filtros.descripcion = '';
                } else {
                    const codigoPrincipal = codigosVigentes[0];
                    const descripcion = this.opcionesCodigos.find(item => item.Codigo === codigoPrincipal)?.Descripcion || '';
                    this.filtros.codigos = [codigoPrincipal];
                    this.filtros.codigo = codigoPrincipal ? `${codigoPrincipal}|${descripcion}` : '';
                    this.filtros.descripcion = descripcion;
                }

                this.seleccion.codigo = this.filtros.codigos[0] || null;
                this.seleccion.descripcion = this.filtros.descripcion || null;
            } else {
                this.filtros.codigos = [];
                this.filtros.codigo = '';
                this.filtros.descripcion = '';
                this.seleccion.codigo = null;
                this.seleccion.descripcion = null;
            }

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        // Reaplica el filtro cuando cambia el estado de programado.
        onCambioProgramado() {
            this.cargarOpcionesAsignaciones();
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        onCambioAsignacion() {
            this.cargarOpcionesEquipos();
            this.cargarOpcionesCodigos();
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        obtenerCodigosDesdeFiltrosActivos() {
            const opciones = Array.isArray(this.opcionesCodigos) ? this.opcionesCodigos : [];
            return [...new Set(opciones.map((item) => String(item?.Codigo || '').trim()).filter(Boolean))];
        },

                /* == Gestión de códigos seleccionados ==
                     Mantiene un único TM activo para las gráficas de tendencia y estadísticas. */
        async agregarCodigoDesdeSelect(select) {
            const valor = select ? String(select.value || '').trim() : '';
            if (!valor) return;

            const esRiesgo = this.vistaActiva === 'riesgo';
            await this.cargarOpcionesCodigos();
            const opciones = Array.isArray(this.opcionesCodigos) ? this.opcionesCodigos : [];

            if (valor === '__TODOS__') {
                const codigos = this.obtenerCodigosDesdeFiltrosActivos();

                this.filtros.codigos = [...new Set(codigos)];
                this.filtros.codigo = this.filtros.codigos.join(',');
                this.filtros.descripcion = '';
                this.seleccion.codigo = this.filtros.codigos[0] || null;
                this.seleccion.descripcion = '';
                this.chipsCodigosAbiertos = true;
            } else if (esRiesgo) {
                const codigo = valor;
                const descripcion = opciones.find(item => item.Codigo === codigo)?.Descripcion || '';
                const codigosActuales = Array.isArray(this.filtros.codigos) ? this.filtros.codigos : [];
                if (!codigosActuales.includes(codigo)) {
                    codigosActuales.push(codigo);
                }
                this.filtros.codigos = [...new Set(codigosActuales)];
                this.filtros.codigo = this.filtros.codigos.join(',');
                this.filtros.descripcion = '';
                this.seleccion.codigo = this.filtros.codigos[0] || null;
                this.seleccion.descripcion = descripcion || null;
                this.chipsCodigosAbiertos = true;
            } else {
                const codigo = valor;
                const descripcion = codigo ? (opciones.find(item => item.Codigo === codigo)?.Descripcion || '') : '';

                this.filtros.codigos = codigo ? [codigo] : [];
                this.filtros.codigo = codigo ? `${codigo}|${descripcion}` : '';
                this.filtros.descripcion = descripcion;
                this.seleccion.codigo = codigo || null;
                this.seleccion.descripcion = descripcion || null;
            }
            
            if (select) {
                select.value = '';
            }

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            if (esRiesgo) {
                const omitirFiltroCodigo = valor === '__TODOS__';
                this.cargarRiesgo(false, omitirFiltroCodigo);
                return;
            }
            this.aplicarFiltros();
        },

        limpiarDrilldown(){
            this.filtros.codigos = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            this.chipsCodigosAbiertos = false;
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
        },

        async limpiarCodigosTM() {
            this.limpiarDrilldown();
            if (!this.vistaActiva) return;

            this.mensajeVista = '';
            if (this.vistaActiva === 'riesgo') {
                this.filtros.codigos = [];
                this.filtros.codigo = '';
                this.filtros.descripcion = '';
                this.seleccion.codigo = null;
                this.seleccion.descripcion = null;
                this.chipsCodigosAbiertos = false;
                await this.cargarRiesgo(false);
                return;
            }

            await this.aplicarFiltros();
        },

        async limpiarRiesgo() {
            this.limpiarFiltros({ resetDrilldown: true });
        },

        // Limpia filtros y opcionales dependientes sin perder el contexto del menú.
        async limpiarFiltros() {
            this.filtros.fechaIni = '';
            this.filtros.fechaFin = '';
            this.filtros.planta = '';
            this.filtros.equipo = '';
            this.filtros.programado = '';
            this.filtros.asignacion = '';
            this.seleccion.planta = null;
            this.seleccion.equipo = null;

            this.limpiarDrilldown();
            this.filtros.codigosRiesgo = [];

            this.filtros.pesoHoras = 0.5;
            this.filtros.pesoEventos = 0.5;
            this.actualizarPesoEventos();

            if (this.modalExportar?.comunes) {
                this.modalExportar.comunes.fechaIni = '';
                this.modalExportar.comunes.fechaFin = '';
            }

            if (this.modalExportarReporte?.comunes) {
                this.modalExportarReporte.comunes.fechaIni = '';
                this.modalExportarReporte.comunes.fechaFin = '';
            }

            if (this.modalExportar?.secciones?.riesgo?.filtros){
                this.modalExportar.secciones.riesgo.filtros.codigos = [];
                this.modalExportar.secciones.riesgo.filtros.codigo = '';
            }
            if(this.modalExportar?.secciones?.estadisticas?.filtros){
                this.modalExportar.secciones.estadisticas.filtros.codigos = [];
                this.modalExportar.secciones.estadisticas.filtros.codigo = '';
            }
            if(this.modalExportar?.secciones?.tendencia?.filtros){
                this.modalExportar.secciones.tendencia.filtros.codigos = [];
                this.modalExportar.secciones.tendencia.filtros.codigo = '';
            }

            if (this.modalExportarReporte?.secciones?.riesgo?.filtros) {
                this.modalExportarReporte.secciones.riesgo.filtros.codigos = [];
                this.modalExportarReporte.secciones.riesgo.filtros.codigo = '';
            }
            if (this.modalExportarReporte?.secciones?.tendencia?.filtros) {
                this.modalExportarReporte.secciones.tendencia.filtros.codigos = [];
                this.modalExportarReporte.secciones.tendencia.filtros.codigo = '';
            }
            if (this.modalExportarReporte?.secciones?.estadisticas?.filtros) {
                this.modalExportarReporte.secciones.estadisticas.filtros.codigos = [];
                this.modalExportarReporte.secciones.estadisticas.filtros.codigo = '';
            }

            this.datosRiesgo = [];
            this.datosEstadisticas = { downtime: { bins: [] }, uptime: { bins: [] } };

            if (this.charts.riesgo) {
                this.charts.riesgo.destroy();
                this.charts.riesgo = null;
            }
            this.disposeTendenciaAmcharts();
            if (this.charts.uptimeVsDowntime) {
                this.charts.uptimeVsDowntime.destroy();
                this.charts.uptimeVsDowntime = null;
            }
            if (this.charts.histDt) {
                this.charts.histDt.destroy();
                this.charts.histDt = null;
            }
            if (this.charts.histUt) {
                this.charts.histUt.destroy();
                this.charts.histUt = null;
            }

            if (this.vistaActiva) {
                this.mensajeVista = this.obtenerMensajeFiltrosRequeridos(this.vistaActiva);
            }

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
        },

        // Vuelve al menú principal y deja la pantalla en estado inicial.
        async volverAlMenu() {
            this.vistaActiva = null;
            this.paso = 0;
            this.mensajeVista = '';
            this.limpiarFiltros();
            this.limpiarDrilldown();
        },

                /* == Utilidades de pesos y recálculo ==
                     Mantiene los pesos normalizados para que siempre sumen 1. */
        normalizarPeso(valor) {
            const numero = Number(valor);
            if (!Number.isFinite(numero)) return 0;
            if (numero < 0) return 0;
            if (numero > 1) return 1;
            return Number(numero.toFixed(2));
        },

        // Ajusta el peso de eventos cuando cambia el de horas.
        actualizarPesoEventos() {
            this.filtros.pesoHoras = this.normalizarPeso(this.filtros.pesoHoras);
            this.filtros.pesoEventos = Number((1 - this.filtros.pesoHoras).toFixed(2));
        },

        // Ajusta el peso de horas cuando cambia el de eventos.
        actualizarPesoHoras() {
            this.filtros.pesoEventos = this.normalizarPeso(this.filtros.pesoEventos);
            this.filtros.pesoHoras = Number((1 - this.filtros.pesoEventos).toFixed(2));
        },

        // Recalcula la vista de ponderación cuando cambian los pesos.
        async aplicarPesos() {
            this.actualizarPesoEventos();

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();

            if (this.vistaActiva === 'ponderacion') {
                await this.cargarPonderacion();
            }
        },

        // Espera al siguiente render para que el DOM quede listo.
        async esperarRender() {
            await this.$nextTick();
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
        },

        async esperarLiberacionRootTendencia(contenedor, maxIntentos = 12) {
            for (let intento = 0; intento < maxIntentos; intento++) {
                if (!Array.isArray(am5?.registry?.rootElements)) {
                    return true;
                }

                const host = this.tendenciaAmchartsHostEl instanceof Element
                    ? this.tendenciaAmchartsHostEl
                    : contenedor?.querySelector?.('.tendencia-amcharts-host');

                const rootsDelContenedor = am5.registry.rootElements.filter(
                    (rootExistente) => {
                        const dom = rootExistente?.dom;
                        return dom === contenedor || (host instanceof Element && dom === host);
                    }
                );

                if (rootsDelContenedor.length === 0) {
                    return true;
                }

                for (const rootExistente of rootsDelContenedor) {
                    try {
                        const estaVivo = typeof rootExistente?.isDisposed === 'function'
                            ? !rootExistente.isDisposed()
                            : !rootExistente?._disposed;
                        if (estaVivo) {
                            rootExistente.dispose();
                        }
                    } catch (err) {
                        console.warn('No se pudo liberar root pendiente de tendencia:', err);
                    }
                }

                await new Promise(requestAnimationFrame);
            }

            return false;
        },

        // Espera a que el canvas exista y tenga tamaño real antes de dibujar.
        async esperarCanvasListo(id) {
            for (let intento = 0; intento < 30; intento++) {
                const canvas = document.getElementById(id);
                const rect = canvas ? canvas.getBoundingClientRect() : null;
                if (canvas && rect && rect.width > 0 && rect.height > 0) {
                    return canvas;
                }
                await new Promise(requestAnimationFrame);
            }
            return document.getElementById(id);
        },

        // Obtiene el contexto 2D del canvas para pasarlo a Chart.js.
        getCanvasContext(id) {
            const canvas = document.getElementById(id);
            return canvas ? canvas.getContext('2d') : null;
        },

        descargarGraficoConTitulo(grafico, nombreArchivo, titulo) {
            if (!grafico || !grafico.canvas) return;

            const ancho = grafico.canvas.width;
            const alto = grafico.canvas.height;
            const lienzo = document.createElement('canvas');
            const contexto = lienzo.getContext('2d');
            if (!contexto) return;

            const margen = 32;
            const fuenteTitulo = '700 22px Arial, sans-serif';
            const alturaLinea = 28;
            const anchoMaximo = Math.max(200, ancho - (margen * 2));

            contexto.font = fuenteTitulo;
            const palabras = String(titulo || '').split(/\s+/).filter(Boolean);
            const lineas = [];
            let lineaActual = '';

            for (const palabra of palabras) {
                const prueba = lineaActual ? `${lineaActual} ${palabra}` : palabra;
                if (contexto.measureText(prueba).width > anchoMaximo && lineaActual) {
                    lineas.push(lineaActual);
                    lineaActual = palabra;
                } else {
                    lineaActual = prueba;
                }
            }

            if (lineaActual) {
                lineas.push(lineaActual);
            }

            const altoTitulo = Math.max(64, (lineas.length * alturaLinea) + margen);

            lienzo.width = ancho;
            lienzo.height = alto + altoTitulo;

            contexto.fillStyle = '#ffffff';
            contexto.fillRect(0, 0, lienzo.width, lienzo.height);

            contexto.fillStyle = '#111827';
            contexto.font = fuenteTitulo;
            contexto.textAlign = 'center';
            contexto.textBaseline = 'top';

            let y = 18;
            for (const linea of lineas) {
                contexto.fillText(linea, ancho / 2, y);
                y += alturaLinea;
            }

            contexto.drawImage(grafico.canvas, 0, altoTitulo, ancho, alto);

            const enlace = document.createElement('a');
            enlace.href = lienzo.toDataURL('image/png');
            enlace.download = nombreArchivo;
            enlace.click();
        },

        disposeTendenciaAmcharts() {
            if (this.tendenciaAmchartsExporting && typeof this.tendenciaAmchartsExporting.dispose === 'function') {
                try {
                    this.tendenciaAmchartsExporting.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar exporting de tendencia:', err);
                }
            }
            this.tendenciaAmchartsExporting = null;

            if (this.tendenciaAmchartsRoot) {
                try {
                    this.tendenciaAmchartsRoot.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar root de tendencia:', err);
                }
            }
            this.tendenciaAmchartsRoot = null;
            this.tendenciaAmchartsChart = null;
            this.tendenciaAmchartsXAxis = null;
            this.tendenciaAmchartsYAxis = null;
            this.tendenciaAmchartsLegend = null;
            this.tendenciaAmchartsHostEl = null;

            if (this.tendenciaTotalAmchartsExporting && typeof this.tendenciaTotalAmchartsExporting.dispose === 'function') {
                try {
                    this.tendenciaTotalAmchartsExporting.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar exporting de tendencia total:', err);
                }
            }
            this.tendenciaTotalAmchartsExporting = null;

            if (this.tendenciaTotalAmchartsRoot) {
                try {
                    this.tendenciaTotalAmchartsRoot.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar root de tendencia total:', err);
                }
            }
            this.tendenciaTotalAmchartsRoot = null;
            this.tendenciaTotalAmchartsChart = null;
            this.tendenciaTotalAmchartsXAxis = null;
            this.tendenciaTotalAmchartsYAxis = null;
            this.tendenciaTotalAmchartsHostEl = null;

            const periodosTendencia = ['mes', 'semana', 'dia', 'donut'];
            for (const periodo of periodosTendencia) {
                const estado = this.tendenciaPeriodoAmcharts?.[periodo];
                if (estado?.exporting && typeof estado.exporting.dispose === 'function') {
                    try {
                        estado.exporting.dispose();
                    } catch (err) {
                        console.warn('No se pudo liberar exporting de tendencia agrupada:', err);
                    }
                }
                if (estado?.root) {
                    try {
                        estado.root.dispose();
                    } catch (err) {
                        console.warn('No se pudo liberar root de tendencia agrupada:', err);
                    }
                }
                if (estado?.hostEl) {
                    estado.hostEl.innerHTML = '';
                }
                this.tendenciaPeriodoAmcharts[periodo] = null;
            }

            const contenedor = document.getElementById('chart-tendencia');
            if (contenedor && Array.isArray(am5?.registry?.rootElements)) {
                const roots = [...am5.registry.rootElements];
                for (const rootExistente of roots) {
                    if (rootExistente?.dom === contenedor) {
                        try {
                            rootExistente.dispose();
                        } catch (err) {
                            console.warn('No se pudo liberar root registrado de tendencia:', err);
                        }
                    }
                }
            }

            this.charts.tendencia = null;

            if (contenedor) {
                contenedor.innerHTML = '';
            }

            const contenedorTotal = document.getElementById('chart-tendencia-total');
            if (contenedorTotal && Array.isArray(am5?.registry?.rootElements)) {
                const roots = [...am5.registry.rootElements];
                for (const rootExistente of roots) {
                    if (rootExistente?.dom === contenedorTotal) {
                        try {
                            rootExistente.dispose();
                        } catch (err) {
                            console.warn('No se pudo liberar root registrado de tendencia total:', err);
                        }
                    }
                }
            }

            if (contenedorTotal) {
                contenedorTotal.innerHTML = '';
            }

            ['chart-tendencia-mes', 'chart-tendencia-semana', 'chart-tendencia-dia', 'chart-tendencia-donut'].forEach((id) => {
                const nodo = document.getElementById(id);
                if (nodo) nodo.innerHTML = '';
            });
        },

        obtenerHostTendencia(contenedor) {
            if (!(contenedor instanceof Element)) {
                return null;
            }

            const hostActual = this.tendenciaAmchartsHostEl;
            if (hostActual instanceof Element && hostActual.parentElement === contenedor) {
                return hostActual;
            }

            let host = contenedor.querySelector('.tendencia-amcharts-host');
            if (!(host instanceof HTMLElement)) {
                host = document.createElement('div');
                host.className = 'tendencia-amcharts-host';
                host.style.width = '100%';
                host.style.height = '100%';
                host.style.minHeight = '100%';
                contenedor.innerHTML = '';
                contenedor.appendChild(host);
            }

            this.tendenciaAmchartsHostEl = host;
            return host;
        },

        recrearHostTendencia(contenedor) {
            if (!(contenedor instanceof Element)) {
                return null;
            }

            const anterior = this.tendenciaAmchartsHostEl;
            if (anterior instanceof Element && anterior.parentElement === contenedor) {
                anterior.remove();
            }

            this.tendenciaAmchartsHostEl = null;
            return this.obtenerHostTendencia(contenedor);
        },

        obtenerHostTendenciaTotal(contenedor) {
            if (!(contenedor instanceof Element)) {
                return null;
            }

            const hostActual = this.tendenciaTotalAmchartsHostEl;
            if (hostActual instanceof Element && hostActual.parentElement === contenedor) {
                return hostActual;
            }

            let host = contenedor.querySelector('.tendencia-amcharts-host-total');
            if (!(host instanceof HTMLElement)) {
                host = document.createElement('div');
                host.className = 'tendencia-amcharts-host-total';
                host.style.width = '100%';
                host.style.height = '100%';
                host.style.minHeight = '100%';
                contenedor.innerHTML = '';
                contenedor.appendChild(host);
            }

            this.tendenciaTotalAmchartsHostEl = host;
            return host;
        },

        obtenerHostTendenciaPeriodo(contenedor, periodo) {
            if (!(contenedor instanceof Element)) {
                return null;
            }

            const claseHost = `tendencia-amcharts-host-${periodo}`;
            let host = contenedor.querySelector(`.${claseHost}`);
            if (!(host instanceof HTMLElement)) {
                host = document.createElement('div');
                host.className = claseHost;
                host.style.width = '100%';
                host.style.height = '100%';
                host.style.minHeight = '100%';
                contenedor.innerHTML = '';
                contenedor.appendChild(host);
            }

            return host;
        },

        disposeTendenciaPeriodo(periodo) {
            const estado = this.tendenciaPeriodoAmcharts?.[periodo];
            if (!estado) return;

            if (estado.exporting && typeof estado.exporting.dispose === 'function') {
                try {
                    estado.exporting.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar exporting de tendencia agrupada:', err);
                }
            }

            if (estado.root && typeof estado.root.dispose === 'function') {
                try {
                    estado.root.dispose();
                } catch (err) {
                    console.warn('No se pudo liberar root de tendencia agrupada:', err);
                }
            }

            if (estado.hostEl) {
                estado.hostEl.innerHTML = '';
            }

            this.tendenciaPeriodoAmcharts[periodo] = null;
        },

        recrearHostTendenciaTotal(contenedor) {
            if (!(contenedor instanceof Element)) {
                return null;
            }

            const anterior = this.tendenciaTotalAmchartsHostEl;
            if (anterior instanceof Element && anterior.parentElement === contenedor) {
                anterior.remove();
            }

            this.tendenciaTotalAmchartsHostEl = null;
            return this.obtenerHostTendenciaTotal(contenedor);
        },

        ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, totalSeries = 0) {
            if (!chart || !legend || !legendGridLayout) return;

            const anchoChart = Number(chart.width?.() || chart.plotContainer?.width?.() || 0);
            let maxColumns = 4;

            if (anchoChart <= 560) {
                maxColumns = 1;
            } else if (anchoChart <= 760) {
                maxColumns = 2;
            } else if (anchoChart <= 980) {
                maxColumns = 3;
            }

            legendGridLayout.set('maxColumns', maxColumns);

            const cantidad = Math.max(1, Number(totalSeries || 0));
            const filas = Math.max(1, Math.ceil(cantidad / maxColumns));
            const altoCalculado = Math.max(24, Math.min(52, (filas * 14) + 4));
            legend.set('height', altoCalculado);
        },

        asegurarRootTendencia(contenedor) {
            if (!(contenedor instanceof Element)) {
                throw new Error('Contenedor de tendencia inválido.');
            }

            let host = this.obtenerHostTendencia(contenedor);
            if (!(host instanceof Element)) {
                throw new Error('Host de tendencia inválido.');
            }

            const rootVivo = (rootRef) => {
                if (!rootRef || !rootRef.dom) return false;
                if (typeof rootRef.isDisposed === 'function') return !rootRef.isDisposed();
                return !rootRef._disposed;
            };

            const rootActual = this.tendenciaAmchartsRoot;
            const mismoContenedor = rootVivo(rootActual) && rootActual.dom === host;

            if (mismoContenedor && this.tendenciaAmchartsChart && this.tendenciaAmchartsXAxis && this.tendenciaAmchartsYAxis && this.tendenciaAmchartsLegend) {
                return {
                    root: this.tendenciaAmchartsRoot,
                    chart: this.tendenciaAmchartsChart,
                    xAxis: this.tendenciaAmchartsXAxis,
                    yAxis: this.tendenciaAmchartsYAxis,
                    legend: this.tendenciaAmchartsLegend,
                };
            }

            let root = null;
            if (Array.isArray(am5?.registry?.rootElements)) {
                const rootsDelContenedor = am5.registry.rootElements.filter(
                    (rootExistente) => rootExistente?.dom === host
                );

                root = rootsDelContenedor.find((rootExistente) => rootVivo(rootExistente)) || null;

                // Hay root registrado en el mismo nodo, pero aun no se libera completamente.
                // En este estado NO se puede crear otro Root.new en este tick.
                if (!root && rootsDelContenedor.length > 0) {
                    const todosLiberados = rootsDelContenedor.every((rootExistente) => !rootVivo(rootExistente));
                    if (todosLiberados) {
                        host = this.recrearHostTendencia(contenedor);
                    } else {
                        throw new Error('Root de tendencia en limpieza.');
                    }
                }
            }

            if (!(host instanceof Element)) {
                throw new Error('Host de tendencia no disponible.');
            }

            if (!root) {
                try {
                    root = am5.Root.new(host);
                } catch (err) {
                    const mensaje = String(err?.message || err || '');
                    if (mensaje.includes('multiple Roots') && Array.isArray(am5?.registry?.rootElements)) {
                        const rootRegistrado = am5.registry.rootElements.find(
                            (rootExistente) => rootExistente?.dom === host
                        ) || null;
                        if (rootRegistrado && rootVivo(rootRegistrado)) {
                            root = rootRegistrado;
                        } else {
                            throw new Error('Root de tendencia en limpieza.');
                        }
                    } else {
                        throw err;
                    }
                }
            }

            if (!rootVivo(root)) {
                throw new Error('Root de tendencia no disponible o ya liberado.');
            }

            // Regenera la estructura interna del chart dentro del mismo root.
            root.container.children.clear();
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: true,
                panY: false,
                wheelX: 'panX',
                wheelY: 'zoomX',
                pinchZoomX: true,
                wheelZoomPositionX: 0.5,
            }));
            chart.autoLayout = true;

            const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 70 });
            xRenderer.labels.template.setAll({
                rotation: 0,
                centerY: am5.p50,
                centerX: am5.p50,
                paddingTop: 6,
                fontSize: 10,
            });

            const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                baseInterval: { timeUnit: 'day', count: 1 },
                groupData: true,
                groupCount: 80,
                groupIntervals: [
                    { timeUnit: 'day', count: 1 },
                    { timeUnit: 'week', count: 1 },
                    { timeUnit: 'month', count: 1 },
                ],
                renderer: xRenderer,
                tooltip: am5.Tooltip.new(root, {}),
            }));
            xAxis.get('dateFormats')['day'] = 'dd/MM';
            xAxis.get('dateFormats')['week'] = "'Sem' ww";
            xAxis.get('dateFormats')['month'] = 'MMM yyyy';

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                extraMin: 0.04,
                extraMax: 0.1,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            yAxis.get('renderer').labels.template.setAll({
                fontSize: 10,
            });
            this.agregarTituloEje(xAxis, root, 'Fecha', 'x');
            this.agregarTituloEje(yAxis, root, 'Horas', 'y');

            const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                width: am5.percent(100),
                layout: root.verticalLayout,
                paddingBottom: 2,
            }));

            const legendGridLayout = am5.GridLayout.new(root, {
                maxColumns: 4,
                fixedWidthGrid: true,
            });

            const legend = legendHost.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
                height: 44,
                layout: legendGridLayout,
                verticalScrollbar: am5.Scrollbar.new(root, {
                    orientation: 'vertical',
                }),
            }));

            legend.valueLabels.template.set('forceHidden', true);
            legend.markers.template.setAll({
                width: 6,
                height: 6,
                centerY: am5.p50,
            });
            legend.labels.template.setAll({
                fontSize: 11,
                fontWeight: '500',
            });
            legend.itemContainers.template.setAll({
                paddingTop: 1,
                paddingBottom: 1,
                paddingLeft: 4,
                paddingRight: 4,
                marginRight: 4,
                marginBottom: 2,
                interactive: true,
                cursorOverStyle: 'pointer',
                clickTarget: 'itemContainer',
            });
            const setupItemLegendPrevio = legend.itemContainers.template.setup;
            legend.itemContainers.template.setup = (item) => {
                if (typeof setupItemLegendPrevio === 'function') {
                    setupItemLegendPrevio(item);
                }

                item.events.on('dataitemchanged', () => {
                    const dataItem = item.dataItem;
                    const series = dataItem?.dataContext;
                    const color = series?.get?.('stroke');
                    if (!color) return;

                    item.set('background', am5.RoundedRectangle.new(root, {
                        fill: color,
                        fillOpacity: 0.14,
                        stroke: color,
                        strokeOpacity: 0.95,
                        cornerRadiusTL: 10,
                        cornerRadiusTR: 10,
                        cornerRadiusBL: 10,
                        cornerRadiusBR: 10,
                    }));

                    const label = dataItem.get('label');
                    if (label) {
                        label.setAll({ fill: color });
                    }
                });
            };

            chart.events.on('boundschanged', () => {
                this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, legend.dataItems.length);
            });
            this.ajustarLegendTendenciaResponsive(chart, legend, legendGridLayout, legend.dataItems.length);

            chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
            chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

            this.tendenciaAmchartsRoot = root;
            this.tendenciaAmchartsChart = chart;
            this.tendenciaAmchartsXAxis = xAxis;
            this.tendenciaAmchartsYAxis = yAxis;
            this.tendenciaAmchartsLegend = legend;
            this.tendenciaAmchartsExporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: 'grafico_tendencia',
                pngOptions: { quality: 1 },
            });

            return { root, chart, xAxis, yAxis, legend };
        },

        asegurarRootTendenciaTotal(contenedor) {
            if (!(contenedor instanceof Element)) {
                throw new Error('Contenedor de tendencia total inválido.');
            }

            let host = this.obtenerHostTendenciaTotal(contenedor);
            if (!(host instanceof Element)) {
                throw new Error('Host de tendencia total inválido.');
            }

            const rootVivo = (rootRef) => {
                if (!rootRef || !rootRef.dom) return false;
                if (typeof rootRef.isDisposed === 'function') return !rootRef.isDisposed();
                return !rootRef._disposed;
            };

            const rootActual = this.tendenciaTotalAmchartsRoot;
            const mismoContenedor = rootVivo(rootActual) && rootActual.dom === host;

            if (mismoContenedor && this.tendenciaTotalAmchartsChart && this.tendenciaTotalAmchartsXAxis && this.tendenciaTotalAmchartsYAxis) {
                return {
                    root: this.tendenciaTotalAmchartsRoot,
                    chart: this.tendenciaTotalAmchartsChart,
                    xAxis: this.tendenciaTotalAmchartsXAxis,
                    yAxis: this.tendenciaTotalAmchartsYAxis,
                };
            }

            let root = null;
            if (Array.isArray(am5?.registry?.rootElements)) {
                const rootsDelContenedor = am5.registry.rootElements.filter(
                    (rootExistente) => rootExistente?.dom === host
                );

                root = rootsDelContenedor.find((rootExistente) => rootVivo(rootExistente)) || null;

                if (!root && rootsDelContenedor.length > 0) {
                    const todosLiberados = rootsDelContenedor.every((rootExistente) => !rootVivo(rootExistente));
                    if (todosLiberados) {
                        host = this.recrearHostTendenciaTotal(contenedor);
                    } else {
                        throw new Error('Root de tendencia total en limpieza.');
                    }
                }
            }

            if (!(host instanceof Element)) {
                throw new Error('Host de tendencia total no disponible.');
            }

            if (!root) {
                root = am5.Root.new(host);
            }

            if (!rootVivo(root)) {
                throw new Error('Root de tendencia total no disponible o ya liberado.');
            }

            root.container.children.clear();
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: true,
                panY: false,
                wheelX: 'panX',
                wheelY: 'zoomX',
                pinchZoomX: true,
                wheelZoomPositionX: 0.5,
            }));
            chart.autoLayout = true;

            const xRenderer = am5xy.AxisRendererX.new(root, { minGridDistance: 70 });
            xRenderer.labels.template.setAll({
                rotation: 0,
                centerY: am5.p50,
                centerX: am5.p50,
                paddingTop: 6,
                fontSize: 10,
            });

            const xAxis = chart.xAxes.push(am5xy.DateAxis.new(root, {
                baseInterval: { timeUnit: 'day', count: 1 },
                groupData: true,
                groupCount: 80,
                groupIntervals: [
                    { timeUnit: 'day', count: 1 },
                    { timeUnit: 'week', count: 1 },
                    { timeUnit: 'month', count: 1 },
                ],
                renderer: xRenderer,
                tooltip: am5.Tooltip.new(root, {}),
            }));
            xAxis.get('dateFormats')['day'] = 'dd/MM';
            xAxis.get('dateFormats')['week'] = "'Sem' ww";
            xAxis.get('dateFormats')['month'] = 'MMM yyyy';

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                extraMin: 0.04,
                extraMax: 0.1,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            yAxis.get('renderer').labels.template.setAll({
                fontSize: 10,
            });
            this.agregarTituloEje(xAxis, root, 'Fecha', 'x');
            this.agregarTituloEje(yAxis, root, 'Horas', 'y');

            chart.set('cursor', am5xy.XYCursor.new(root, { behavior: 'zoomX' }));
            chart.set('scrollbarX', am5.Scrollbar.new(root, { orientation: 'horizontal' }));

            this.tendenciaTotalAmchartsRoot = root;
            this.tendenciaTotalAmchartsChart = chart;
            this.tendenciaTotalAmchartsXAxis = xAxis;
            this.tendenciaTotalAmchartsYAxis = yAxis;
            this.tendenciaTotalAmchartsExporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: 'grafico_tendencia_total',
                pngOptions: { quality: 1 },
            });

            return { root, chart, xAxis, yAxis };
        },

        descargarDataUriConTitulo(dataUri, nombreArchivo, titulo) {
            if (!dataUri) return;

            const imagen = new Image();
            imagen.onload = () => {
                const ancho = imagen.width;
                const alto = imagen.height;
                const lienzo = document.createElement('canvas');
                const contexto = lienzo.getContext('2d');
                if (!contexto) return;

                const margen = 32;
                const fuenteTitulo = '700 22px Arial, sans-serif';
                const alturaLinea = 28;
                const anchoMaximo = Math.max(200, ancho - (margen * 2));

                contexto.font = fuenteTitulo;
                const palabras = String(titulo || '').split(/\s+/).filter(Boolean);
                const lineas = [];
                let lineaActual = '';

                for (const palabra of palabras) {
                    const prueba = lineaActual ? `${lineaActual} ${palabra}` : palabra;
                    if (contexto.measureText(prueba).width > anchoMaximo && lineaActual) {
                        lineas.push(lineaActual);
                        lineaActual = palabra;
                    } else {
                        lineaActual = prueba;
                    }
                }

                if (lineaActual) {
                    lineas.push(lineaActual);
                }

                const altoTitulo = Math.max(64, (lineas.length * alturaLinea) + margen);
                lienzo.width = ancho;
                lienzo.height = alto + altoTitulo;

                contexto.fillStyle = '#ffffff';
                contexto.fillRect(0, 0, lienzo.width, lienzo.height);

                contexto.fillStyle = '#111827';
                contexto.font = fuenteTitulo;
                contexto.textAlign = 'center';
                contexto.textBaseline = 'top';

                let y = 18;
                for (const linea of lineas) {
                    contexto.fillText(linea, ancho / 2, y);
                    y += alturaLinea;
                }

                contexto.drawImage(imagen, 0, altoTitulo, ancho, alto);

                const enlace = document.createElement('a');
                enlace.href = lienzo.toDataURL('image/png');
                enlace.download = nombreArchivo;
                enlace.click();
            };

            imagen.src = dataUri;
        },
        

                /* == Carga de datos y gráficas ==
                     Ejecuta consultas y dibuja las vistas que ve el usuario. */
        // Paso 1: Ranking de equipos con ponderación combinada.
        // La API retorna los top 20 equipos ordenados por una métrica que combina:
        // - Duración total de downtime (Horas) con peso pesoHoras
        // - Cantidad de eventos de downtime con peso pesoEventos
        // Los pesos siempre suman 1 y se normalizan en el frontend.
        // Acepta filtros opcionales de planta y programado para análisis contextualizado.
        async cargarPonderacion() {
            if (!this.filtros.fechaIni || !this.filtros.fechaFin) {
                this.mensajeVista = 'Selecciona fecha inicio y fecha fin para cargar Ponderación.';
                return;
            }

            // Construye parámetros query: fechas (requeridas), pesos (siempre presentes) y filtros opcionales.
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                pesoHoras: this.filtros.pesoHoras,
                pesoEventos: this.filtros.pesoEventos,
            });

            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);
            if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);
            try {
                const res = await fetch(`api/ponderacion.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                // Espera a que Alpine renderice el contenedor antes de crear la gráfica amCharts.
                await this.dibujarPonderacion(data);
            } catch (err) {
                console.error('Error cargando ponderación:', err);
                alert('Error al cargar datos. Revisa la consola.');
            }
        },

        getColorCodigo(codigo, activo = false) {
            const colores = [
                '#2563eb', '#f97316', '#16a34a', '#dc2626', '#7c3aed',
                '#0f766e', '#db2777', '#ca8a04', '#0891b2', '#9333ea',
            ];

            let hash = 0;
            for (let i = 0; i < codigo.length; i++) {
                hash = ((hash << 5) - hash) + codigo.charCodeAt(i);
                hash |= 0;
            }

            const color = colores[Math.abs(hash) % colores.length];
            if (activo) return color;

            const mapa = {
                '#2563eb': 'rgba(37, 99, 235, 0.82)',
                '#f97316': 'rgba(249, 115, 22, 0.82)',
                '#16a34a': 'rgba(22, 163, 74, 0.82)',
                '#dc2626': 'rgba(220, 38, 38, 0.82)',
                '#7c3aed': 'rgba(124, 58, 237, 0.82)',
                '#0f766e': 'rgba(15, 118, 110, 0.82)',
                '#db2777': 'rgba(219, 39, 119, 0.82)',
                '#ca8a04': 'rgba(202, 138, 4, 0.82)',
                '#0891b2': 'rgba(8, 145, 178, 0.82)',
                '#9333ea': 'rgba(147, 51, 234, 0.82)',
            };

            return mapa[color] || 'rgba(100, 116, 139, 0.82)';
        },

        hslAHex(h, s, l) {
            const hue = Number(h);
            const sat = Number(s) / 100;
            const lig = Number(l) / 100;

            const c = (1 - Math.abs((2 * lig) - 1)) * sat;
            const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
            const m = lig - (c / 2);

            let r = 0;
            let g = 0;
            let b = 0;

            if (hue >= 0 && hue < 60) {
                r = c;
                g = x;
                b = 0;
            } else if (hue < 120) {
                r = x;
                g = c;
                b = 0;
            } else if (hue < 180) {
                r = 0;
                g = c;
                b = x;
            } else if (hue < 240) {
                r = 0;
                g = x;
                b = c;
            } else if (hue < 300) {
                r = x;
                g = 0;
                b = c;
            } else {
                r = c;
                g = 0;
                b = x;
            }

            const aHex = (valor) => {
                const num = Math.round((valor + m) * 255);
                return num.toString(16).padStart(2, '0');
            };

            return `#${aHex(r)}${aHex(g)}${aHex(b)}`;
        },

        getColorFormatoPorIndice(indice) {
            const paso = 137.508;
            const hue = (Number(indice) * paso) % 360;
            return this.hslAHex(hue, 74, 46);
        },

        /* == Carga de opciones dependientes (select dinámicos) ==
           Estos endpoints devuelven catálogos filtrados para poblar selects del UI.
           Son consultas de bajo costo: solo COUNT DISTINCT, sin agregaciones complejas.
           Se cachean en memoria (no hay invalidación explícita) y se recargan cuando cambia planta/período.
           Protocolo: si el servidor devuelve un array vacío y el usuario espera opciones,
           mostrar mensaje 'No hay opciones disponibles para este filtro'.
        */
        async cargarOpcionesEquipos() {
            try {
                const equipoPersistido = String(this.filtros.equipo || '').trim();
                if (equipoPersistido) {
                    const listaActual = Array.isArray(this.opcionesEquipos) ? this.opcionesEquipos : [];
                    this.opcionesEquipos = [equipoPersistido, ...listaActual.filter(item => item !== equipoPersistido)];
                    this.seleccion.equipo = equipoPersistido;
                }

                const params = new URLSearchParams();
                if (this.filtros.planta) {
                    params.set('planta', this.filtros.planta);
                }
                if (this.filtros.fechaIni) params.set('fechaIni', this.filtros.fechaIni);
                if (this.filtros.fechaFin) params.set('fechaFin', this.filtros.fechaFin);
                if (this.filtros.programado) params.set('programado', this.filtros.programado);
                if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);

                const res = await fetch(`api/opciones_equipos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const lista = await res.json();
                this.opcionesEquipos = Array.isArray(lista) ? lista.filter(Boolean) : [];

                const current = this.filtros.equipo || '';
                if (current) {
                    if (this.opcionesEquipos.includes(current)) {
                        this.seleccion.equipo = current;
                    } else {
                        // Si el backend no devuelve el valor persistido, lo preservamos en el select.
                        this.opcionesEquipos = [current, ...this.opcionesEquipos.filter(item => item !== current)];
                        this.seleccion.equipo = current;
                    }
                } else {
                    this.seleccion.equipo = null;
                }

                await this.esperarRender();
                const selectEquipo = document.getElementById('select-equipo');
                if (selectEquipo) {
                    selectEquipo.value = current;
                }
            } catch (err) {
                console.error('Error cargando equipos:', err);
                const current = this.filtros.equipo || '';
                if (current) {
                    this.opcionesEquipos = [current, ...(Array.isArray(this.opcionesEquipos) ? this.opcionesEquipos : []).filter(item => item !== current)];
                    this.seleccion.equipo = current;
                }

                await this.esperarRender();
                const selectEquipo = document.getElementById('select-equipo');
                if (selectEquipo) {
                    selectEquipo.value = current;
                }
            }
        },

        async cargarOpcionesAsignaciones() {
            try {
                const params = new URLSearchParams();
                if (this.filtros.planta) params.set('planta', this.filtros.planta);
                if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
                if (this.filtros.fechaIni) params.set('fechaIni', this.filtros.fechaIni);
                if (this.filtros.fechaFin) params.set('fechaFin', this.filtros.fechaFin);
                if (this.filtros.programado) params.set('programado', this.filtros.programado);

                const res = await fetch(`api/opciones_asignaciones.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const lista = await res.json();
                this.opcionesAsignaciones = Array.isArray(lista) ? lista.filter(Boolean) : [];

                if (this.filtros.asignacion && !this.opcionesAsignaciones.includes(this.filtros.asignacion)) {
                    this.filtros.asignacion = '';
                }
            } catch (err) {
                console.error('Error cargando asignaciones:', err);
                this.opcionesAsignaciones = [];
            }
        },

        async cargarOpcionesCodigos(q = '') {
            try {
                const params = new URLSearchParams();
                if (this.filtros.planta) {
                    params.set('planta', this.filtros.planta);
                }
                if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
                if (this.filtros.programado) params.set('programado', this.filtros.programado);
                if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);
                if (this.filtros.fechaIni) params.set('fechaIni', this.filtros.fechaIni);
                if (this.filtros.fechaFin) params.set('fechaFin', this.filtros.fechaFin);
                if (q) params.set('q', q);

                const res = await fetch(`api/opciones_codigos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const lista = await res.json();
                this.opcionesCodigos = this.normalizarOpcionesCodigos(lista);
            } catch (err) {
                console.error('Error cargando códigos:', err);
            }
        },

        normalizarOpcionesCodigos(lista, incluirTodos = false, etiquetaTodos = 'Todos los códigos de TM') {
            // Helper principal de catálogos TM (similares: opcionesCodigosParaSelect/opcionesCodigosParaExportacion).
            // Normaliza, elimina duplicados y agrega opción "todos" cuando aplica.
            const result = [];
            const vistos = new Set();

            if (incluirTodos) {
                result.push({ Codigo: '__TODOS__', Descripcion: etiquetaTodos });
            }

            for (const item of Array.isArray(lista) ? lista : []) {
                const codigo = String(item?.Codigo ?? '').trim();
                // Evita códigos vacíos o repetidos que confunden el selector.
                if (!codigo || vistos.has(codigo)) continue;
                vistos.add(codigo);
                result.push({
                    Codigo: codigo,
                    Descripcion: String(item?.Descripcion ?? '').trim(),
                });
            }

            return result;
        },

        opcionesCodigosParaSelect(incluirTodos = false) {
            return this.normalizarOpcionesCodigos(this.opcionesCodigos, incluirTodos);
        },

        opcionesCodigosParaExportacion(claveSeccion, incluirTodos = false) {
            const lista = this.modalExportar?.opciones?.[claveSeccion]?.codigos || [];
            return this.normalizarOpcionesCodigos(lista, incluirTodos, 'Todos los TM');
        },

        opcionesCodigosParaExportacionReporte(claveSeccion, incluirTodos = false) {
            const lista = this.modalExportarReporte?.opciones?.[claveSeccion]?.codigos || [];
            return this.normalizarOpcionesCodigos(lista, incluirTodos, 'Todos los TM');
        },

        etiquetaCodigo(codigo) {
            const opcion = this.opcionesCodigos.find(item => item.Codigo === codigo);
            if (!opcion) return codigo;
            return opcion.Descripcion ? `${opcion.Codigo} - ${opcion.Descripcion}` : opcion.Codigo;
        },

        onCambioCodigos() {
            this.filtros.codigos = Array.isArray(this.filtros.codigos) ? [...new Set(this.filtros.codigos)] : [];

            const codigoPrincipal = this.filtros.codigos.length > 0 ? this.filtros.codigos[0] : '';
            const descripcionPrincipal = codigoPrincipal
                ? (this.opcionesCodigos.find(item => item.Codigo === codigoPrincipal)?.Descripcion || '') : '';

            this.filtros.codigo = codigoPrincipal ? `${codigoPrincipal}|${descripcionPrincipal}` : '';
            this.filtros.descripcion = descripcionPrincipal;
            this.seleccion.codigo = codigoPrincipal || null;
            this.seleccion.descripcion = descripcionPrincipal || null;

            if (this.filtros.codigos.length > 0) {
                this.chipsCodigosAbiertos = true;
            }

            if (this.vistaActiva === 'riesgo') {
                this.cargarRiesgo(false);
                return;
            }

            this.aplicarFiltros();
        },

        quitarCodigoSeleccionado(codigo) {
            this.filtros.codigos = (Array.isArray(this.filtros.codigos) ? this.filtros.codigos : []).filter(item => item !== codigo);
            this.onCambioCodigos();
        },

        toggleChipsCodigos() {
            this.chipsCodigosAbiertos = !this.chipsCodigosAbiertos;
        },

        construirHorasDisponiblesPorPeriodo(periodo = 'mes') {
            const horasPorPeriodo = new Map();
            const fechaIni = String(this.filtros.fechaIni || '').trim();
            const fechaFin = String(this.filtros.fechaFin || '').trim();

            if (!fechaIni || !fechaFin) return horasPorPeriodo;

            const inicio = new Date(`${fechaIni}T00:00:00Z`);
            const fin = new Date(`${fechaFin}T00:00:00Z`);
            if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime()) || inicio > fin) {
                return horasPorPeriodo;
            }

            for (let cursor = new Date(inicio); cursor <= fin; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
                const fechaTs = cursor.getTime();
                const clavePeriodo = this.obtenerClavePeriodoTendencia(fechaTs, periodo);
                if (!clavePeriodo || !clavePeriodo.clave) continue;

                const existente = Number(horasPorPeriodo.get(clavePeriodo.clave) || 0);
                horasPorPeriodo.set(clavePeriodo.clave, existente + 24);
            }

            return horasPorPeriodo;
        },

        normalizarDatosUptimeVsDowntimePorPeriodo(datos = [], periodo = 'mes') {
            const lista = Array.isArray(datos) ? datos : [];
            const codigoActual = this.obtenerCodigoSeleccionado();
            const codigoSeleccionado = String(codigoActual.codigo || '').trim();
            const horasPorPeriodo = this.construirHorasDisponiblesPorPeriodo(periodo);

            const agregado = new Map();
            const codigos = new Set();

            for (const fila of lista) {
                const fechaTexto = String(fila?.Fecha || '').trim();
                const codigo = String(fila?.Codigo || '').trim();
                if (!fechaTexto || !codigo) continue;

                const fechaTs = new Date(`${fechaTexto}T00:00:00Z`).getTime();
                if (!Number.isFinite(fechaTs) || fechaTs <= 0) continue;

                const clavePeriodo = this.obtenerClavePeriodoTendencia(fechaTs, periodo);
                if (!clavePeriodo || !clavePeriodo.clave) continue;

                codigos.add(codigo);

                const actual = agregado.get(clavePeriodo.clave) || {
                    clave: clavePeriodo.clave,
                    etiqueta: clavePeriodo.etiqueta,
                    downtimeTotal: 0,
                    porCodigo: new Map(),
                };

                const valor = Number(fila?.TotalHoras || 0);
                actual.downtimeTotal += valor;
                actual.porCodigo.set(codigo, Number(actual.porCodigo.get(codigo) || 0) + valor);
                agregado.set(clavePeriodo.clave, actual);
            }

            const clavesPeriodo = [...new Set([
                ...horasPorPeriodo.keys(),
                ...agregado.keys(),
            ])].sort();

            return clavesPeriodo.map((clave) => {
                const base = agregado.get(clave) || {
                    clave,
                    etiqueta: clave,
                    downtimeTotal: 0,
                    porCodigo: new Map(),
                };

                const totalHorasPeriodo = Number(horasPorPeriodo.get(clave) || 0);
                const tmSeleccionado = codigoSeleccionado
                    ? Number(base.porCodigo.get(codigoSeleccionado) || 0)
                    : 0;

                let otrosTm = 0;
                for (const codigo of codigos) {
                    if (codigo === codigoSeleccionado) continue;
                    otrosTm += Number(base.porCodigo.get(codigo) || 0);
                }

                const downtimeTotal = Number(base.downtimeTotal || 0);
                const uptime = Math.max(0, totalHorasPeriodo - downtimeTotal);

                return {
                    periodo: String(base.etiqueta || clave),
                    uptime,
                    tmSeleccionado,
                    otrosTm,
                };
            });
        },

        async cambiarPeriodoUptime(periodo) {
            const periodoNormalizado = ['mes', 'semana', 'dia'].includes(periodo) ? periodo : 'mes';
            this.periodoUptime = periodoNormalizado;

            if (this.modalTendencia?.abierto && this.modalTendencia?.tipo === 'uptime' && Array.isArray(this.datosUptimeVsDowntime) && this.datosUptimeVsDowntime.length > 0) {
                await this.dibujarUptimeVsDowntime(this.datosUptimeVsDowntime, this.periodoUptime);
            }
        },

        async dibujarUptimeVsDowntime(datos, periodo = this.periodoUptime) {
            if (this.charts.uptimeVsDowntime) this.charts.uptimeVsDowntime.destroy();

            await this.esperarRender();
            const contenedor = document.getElementById('chart-uptime');
            if (!contenedor) return;
            contenedor.innerHTML = '';
            const host = document.createElement('div');
            host.className = 'grafica-amcharts';
            host.style.width = '100%';
            host.style.height = '100%';
            contenedor.appendChild(host);

            const codigoActual = this.obtenerCodigoSeleccionado();

            // Antes de dibujar, confirma que sí haya datos útiles para evitar una gráfica vacía o engañosa.
            if (!Array.isArray(datos) || datos.length === 0) {
                console.warn('No hay datos para uptime vs downtime');
                return;
            }

            const periodoNormalizado = ['mes', 'semana', 'dia'].includes(periodo) ? periodo : 'mes';
            const data = this.normalizarDatosUptimeVsDowntimePorPeriodo(datos, periodoNormalizado);
            if (!Array.isArray(data) || data.length === 0) {
                console.warn('No hay datos normalizados para uptime vs downtime');
                return;
            }

            const root = am5.Root.new(host);
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: false,
                panY: false,
                wheelX: 'none',
                wheelY: 'none',
                layout: root.verticalLayout,
            }));

            const xAxis = chart.xAxes.push(am5xy.CategoryAxis.new(root, {
                categoryField: 'periodo',
                renderer: am5xy.AxisRendererX.new(root, { minGridDistance: 40 }),
            }));
            xAxis.get('renderer').labels.template.setAll({
                rotation: -35,
                centerY: am5.p50,
                centerX: am5.p100,
                oversizedBehavior: 'truncate',
                maxWidth: 90,
            });

            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                extraMax: 0.12,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            const etiquetaPeriodo = periodoNormalizado === 'dia'
                ? 'Dia'
                : (periodoNormalizado === 'semana' ? 'Semana' : 'Mes');
            this.agregarTituloEje(xAxis, root, etiquetaPeriodo, 'x');
            this.agregarTituloEje(yAxis, root, 'Horas', 'y');

            const crearSerie = (name, field, colorHex) => {
                const color = am5.color(colorHex);
                const serie = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name,
                    xAxis,
                    yAxis,
                    stacked: true,
                    valueYField: field,
                    categoryXField: 'periodo',
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]{name}[/]\n{categoryX}: {valueY.formatNumber("#,##0.00")} h',
                    }),
                }));
                serie.columns.template.setAll({
                    fill: color,
                    stroke: color,
                    width: am5.percent(88),
                });
                return serie;
            };

            const serieUptime = crearSerie('Uptime', 'uptime', '#22c55e');
            let serieTm = null;
            if (codigoActual.codigo) {
                serieTm = crearSerie(`TM ${codigoActual.codigo}`, 'tmSeleccionado', '#f97316');
            }
            const serieOtros = crearSerie('Otros TM', 'otrosTm', '#6b7280');

            xAxis.data.setAll(data);
            serieUptime.data.setAll(data);
            if (serieTm) serieTm.data.setAll(data);
            serieOtros.data.setAll(data);

            const escalaLeyendaModal = 1.25;
            const tamanoFuenteLeyendaModal = Math.max(1, Math.round(11 * escalaLeyendaModal));
            const tamanoMarcadorLeyendaModal = Math.max(1, Math.round(10 * escalaLeyendaModal));
            const altoLeyendaModal = Math.max(28, tamanoFuenteLeyendaModal + tamanoMarcadorLeyendaModal + 8);
            const legendHost = chart.topAxesContainer.children.push(am5.Container.new(root, {
                width: am5.percent(100),
                height: altoLeyendaModal,
                layout: root.verticalLayout,
                paddingBottom: 4,
            }));
            const legend = legendHost.children.push(am5.Legend.new(root, {
                centerX: am5.p50,
                x: am5.p50,
                width: am5.percent(100),
            }));
            legend.labels.template.setAll({
                fontSize: tamanoFuenteLeyendaModal,
                fontWeight: '500',
            });
            legend.markers.template.setAll({
                width: tamanoMarcadorLeyendaModal,
                height: tamanoMarcadorLeyendaModal,
                centerY: am5.p50,
            });
            legend.markerRectangles.template.setAll({
                width: tamanoMarcadorLeyendaModal,
                height: tamanoMarcadorLeyendaModal,
            });
            legend.valueLabels.template.set('forceHidden', true);
            const legendData = [serieUptime, ...(serieTm ? [serieTm] : []), serieOtros];
            legend.data.setAll(legendData);

            const exporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: 'uptime_vs_downtime',
                pngOptions: { quality: 1 },
            });

            this.charts.uptimeVsDowntime = {
                root,
                hostEl: host,
                exporting,
                destroy() {
                    if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                    if (root && typeof root.dispose === 'function') root.dispose();
                    if (host) host.innerHTML = '';
                },
            };

            const botonDescargaUptimeVsDowntime = document.getElementById('descargar-uptime-vs-downtime');
            if (botonDescargaUptimeVsDowntime) {
                botonDescargaUptimeVsDowntime.onclick = async () => {
                    const titulo = this.tituloGrafica('tendencia', this.tituloUptimeReincidencia());
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.charts.uptimeVsDowntime.exporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, `uptime_vs_downtime_${periodoNormalizado}.png`, titulo);
                };
            }
        },

        /* == Renderizado de gráficas con amCharts 5 ==
           Cada función dibujar* es responsable de:
           1. Destruir root anterior si existe (evita memory leaks y conflictos de ciclo de vida)
           2. Esperar a que Alpine renderice el contenedor DOM
           3. Crear nuevo root amCharts sobre el contenedor limpio
           4. Configurar ejes, series, leyendas, tooltips y cursores
           5. Guardar referencias en this.charts.* para acceso posterior (exportación, destrucción)
           
           Guardrail crítico: nunca crear dos roots sobre el mismo nodo DOM sin disposed anterior.
        */

        async dibujarPonderacion(datos) {
            if (this.charts.ponderacion) this.charts.ponderacion.destroy();

            await this.esperarRender();
            const contenedor = document.getElementById('chart-ponderacion');
            if (!contenedor) return;

            const data = [...(Array.isArray(datos) ? datos : [])]
                .sort((a, b) => Number(b?.Ponderacion || 0) - Number(a?.Ponderacion || 0))
                .slice(0, 20)
                .map((d) => ({
                    equipoEtiqueta: `${d.Planta} - ${d.Mini || ''} - ${d.Equipo}`,
                    ponderacion: Number(d.Ponderacion || 0),
                    Planta: d.Planta || '',
                    Equipo: d.Equipo || '',
                }));

            const alturaGrafica = Math.max(520, (data.length * 22) + 140);
            contenedor.style.setProperty('height', `${alturaGrafica}px`, 'important');
            contenedor.style.setProperty('min-height', `${alturaGrafica}px`, 'important');
            contenedor.style.setProperty('max-height', 'none', 'important');

            contenedor.innerHTML = '';
            const host = document.createElement('div');
            host.style.width = '100%';
            host.style.height = '100%';
            contenedor.appendChild(host);

            const root = am5.Root.new(host);
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: false,
                panY: true,
                wheelY: 'none',
                wheelX: 'none',
                layout: root.verticalLayout,
            }));

            const yRenderer = am5xy.AxisRendererY.new(root, {
                minGridDistance: 10,
            });
            const yAxis = chart.yAxes.push(am5xy.CategoryAxis.new(root, {
                categoryField: 'equipoEtiqueta',
                renderer: yRenderer,
            }));
            yAxis.get('renderer').set('inversed', true);
            yRenderer.labels.template.setAll({
                fontSize: 9,
                oversizedBehavior: 'truncate',
                maxWidth: 380,
            });

            const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                renderer: am5xy.AxisRendererX.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Ponderacion', 'x');
            this.agregarTituloEje(yAxis, root, 'Equipo', 'y');

            const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                name: 'Ponderación',
                xAxis,
                yAxis,
                valueXField: 'ponderacion',
                categoryYField: 'equipoEtiqueta',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]{categoryY}[/]\nPonderación: {valueX.formatNumber("#,##0.00")}',
                }),
            }));

            const colorBarra = am5.color(0xf08080);
            series.columns.template.setAll({
                fill: colorBarra,
                stroke: colorBarra,
                height: am5.percent(68),
                cursorOverStyle: 'pointer',
            });

            yAxis.data.setAll(data);
            series.data.setAll(data);

            series.columns.template.events.on('click', async (ev) => {
                const dataItem = ev?.target?.dataItem;
                const equipo = dataItem?.dataContext;
                if (!equipo) return;
                this.filtros.planta = equipo.Planta || '';
                this.filtros.equipo = equipo.Equipo || '';
                // Evita arrastrar codigos TM de otra vista que vacien la consulta de riesgo.
                this.filtros.codigos = [];
                this.filtros.codigosRiesgo = [];
                this.seleccion.planta = equipo.Planta || null;
                this.seleccion.equipo = equipo.Equipo || null;
                this.seleccion.codigo = null;
                this.seleccion.descripcion = null;
                this.sincronizarCodigoSeleccionado('', '');
                await this.cargarOpcionesCodigos();
                this.seleccionarVista('riesgo');
            });

            const exporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: 'grafico_ponderacion',
                pngOptions: { quality: 1 },
            });

            this.charts.ponderacion = {
                root,
                hostEl: host,
                exporting,
                destroy() {
                    if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                    if (root && typeof root.dispose === 'function') root.dispose();
                    if (host) host.innerHTML = '';
                },
            };

            const botonDescarga = document.getElementById("descargar-ponderacion");
            if(botonDescarga) {
                botonDescarga.onclick = async () => {
                    const titulo = this.tituloGrafica('ponderacion', 'Top de equipos de tiempos muertos');
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.charts.ponderacion.exporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, 'grafico_ponderacion.png', titulo);
                };
            }
        },

        async irPaso(nuevoPaso) {
            this.vistaAnterior = this.vistaActiva;
            this.paso = nuevoPaso;
            this.vistaActiva = this.vistaDesdePaso(nuevoPaso);
            this.mensajeVista = '';
            await this.esperarRender();

            if (nuevoPaso === 2) {
                await this.cargarOpcionesEquipos();
            }

            await this.cargarVistaActual();
        },

        async volverA(paso) {
            await this.irPaso(paso);
        },

        // Paso 2: Dispersión de códigos de falla en plano cartesiano (Riesgo).
        // La API retorna todos los códigos TM únicos de un equipo específico, con:
        // - X: Duración total acumulada en horas (eje horizontal)
        // - Y: Cantidad de eventos/incidencias (eje vertical)
        // Cuadrante superior-derecho = máxima prioridad de atención.
        // Opcional: filtrar por código(s) específico para drilldown desde otras vistas.
        async cargarRiesgo(sincronizarDrilldown = true, omitirFiltroCodigo = false) {
            if (!this.filtros.planta || !this.filtros.equipo) {
                const sinEquiposDisponibles = !this.filtros.equipo
                    && Array.isArray(this.opcionesEquipos)
                    && this.opcionesEquipos.length === 0;

                this.mensajeVista = sinEquiposDisponibles
                    ? 'No hay equipos disponibles para los filtros seleccionados en ese rango de fechas.'
                    : 'En Riesgo debes seleccionar una planta y un equipo.';
                this.datosRiesgo = [];
                if (this.charts.riesgo) {
                    this.charts.riesgo.destroy();
                    this.charts.riesgo = null;
                }
                return;
            }

            // Construcción dinámica de parámetros: siempre fechas, luego contexto planta/equipo,
            // y opcionalmente código(s) si el usuario ha hecho drill-down desde otra vista.
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
            });
            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);
            if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);

            if (!omitirFiltroCodigo && Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                params.set('codigo', this.filtros.codigos.join(','));
            }

            try {
                const res = await fetch(`api/riesgo.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                const lista = Array.isArray(data) ? data : [];
                this.datosRiesgo = lista;
                // Reinicia paginacion de la tabla indice al refrescar datos.
                this.riesgoTablaPaginaActual = 1;
                if (this.riesgoCodigoResaltado) {
                    const codigoResaltado = this.normalizarCodigoRiesgo(this.riesgoCodigoResaltado);
                    const existeSeleccion = lista.some((fila) => this.normalizarCodigoRiesgo(fila?.Codigo || '') === codigoResaltado);
                    if (!existeSeleccion) {
                        // Evita mantener una seleccion que ya no existe con los nuevos filtros.
                        this.riesgoCodigoResaltado = '';
                    }
                }

                if (lista.length === 0) {
                    this.riesgoCodigoResaltado = '';
                    this.mensajeVista = 'No hay datos de riesgo para los filtros seleccionados.';
                    if (this.charts.riesgo) {
                        this.charts.riesgo.destroy();
                        this.charts.riesgo = null;
                    }
                    return;
                }

                this.mensajeVista = '';

                const codigosDelDrillDown = [...new Set(lista.map(fila => fila.Codigo).filter(Boolean))];

                if (sincronizarDrilldown) {
                    // Sincroniza el primer codigo para mantener continuidad entre vistas.
                    this.filtros.codigos = [...codigosDelDrillDown];
                    const primero = this.filtros.codigos[0] || '';
                    const descripcionPrincipal = primero ? (this.opcionesCodigos.find(item => item.Codigo === primero)?.Descripcion || '') : '';
                    this.filtros.codigo = primero ? `${primero}|${descripcionPrincipal}` : '';
                    this.filtros.descripcion = descripcionPrincipal;
                    this.seleccion.codigo = primero || null;
                    this.seleccion.descripcion = descripcionPrincipal || null;
                }

                // Sincroniza códigos desde drilldown: si cargarRiesgo con sincronizarDrilldown=true,
                // extrae todos los códigos únicos y los carga en el estado para vincular con otras vistas.
                await this.dibujarRiesgo(lista);
            } catch (err) {
                console.error('Error cargando riesgo:', err);
                alert('Error al cargar riesgo. Revisa la consola.');
            }
        },

        // Renderiza matriz de riesgo: puntos cartesianos (X=horas, Y=eventos) con fondo de calor gradual.
        // Cuadrantes: ej superior-derecho (alto X + alto Y) = máximo riesgo = color rojo.
        // Los números en los puntos (1,2,3...) permiten clicar para drilldown a tendencia.
        async dibujarRiesgo(datos) {
            if (this.charts.riesgo) this.charts.riesgo.destroy();

            await this.esperarRender();
            const contenedor = document.getElementById('chart-riesgo');
            if (!contenedor) return;
            contenedor.innerHTML = '';
            const host = contenedor;

            // Aplica filtro visual por codigo resaltado sin perder referencia al dataset original.
            const datosGrafica = this.obtenerDatosRiesgoParaGrafica(datos);

            const scatterData = (Array.isArray(datosGrafica) ? datosGrafica : []).map((d, indice) => {
                const indicePunto = Number(d?.__indiceOriginal || (indice + 1));
                const codigoPunto = String(d?.Codigo || '').trim();
                return {
                    x: Number(d?.TotalHoras ?? 0),
                    y: Number(d?.TotalEventos ?? 0),
                    indice: indicePunto,
                    codigo: codigoPunto,
                    tituloTooltip: `[${indicePunto}] ${codigoPunto}`,
                    descripcion: d?.Descripcion,
                };
            }).filter((punto) => Number.isFinite(punto.x) && Number.isFinite(punto.y));

            if (scatterData.length === 0) {
                this.mensajeVista = 'No hay puntos válidos para dibujar la gráfica de riesgo.';
                return;
            }

            const scatterDataEscala = (Array.isArray(datos) ? datos : []).map((fila) => ({
                x: Number(fila?.TotalHoras ?? 0),
                y: Number(fila?.TotalEventos ?? 0),
            })).filter((punto) => Number.isFinite(punto.x) && Number.isFinite(punto.y));

            // La escala de ejes se calcula con todos los datos para evitar "movimiento" de puntos filtrados.
            const maxX = (scatterDataEscala.length > 0 ? scatterDataEscala : scatterData)
                .reduce((m, p) => Math.max(m, Number(p.x || 0)), 0);
            const maxY = (scatterDataEscala.length > 0 ? scatterDataEscala : scatterData)
                .reduce((m, p) => Math.max(m, Number(p.y || 0)), 0);

            const root = am5.Root.new(host);
            root.setThemes([am5themes_Animated.new(root)]);

            const chart = root.container.children.push(am5xy.XYChart.new(root, {
                panX: true,
                panY: true,
                wheelX: 'none',
                wheelY: 'none',
            }));

            const xAxis = chart.xAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                max: Math.max(1, maxX * 1.12),
                strictMinMax: true,
                extraMax: 0.05,
                renderer: am5xy.AxisRendererX.new(root, {}),
            }));
            const yAxis = chart.yAxes.push(am5xy.ValueAxis.new(root, {
                min: 0,
                max: Math.max(1, maxY * 1.12),
                strictMinMax: true,
                extraMax: 0.05,
                renderer: am5xy.AxisRendererY.new(root, {}),
            }));
            this.agregarTituloEje(xAxis, root, 'Horas acumuladas', 'x');
            this.agregarTituloEje(yAxis, root, 'Eventos', 'y');

            this.agregarFondoCriticidadRiesgo(root, chart, 6);

            const tooltipRiesgo = am5.Tooltip.new(root, {
                pointerOrientation: 'right',
                autoTextColor: false,
                getFillFromSprite: false,
                getStrokeFromSprite: false,
                keepTargetHover: true,
                labelText: '',
            });

            const series = chart.series.push(am5xy.LineSeries.new(root, {
                name: 'TM',
                xAxis,
                yAxis,
                valueXField: 'x',
                valueYField: 'y',
                tooltip: tooltipRiesgo,
            }));

            tooltipRiesgo.label.adapters.add('text', (_text, target) => {
                const dataItem = target?.dataItem;
                const punto = dataItem?.dataContext || {};
                const indicePunto = Number(punto?.indice || 0);
                const codigo = String(punto?.codigo || '').trim();
                const descripcion = String(punto?.descripcion || '').trim();
                const horas = Number(dataItem?.get('valueX') || 0);
                const eventos = Number(dataItem?.get('valueY') || 0);

                return `[bold][${indicePunto}] ${codigo}[/]\n${descripcion}\nHoras: ${horas.toFixed(2)}\nEventos: ${eventos}`;
            });

            series.get('tooltip')?.label.setAll({
                fill: am5.color(0x111827),
                fontSize: 11,
            });
            series.get('tooltip')?.get('background')?.setAll({
                fill: am5.color(0xffffff),
                fillOpacity: 0.98,
                stroke: am5.color(0x000000),
                strokeWidth: 1,
                pointerLength: 28,
                pointerBaseWidth: 2,
            });
            series.strokes.template.setAll({
                visible: false,
                strokeOpacity: 0,
            });
            series.fills.template.setAll({
                visible: false,
                fillOpacity: 0,
            });
            series.set('minBulletDistance', 0);

            series.bullets.push((_root, _series, dataItem) => {
                const codigoPunto = String(dataItem?.dataContext?.codigo || '').trim();
                const estaResaltado = this.esCodigoRiesgoResaltado(codigoPunto);
                const marker = this.crearMarcadorRiesgo(root, dataItem?.dataContext || {}, {
                    dimension: estaResaltado ? 28 : 24,
                    radio: estaResaltado ? 11 : 10,
                    fontSize: 12,
                    interactivo: true,
                    resaltado: estaResaltado,
                    onSelect: (punto) => {
                        if (!punto?.codigo) return;
                        // Click en punto del scatter: mismo flujo que seleccionar desde la tabla indice.
                        this.seleccionarCodigoRiesgo(punto.codigo, punto.descripcion || '');
                    },
                });
                return am5.Bullet.new(root, {
                    sprite: marker,
                });
            });

            series.data.setAll(scatterData);
            chart.set('cursor', am5xy.XYCursor.new(root, {
                behavior: 'none',
            }));

            const exporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: 'grafico_riesgo',
                pngOptions: { quality: 1 },
            });

            this.charts.riesgo = {
                root,
                hostEl: host,
                exporting,
                destroy() {
                    if (exporting && typeof exporting.dispose === 'function') exporting.dispose();
                    if (root && typeof root.dispose === 'function') root.dispose();
                    if (host) host.innerHTML = '';
                },
            };

            const botonDescarga = document.getElementById('descargar-riesgo');
            if (botonDescarga) {
                botonDescarga.onclick = async () => {
                    const titulo = this.tituloGrafica('riesgo', 'Riesgo', { incluirTm: false });
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.charts.riesgo.exporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, 'grafico_riesgo.png', titulo);
                };
            }
        },

        // Paso 3: Evolución temporal de un código específico (Tendencia).
        // La API retorna series diarias de horas acumuladas por código y formato de falla.
        // El frontend recibe datos desagregados (día) y los reagrupa en cliente según el zoom:
        // - Renderizado optimizado: carga día completo, agregación visual en semana/mes
        // - Token single-flight: evita renderizar si el usuario cambia de vista mientras carga.
        // Comparar con uptime_vs_downtime.php para análisis de disponibilidad.
        async cargarTendencia() {
            const token = ++this.tendenciaRenderToken;
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Selecciona un código de TM para generar esta gráfica.';
                return;
            }

            // Parámetros: contexto (planta/equipo/código/fechas) + período fijo 'dia' para máxima granularidad.
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                // Siempre cargamos granularidad diaria para permitir zoom y re-agrupación en cliente.
                periodo: 'dia',
            });
            if (Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                params.set('codigo', this.filtros.codigos.join(','));
            } else {
                params.set('codigo', codigoActual.codigo);
                params.set('descripcion', codigoActual.descripcion);
            }
            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);
            if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);
            try {
                const res = await fetch(`api/tendencia.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.error) {
                    console.error('Error del servidor:', data.error);
                    return;
                }

                // Single-flight guard: si el usuario cambió de vista/código mientras se cargaban datos,
                // descarta el resultado. Evita renderizar datos obsoletos y conflictos de roots amCharts.
                if (token !== this.tendenciaRenderToken) {
                    return;
                }

                // Dibuja con período inicial 'mes'; el usuario puede cambiar a 'semana'/'día' con el UI.
                await this.dibujarTendenciaAgrupadaPeriodo(data, 'mes', token);
            } catch (err) {
                console.error('Error cargando tendencia:', err);
                alert('Error al cargar tendencia. Revisa la consola.');
            }
        },

        async cargarUptimeVsDowntime() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Selecciona un código de TM para generar esta gráfica.';
                return;
            }

            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
            });
            if (Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                params.set('codigo', this.filtros.codigos.join(','));
            } else {
                params.set('codigo', codigoActual.codigo);
                params.set('descripcion', codigoActual.descripcion);
            }
            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);
            if (this.filtros.asignacion) params.set('asignacion', this.filtros.asignacion);

            try {
                const res = await fetch(`api/uptime_vs_downtime.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.error) {
                    console.error('Error del servidor:', data.error);
                    return;
                }

                this.datosUptimeVsDowntime = Array.isArray(data) ? data : [];
                await this.dibujarUptimeVsDowntime(this.datosUptimeVsDowntime, this.periodoUptime);
            } catch (err) {
                console.error('Error cargando uptime vs downtime:', err);
                alert('Error al cargar uptime vs downtime. Revisa la consola.');
            }
        },

        async dibujarTendenciaTotal(datos, token = this.tendenciaRenderToken) {
            if (token !== this.tendenciaRenderToken) return;
            await this.esperarRender();
            if (token !== this.tendenciaRenderToken) return;

            const contenedor = document.getElementById('chart-tendencia-total');
            if (!contenedor) return;

            const tendenciaTotal = this.normalizarDatosTendenciaTotal(datos);
            if (!Array.isArray(tendenciaTotal.series) || tendenciaTotal.series.length === 0) {
                return;
            }

            let refs = null;
            let ultimoError = null;

            for (let intento = 0; intento < 4; intento++) {
                try {
                    refs = this.asegurarRootTendenciaTotal(contenedor);
                    break;
                } catch (err){
                    ultimoError = err;
                    await this.esperarRender();
                    if (token !== this.tendenciaRenderToken) return;
                }
            }
            if (!refs) {
                console.warn('No se pudo inicializar tendencia total:', ultimoError);
                return;
            }
            const { root, chart, xAxis, yAxis } = refs;

            while (chart.series.length > 0) {
                const serie = chart.series.getIndex(0);
                chart.series.removeValue(serie);
                serie.dispose();
            }

            const serieTotal = chart.series.push(am5xy.LineSeries.new(root, {
                name: 'total TM',
                xAxis,
                yAxis,
                valueYField: 'totalHoras',
                valueXField: 'fechaTs',
                valueYGrouped: 'sum',
                tooltip: am5.Tooltip.new(root, {
                    labelText: '[bold]Total TM[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h',
                }),
            }));

            serieTotal.strokes.template.setAll({
                strokeWidth: 3,
                strokeOpacity: 1,
            });

            serieTotal.fills.template.setAll({
                visible: false,
                fillOpacity: 0,
            });

            serieTotal.setAll({
                stroke: am5.color(0x0f766e),
                fill: am5.color(0x0f766e),
            });
            this.agregarMarcadoresLineaSerie(root, serieTotal, {
                radio: 4,
                colorFallback: am5.color(0x0f766e),
            });

            serieTotal.data.setAll(tendenciaTotal.series);
            serieTotal.appear(450);
            chart.appear(600, 100);

            const botonDescarga = document.getElementById('descargar-tendencia-total');
            if (botonDescarga) {
                botonDescarga.onclick = async () => {
                    const titulo = this.tituloGrafica('tendencia', 'Tendencia total de TM (zoom para ver mes/semana/dia)');
                    const contenedor = document.getElementById('chart-tendencia-total');
                    const host = contenedor?.querySelector?.('.tendencia-amcharts-host-total') || contenedor;
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.tendenciaTotalAmchartsExporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, 'grafico_tendencia_total.png', titulo);
                };
            }
        },

        async dibujarTendenciaAgrupadaPeriodo(datos, periodo, token = this.tendenciaRenderToken) {
            if (token !== this.tendenciaRenderToken) return;
            await this.esperarRender();
            if (token !== this.tendenciaRenderToken) return;

            const contenedor = document.getElementById(`chart-tendencia-${periodo}`);
            if (!contenedor) return;

            this.disposeTendenciaPeriodo(periodo);

            const host = this.obtenerHostTendenciaPeriodo(contenedor, periodo);
            if (!(host instanceof Element)) return;

            const root = am5.Root.new(host);
            const refs = periodo === 'mes'
                ? this.construirGraficaTendenciaModalStackedAreaAmcharts(root, host, datos, {
                    intervaloForzado: 'month',
                    escalaLeyendaInteractiva: 1.25,
                })
                : this.construirGraficaTendenciaAgrupadaAmcharts(root, host, datos, periodo);
            if (!refs) {
                root.dispose();
                return;
            }

            const exporting = am5plugins_exporting.Exporting.new(root, {
                filePrefix: `grafico_tendencia_${periodo}`,
                pngOptions: { quality: 1 },
            });

            this.tendenciaPeriodoAmcharts[periodo] = { ...refs, exporting };

            if (periodo === 'mes') {
                const botonDescargaModal = document.getElementById('descargar-tendencia-modal');
                if (botonDescargaModal) {
                    botonDescargaModal.onclick = async () => {
                        const titulo = this.tituloGrafica('tendencia', 'Tendencia por Mes');
                        const contenedorMes = document.getElementById('chart-tendencia-mes');
                        const hostMes = contenedorMes?.querySelector?.('.tendencia-amcharts-host-mes') || contenedorMes;
                        const exportingMes = this.tendenciaPeriodoAmcharts?.mes?.exporting || null;
                        const dataUri = await this.obtenerDataUriDesdeExporting(exportingMes, hostMes, 'png');
                        this.descargarDataUriConTitulo(dataUri, 'grafico_tendencia_mes.png', titulo);
                    };
                }
            }
        },

        async dibujarTendencia(datos, token = this.tendenciaRenderToken) {
            if (token !== this.tendenciaRenderToken) return;
            await this.esperarRender();

            if (token !== this.tendenciaRenderToken) return;

            const contenedor = document.getElementById('chart-tendencia');
            if (!contenedor) return;

            const tendenciaNormalizada = this.normalizarDatosTendenciaPorFormato(datos);
            if (tendenciaNormalizada.series.length === 0 || tendenciaNormalizada.formatos.length === 0) {
                this.disposeTendenciaAmcharts();
                return;
            }

            if (token !== this.tendenciaRenderToken) return;

            let refs = null;
            let ultimoError = null;

            for (let intento = 0; intento < 4; intento++) {
                try {
                    refs = this.asegurarRootTendencia(contenedor);
                    break;
                } catch (err) {
                    ultimoError = err;
                    const mensaje = String(err?.message || err || '');

                    if (mensaje.includes('Root de tendencia en limpieza')) {
                        const liberado = await this.esperarLiberacionRootTendencia(contenedor, 10);
                        if (!liberado) {
                            continue;
                        }
                    } else {
                        this.disposeTendenciaAmcharts();
                        await this.esperarRender();
                    }

                    if (token !== this.tendenciaRenderToken) return;
                }
            }

            if (!refs) {
                console.warn('No se pudo inicializar tendencia despues de reintentos:', ultimoError);
                return;
            }

            const { root, chart, xAxis, yAxis, legend } = refs;

            while (chart.series.length > 0) {
                const serie = chart.series.getIndex(0);
                chart.series.removeValue(serie);
                serie.dispose();
            }
            legend.data.setAll([]);
            xAxis.setAll({ start: 0, end: 1 });

            for (const [indice, formato] of tendenciaNormalizada.formatos.entries()) {
                const colorHex = this.getColorFormatoPorIndice(indice);

                const dataFormato = tendenciaNormalizada.series.map((fila) => ({
                    fechaTs: Number(fila.fechaTs),
                    valor: Number(fila[formato] || 0),
                    totalPeriodo: Number(fila.totalHorasPeriodo || 0),
                    participacion: Number(fila.totalHorasPeriodo || 0) > 0
                        ? (Number(fila[formato] || 0) / Number(fila.totalHorasPeriodo || 0)) * 100
                        : 0,
                })).filter((fila) => Number.isFinite(fila.fechaTs) && fila.fechaTs > 0);

                const series = chart.series.push(am5xy.ColumnSeries.new(root, {
                    name: `Formato ${formato}`,
                    xAxis,
                    yAxis,
                    valueYField: 'valor',
                    valueXField: 'fechaTs',
                    valueYGrouped: 'sum',
                    stacked: true,
                    tooltip: am5.Tooltip.new(root, {
                        labelText: '[bold]{name}[/]\n{valueX.formatDate("dd/MM/yyyy")}\nHoras: {valueY.formatNumber("#,##0.00")} h\nParticipacion: {participacion.formatNumber("#,##0.0")}%\nTotal periodo: {totalPeriodo.formatNumber("#,##0.00")} h',
                    }),
                }));

                series.columns.template.setAll({ width: am5.percent(92), strokeWidth: 1 });

                if (typeof colorHex === 'string' && colorHex.startsWith('#')) {
                    const c = am5.color(colorHex);
                    series.setAll({ stroke: c, fill: c });
                }

                series.data.setAll(dataFormato);
                legend.data.push(series);
                series.appear(450);
            }
            const legendLayout = legend.get('layout');
            this.ajustarLegendTendenciaResponsive(chart, legend, legendLayout, tendenciaNormalizada.formatos.length);
            chart.appear(600, 100);

            const botonDescarga = document.getElementById('descargar-tendencia');
            if (botonDescarga) {
                botonDescarga.onclick = async () => {
                    const titulo = this.tituloGrafica('tendencia', 'Tendencia por formato (zoom mes/semana/dia)');
                    const contenedor = document.getElementById('chart-tendencia');
                    const host = contenedor?.querySelector?.('.tendencia-amcharts-host') || contenedor;
                    const dataUri = await this.obtenerDataUriDesdeExporting(this.tendenciaAmchartsExporting, host, 'png');
                    this.descargarDataUriConTitulo(dataUri, 'grafico_tendencia.png', titulo);
                };
            }
        },
    
        // Paso 4: Histogramas de distribución de duraciones (Estadísticas).
        // Dos endpoints paralelos retornan bins de intervalos de tiempo:
        // - estadisticas_downtime: duración de paros del sistema por rango (0-2.5h, 2.5-5h, etc.)
        // - estadisticas_uptime: duración de operación entre fallos
        // Cada bin contiene: frecuencia, densidad, densidad acumulada para cálculos probabilísticos.
        // Parallelization: ambos endpoints se consultan simultáneamente para reducir latencia.
        async cargarEstadisticas() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Selecciona un código de TM para generar esta gráfica.';
                return;
            }

            // Parámetros idénticos para ambos endpoints: contexto completo (planta/equipo/código/fechas).
            const paramsDt = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
            });
            if (Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                paramsDt.set('codigo', this.filtros.codigos.join(','));
            } else {
                paramsDt.set('codigo', codigoActual.codigo);
                paramsDt.set('descripcion', codigoActual.descripcion);
            }
            if (this.filtros.planta) paramsDt.set('planta', this.filtros.planta);
            if (this.filtros.equipo) paramsDt.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) paramsDt.set('programado', this.filtros.programado);
            if (this.filtros.asignacion) paramsDt.set('asignacion', this.filtros.asignacion);
            
            try {
                // Promise.all: ejecuta ambas consultas en paralelo. Si falla una, rechaza todo.
                const [resDt, resUt] = await Promise.all([
                    fetch(`api/estadisticas_downtime.php?${paramsDt}`),
                    fetch(`api/estadisticas_uptime.php?${paramsDt}`)
                ]);
                
                if (!resDt.ok || !resUt.ok) throw new Error('Error fetching data');
                
                const dataDt = await resDt.json();
                const dataUt = await resUt.json();

                if (dataDt.error || dataUt.error) {
                    throw new Error(dataDt.error || dataUt.error);
                }
                
                // Consolida ambas respuestas en un objeto único para acceso sincronizado
                // en funciones de renderizado (dibujarEstadisticasEnModal, construirFilasTablaEstadisticasPdf).
                this.datosEstadisticas = {downtime: dataDt, uptime: dataUt};
            } catch (err) {
                console.error('Error cargando estadísticas:', err);
                alert('Error al cargar estadísticas. Revisa la consola.');
            }
        },
    };
}
