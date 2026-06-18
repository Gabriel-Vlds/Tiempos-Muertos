function appendArrayParams(params, key , arr){
    if (!Array.isArray(arr) || arr.length === 0 ) return;
    arr.forEach(v => {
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
        mensajeVista: '',
        modalEstadisticas: {
            abierto: false,
            tipo: 'downtime',
        },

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

        async dibujarEstadisticasEnModal() {
            if (this.charts.histEstadisticasModal) this.charts.histEstadisticasModal.destroy();

            await this.esperarCanvasListo('chart-hist-estadisticas-modal');
            const ctx = this.getCanvasContext('chart-hist-estadisticas-modal');
            if (!ctx) return;

            const esUptime = this.modalEstadisticas.tipo === 'uptime';
            const bins = esUptime ? (this.datosEstadisticas.uptime?.bins || []) : (this.datosEstadisticas.downtime?.bins || []);
            const etiqueta = esUptime ? 'Uptime (Horas)' : 'Downtime (Horas)';
            const color = esUptime ? '#2ecc71' : '#e74c3c';

            if (bins.length === 0) return;

            this.charts.histEstadisticasModal = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: bins.map(b => `${Number(b.inicio).toFixed(2)} - ${Number(b.fin).toFixed(2)}`),
                    datasets: [{
                        label: etiqueta,
                        data: bins.map(b => b.frecuencia),
                        backgroundColor: color,
                    }],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    scales: {
                        x: {
                            title: { display: true, text: 'Intervalo (horas)' },
                        },
                        y: {
                            beginAtZero: true,
                            title: { display: true, text: 'Frecuencia (veces)' },
                        },
                    },
                },
            });

            requestAnimationFrame(() => {
                if (this.charts.histEstadisticasModal) this.charts.histEstadisticasModal.resize();
            });

            const botonDescargaModal = document.getElementById('descargar-estadisticas-modal');
            if (botonDescargaModal) {
                botonDescargaModal.onclick = () => {
                    if (!this.charts.histEstadisticasModal) return;
                    const subtitulo = esUptime ? 'Uptime' : 'Downtime';
                    const titulo = this.tituloGrafica('estadisticas', subtitulo);
                    const archivo = esUptime ? 'estadisticas_uptime.png' : 'estadisticas_downtime.png';
                    this.descargarGraficoConTitulo(this.charts.histEstadisticasModal, archivo, titulo);
                };
            }
        },
        
                /* == Filtros globales ==
                     Base común que alimenta todas las consultas y gráficos. */
        filtros: Alpine.$persist ({
                    fechaIni: '',
                    fechaFin: '',
            planta: '',
            equipo: '',
            programado: '',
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
        opcionesCodigos: [],
        datosRiesgo: [],
        datosEstadisticas: {
            downtime: {bins: []},
            uptime: {bins: []},
        },
        periodoTendencia: Alpine.$persist('mes').as('tm_periodo_tendencia'),
        
                /* == Gráficos y exportación ==
                     Mantiene los charts activos y el modal de descarga sincronizado. */
        charts: {},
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
            opcionesPdf: {
                incluirGraficas: true,
                calidadImagen: 0.92,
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

        obtenerCodigosTitulo() {
            const codigos = this.obtenerCodigosDrilldownActivos();
            return [...new Set(codigos.map(codigo => this.normalizarTextoGrafica(codigo)).filter(Boolean))];
        },

        construirTituloGrafica(vista, tituloBase) {
            const partes = [];
            const plantaEquipo = this.obtenerPlantaEquipoTitulo();
            const codigos = vista === 'tendencia' || vista === 'estadisticas' ? this.obtenerCodigosTitulo() : [];
            const fecha = this.obtenerFechaTituloGrafica();

            if (plantaEquipo) {
                partes.push(`${this.normalizarTextoGrafica(tituloBase)} ${plantaEquipo}`.trim());
            } else {
                partes.push(this.normalizarTextoGrafica(tituloBase));
            }

            if (vista === 'riesgo' || vista === 'tendencia' || vista === 'estadisticas') {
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
            return `Uptime hasta reincidencia de codigo  ${codigo}`.trim();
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

        sincronizarModalExportacionDrilldown() {
            const codigos = this.obtenerCodigosDrilldownActivos();
            const codigoPrincipal = codigos[0] || '';
            const descripcionPrincipal = codigoPrincipal
                ? (this.opcionesCodigos.find(item => item.Codigo === codigoPrincipal)?.Descripcion || '')
                : '';

            const modales = [this.modalExportar, this.modalExportarReporte];
            for (const modal of modales) {
                if (!modal?.secciones) continue;
                modal.secciones.riesgo.filtros.codigos = [...codigos];
                modal.secciones.riesgo.filtros.codigo = codigos.join(',');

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

        obtenerMensajeFiltrosRequeridos(vista = this.vistaActiva) {
            if (vista === 'ponderacion') {
                return 'Selecciona una planta y un equipo para ver la gráfica.';
            }
            if (vista === 'riesgo') {
                return 'Selecciona fecha inicio, fecha fin, planta y equipo para ver la grafica.';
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

            if (vista === 'tendencia' || vista === 'estadisticas') {
                return Boolean(this.filtros.fechaIni && this.filtros.fechaFin && this.filtros.planta && this.filtros.equipo && this.obtenerCodigoSeleccionado().codigo);
            }

            return true;
        },

        // Selecciona el código de riesgo y salta a la vista de tendencia.
        seleccionarCodigoRiesgo(codigo){
            const descripcion = this.opcionesCodigos.find(item => item.Codigo === codigo)?.Descripcion || '';
            this.filtros.codigos = [codigo];
            this.filtros.codigo = codigo ? `${codigo}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = codigo || null;
            this.seleccion.descripcion = descripcion || null;

            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();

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
                    },
                },
                riesgo: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
                        codigo: '',
                        codigos: [],
                    },
                },
                estadisticas: {
                    filtros: {
                        planta: this.filtros.planta,
                        equipo: this.filtros.equipo,
                        programado: this.filtros.programado,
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
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;

            modal.secciones = this.crearFiltrosExportacionBase();
            modal.comunes.fechaIni = this.filtros.fechaIni;
            modal.comunes.fechaFin = this.filtros.fechaFin;
            modal.comunes.pesoHoras = this.filtros.pesoHoras;
            modal.comunes.pesoEventos = this.filtros.pesoEventos;

            this.sincronizarModalExportacionDrilldown();

            await Promise.all([
                this.cargarOpcionesExportacionSeccion('ponderacion', tipoModal),
                this.cargarOpcionesExportacionSeccion('riesgo', tipoModal),
                this.cargarOpcionesExportacionSeccion('estadisticas', tipoModal),
                this.cargarOpcionesCodigosExportacion('riesgo', tipoModal),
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
                this._imgUptimeVsDowntimeOffscreen = null;
            }
        },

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
                orden: ['ponderacion', 'riesgo', 'estadisticas'],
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
            return mimeImagen === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        },

        normalizarCalidadImagenPdf(calidadImagen) {
            const calidad = Number(calidadImagen);
            if (!Number.isFinite(calidad)) return 0.92;
            if (calidad < 0.1) return 0.1;
            if (calidad > 1) return 1;
            return Number(calidad.toFixed(2));
        },

        capturarImagenGraficaPdf(grafica, mimeImagen, calidadImagen) {
            if (!grafica?.canvas) return '';

            const mime = this.normalizarMimeImagenPdf(mimeImagen);
            const calidad = this.normalizarCalidadImagenPdf(calidadImagen);
            try {
                return grafica.canvas.toDataURL(mime, calidad);
            } catch (err) {
                console.warn('No se pudo exportar la imagen de la grafica con el formato indicado:', err);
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
            }));
        },

        construirSeccionesReportePdf(opcionesPdf = {}) {
            const incluirGraficas = opcionesPdf.incluirGraficas !== false;
            const mimeImagen = this.normalizarMimeImagenPdf(opcionesPdf.mimeImagen);
            const calidadImagen = this.normalizarCalidadImagenPdf(opcionesPdf.calidadImagen);

            const capturaOCanvas = (clave, chart) => {
                if (!incluirGraficas) return '';
                // Si el canvas del DOM está visible, captura desde el chart en vivo.
                const ids = { ponderacion: 'chart-ponderacion', riesgo: 'chart-riesgo', tendencia: 'chart-tendencia', uptime_vs_downtime: 'chart-uptime' };
                const id = ids[clave];
                const canvas = id ? document.getElementById(id) : null;
                const rect = canvas?.getBoundingClientRect();
                if (chart?.canvas && rect && rect.width > 0) {
                    return this.capturarImagenGraficaPdf(chart, mimeImagen, calidadImagen);
                }
                // Si no, usa la imagen offscreen precalculada.
                const offscreen = { ponderacion: this._imgPonderacionOffscreen, riesgo: this._imgRiesgoOffscreen, tendencia_mes: this._imgTendenciaMesOffscreen, tendencia_semana: this._imgTendenciaSemanaOffscreen, tendencia_dia: this._imgTendenciaDiaOffscreen, uptime_vs_downtime: this._imgUptimeVsDowntimeOffscreen };
                return offscreen[clave] || '';
            };

            const graficas = [
                { clave: 'ponderacion', titulo: this.tituloGrafica('ponderacion', 'Top de equipos de tiempos muertos'), imagen: capturaOCanvas('ponderacion', this.charts.ponderacion) },
                { clave: 'riesgo', titulo: this.tituloGrafica('riesgo', 'Riesgo', { incluirTm: false }), imagen: capturaOCanvas('riesgo', this.charts.riesgo) },
                { clave: 'tendencia_mes', titulo: this.tituloGrafica('tendencia', 'Tendencia por Mes'), imagen: capturaOCanvas('tendencia_mes', null) },
                { clave: 'tendencia_semana', titulo: this.tituloGrafica('tendencia', 'Tendencia por Semana'), imagen: capturaOCanvas('tendencia_semana', null) },
                { clave: 'tendencia_dia', titulo: this.tituloGrafica('tendencia', 'Tendencia por Dia'), imagen: capturaOCanvas('tendencia_dia', null) },
                { clave: 'uptime_vs_downtime', titulo: this.tituloGrafica('tendencia', this.tituloUptimeReincidencia()), imagen: capturaOCanvas('uptime_vs_downtime', this.charts.uptimeVsDowntime) },
            ].map(item => ({ ...item, mimeImagen, incluida: Boolean(item.imagen) }));

            const tablaDowntime = this.construirFilasTablaEstadisticasPdf('downtime');
            const tablaUptime = this.construirFilasTablaEstadisticasPdf('uptime');

            return {
                graficas,
                tablas: {
                    estadisticas: {
                        downtime: { filas: tablaDowntime, totalFrecuencia: tablaDowntime.reduce((s, f) => s + Number(f.frecuencia || 0), 0) },
                        uptime: { filas: tablaUptime, totalFrecuencia: tablaUptime.reduce((s, f) => s + Number(f.frecuencia || 0), 0) },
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

        async renderizarPonderacionOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const canvas = this.crearCanvasOffscreen();
            const chart = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: datos.map(d => `${d.Planta} - ${d.Equipo}`),
                    datasets: [{ label: 'Ponderación', data: datos.map(d => d.Ponderacion), backgroundColor: '#f08080' }],
                },
                options: { indexAxis: 'y', responsive: false, animation: false,
                    scales: { x: { title: { display: true, text: 'Ponderacion (indice)' } }, y: { title: { display: true, text: 'Equipo' } } } },
            });
            const img = canvas.toDataURL(mime, calidad);
            chart.destroy();
            return img;
        },

        async renderizarRiesgoOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const canvas = this.crearCanvasOffscreen();
            const chart = new Chart(canvas.getContext('2d'), {
                type: 'scatter',
                data: {
                    datasets: [{
                        label: 'TM',
                        data: datos.map(d => ({ x: parseFloat(d.TotalHoras), y: parseInt(d.TotalEventos) })),
                        backgroundColor: '#dc2626', pointRadius: 8,
                    }],
                },
                options: { responsive: false, animation: false,
                    scales: { x: { title: { display: true, text: 'Horas de downtime' } }, y: { title: { display: true, text: 'Número de Eventos' } } } },
            });
            const img = canvas.toDataURL(mime, calidad);
            chart.destroy();
            return img;
        },

        async renderizarTendenciaOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const codigoActual = this.obtenerCodigoSeleccionado();
            const canvas = this.crearCanvasOffscreen();
            const chart = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: datos.map(d => d.EtiquetaPeriodo ?? d.NombreMes ?? d.ClavePeriodo ?? ''),
                    datasets: [{ label: `Downtime - ${codigoActual.codigo}${codigoActual.descripcion ? ' - ' + codigoActual.descripcion : ''}`, data: datos.map(d => Number(d.TotalHoras ?? 0)), backgroundColor: '#3498db' }],
                },
                options: { responsive: false, animation: false,
                    scales: { x: { title: { display: true, text: 'Periodo' } }, y: { beginAtZero: true, title: { display: true, text: 'Horas de downtime' } } } },
            });
            const img = canvas.toDataURL(mime, calidad);
            chart.destroy();
            return img;
        },

        async renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad) {
            if (!datos?.length) return '';
            const codigoActual = this.obtenerCodigoSeleccionado();
            const mesesMap = new Map();
            for (const fila of datos) {
                if (!mesesMap.has(Number(fila.Mes))) mesesMap.set(Number(fila.Mes), fila.NombreMes);
            }
            const meses = [...mesesMap.entries()].sort((a, b) => a[0] - b[0]).map(([mes, nombreMes]) => ({ mes, nombreMes }));
            const codigos = [...new Set(datos.map(r => r.Codigo))];
            const anioActual = new Date().getFullYear();
            const porCodigo = new Map();
            for (const c of codigos) porCodigo.set(c, new Array(meses.length).fill(0));
            const downtimePorMes = new Array(meses.length).fill(0);
            for (let i = 0; i < meses.length; i++) {
                for (const fila of datos.filter(r => Number(r.Mes) === meses[i].mes)) {
                    const v = Number(fila.TotalHoras) || 0;
                    porCodigo.get(fila.Codigo)[i] = v;
                    downtimePorMes[i] += v;
                }
            }
            const uptimePorMes = meses.map((m, i) => (new Date(anioActual, m.mes, 0).getDate() * 24) - downtimePorMes[i]);
            const codigoSel = codigoActual.codigo;
            const datasets = [
                { label: 'Uptime', data: uptimePorMes, stack: 'tiempo', backgroundColor: 'rgba(34,197,94,0.75)' },
                ...(codigoSel ? [{ label: `TM ${codigoSel}`, data: porCodigo.get(codigoSel) || [], stack: 'tiempo', backgroundColor: '#f97316' }] : []),
                { label: 'Otros TM', data: meses.map((_, i) => codigos.filter(c => c !== codigoSel).reduce((s, c) => s + (porCodigo.get(c)[i] || 0), 0)), stack: 'tiempo', backgroundColor: 'rgba(107, 114, 128, 0.72)' },
            ];
            const canvas = this.crearCanvasOffscreen();
            const chart = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: { labels: meses.map(m => m.nombreMes), datasets },
                options: { responsive: false, animation: false,
                    scales: { x: { stacked: true, title: { display: true, text: 'Mes' } }, y: { stacked: true, beginAtZero: true, title: { display: true, text: 'Horas por mes' } } } },
            });
            const img = canvas.toDataURL(mime, calidad);
            chart.destroy();
            return img;
        },

        async cargarGraficasParaReporte(opcionesPdf) {
            const incluirGraficas = opcionesPdf.incluirGraficas !== false;
            if (!incluirGraficas) return;

            const mime = this.normalizarMimeImagenPdf(opcionesPdf.mimeImagen);
            const calidad = this.normalizarCalidadImagenPdf(opcionesPdf.calidadImagen);

            // Lee los filtros del modal, no del dashboard principal
            const modal = this.modalExportarReporte;
            const fechaIni    = modal.comunes?.fechaIni  || '';
            const fechaFin    = modal.comunes?.fechaFin  || '';
            const pesoHoras   = this.normalizarPeso(modal.comunes?.pesoHoras);
            const pesoEventos = Number((1 - pesoHoras).toFixed(2));
            const fPond  = modal.secciones?.ponderacion?.filtros  || {};
            const fRiesg = modal.secciones?.riesgo?.filtros       || {};
            const fEstad = modal.secciones?.estadisticas?.filtros || {};

            const plantaPond  = fPond.planta      || '';
            const equipoPond  = fPond.equipo      || '';
            const progPond    = fPond.programado  || '';
            const plantaRiesg = fRiesg.planta     || '';
            const equipoRiesg = fRiesg.equipo     || '';
            const progRiesg   = fRiesg.programado || '';
            const plantaEstad = fEstad.planta     || '';
            const equipoEstad = fEstad.equipo     || '';
            const progEstad   = fEstad.programado || '';
            const codigosEstad = Array.isArray(fEstad.codigos) && fEstad.codigos.length > 0
                ? fEstad.codigos.join(',')
                : (fEstad.codigo || '');

            const tieneFechas      = Boolean(fechaIni && fechaFin);
            const tienePlantaRiesg = Boolean(plantaRiesg && equipoRiesg);
            const tienePlantaEstad = Boolean(plantaEstad && equipoEstad);

            // Ponderacion
            if (tieneFechas) {
                const params = new URLSearchParams({ fechaIni, fechaFin, pesoHoras, pesoEventos });
                if (plantaPond)  params.set('planta',     plantaPond);
                if (equipoPond)  params.set('equipo',     equipoPond);
                if (progPond)    params.set('programado', progPond);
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
                const res = await fetch(`api/riesgo.php?${params}`);
                if (res.ok) {
                    const datos = await res.json();
                    this._imgRiesgoOffscreen = await this.renderizarRiesgoOffscreen(datos, mime, calidad);
                }
            }

            // Tendencia, Uptime vs Downtime y Estadisticas
            if (tieneFechas && tienePlantaEstad && codigosEstad) {
                const paramsBase = new URLSearchParams({ fechaIni, fechaFin });
                paramsBase.set('codigo', codigosEstad);
                if (plantaEstad) paramsBase.set('planta',     plantaEstad);
                if (equipoEstad) paramsBase.set('equipo',     equipoEstad);
                if (progEstad)   paramsBase.set('programado', progEstad);

                const paramsTendMes = new URLSearchParams(paramsBase);
                paramsTendMes.set('periodo', 'mes');
                const paramsTendSemana = new URLSearchParams(paramsBase);
                paramsTendSemana.set('periodo', 'semana');
                const paramsTendDia = new URLSearchParams(paramsBase);
                paramsTendDia.set('periodo', 'dia');

                const [resTendMes, resTendSemana, resTendDia, resUvD, resDt, resUt] = await Promise.all([
                    fetch(`api/tendencia.php?${paramsTendMes}`),
                    fetch(`api/tendencia.php?${paramsTendSemana}`),
                    fetch(`api/tendencia.php?${paramsTendDia}`),
                    fetch(`api/uptime_vs_downtime.php?${paramsBase}`),
                    fetch(`api/estadisticas_downtime.php?${paramsBase}`),
                    fetch(`api/estadisticas_uptime.php?${paramsBase}`),
                ]);

                if (resTendMes.ok) {
                    const datos = await resTendMes.json();
                    this._imgTendenciaMesOffscreen = await this.renderizarTendenciaOffscreen(datos, mime, calidad);
                }
                if (resTendSemana.ok) {
                    const datos = await resTendSemana.json();
                    this._imgTendenciaSemanaOffscreen = await this.renderizarTendenciaOffscreen(datos, mime, calidad);
                }
                if (resTendDia.ok) {
                    const datos = await resTendDia.json();
                    this._imgTendenciaDiaOffscreen = await this.renderizarTendenciaOffscreen(datos, mime, calidad);
                }
                if (resUvD.ok) {
                    const datos = await resUvD.json();
                    this._imgUptimeVsDowntimeOffscreen = await this.renderizarUptimeVsDowntimeOffscreen(datos, mime, calidad);
                }
                if (resDt.ok && resUt.ok) {
                    const [dataDt, dataUt] = await Promise.all([resDt.json(), resUt.json()]);
                    if (!dataDt.error && !dataUt.error) {
                        this.datosEstadisticas = { downtime: dataDt, uptime: dataUt };
                    }
                }
            }
        },

        async exportarReporteDesdeModal() {
            if (!this.modalExportarReporte.abierto || !this.modalExportarReporte.secciones) return;

            const payloadBase = this.construirPayloadExportacionBase('reporte');
            if (!payloadBase) return;

            const opcionesPdf = {
                incluirGraficas: this.modalExportarReporte.opcionesPdf?.incluirGraficas !== false,
                calidadImagen: this.normalizarCalidadImagenPdf(this.modalExportarReporte.opcionesPdf?.calidadImagen),
                mimeImagen: this.normalizarMimeImagenPdf(this.modalExportarReporte.opcionesPdf?.mimeImagen),
            };

            await this.cargarGraficasParaReporte(opcionesPdf);

            const payload = {
                ...payloadBase,
                contrato: 'exportacion-unificada',
                endpoint: 'api/exportar_reporte',
                orden: ['ponderacion', 'riesgo', 'tendencia', 'uptime_vs_downtime', 'estadisticas'],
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
            modal.secciones.estadisticas.filtros.fechaIni = modal.comunes.fechaIni;
            modal.secciones.estadisticas.filtros.fechaFin = modal.comunes.fechaFin;

            await Promise.all([
                this.cargarOpcionesExportacionSeccion('ponderacion', tipoModal),
                this.cargarOpcionesExportacionSeccion('riesgo', tipoModal),
                this.cargarOpcionesExportacionSeccion('estadisticas', tipoModal),
                this.cargarOpcionesCodigosExportacion('riesgo', tipoModal),
                this.cargarOpcionesCodigosExportacion('estadisticas', tipoModal),
            ]);
        },

        // Carga las opciones de equipos de una sección del modal.
        async cargarOpcionesExportacionSeccion(claveSeccion, tipoModal = 'csv') {
            const modal = this.obtenerModalExportacion(tipoModal);
            if (!modal) return;
            try {
                const filtros = this.obtenerFiltrosSeccionExportacion(claveSeccion, tipoModal);
                const params = new URLSearchParams();
                if (filtros.planta) params.set('planta', filtros.planta);
                if (filtros.fechaFin) params.set('fechaFin', filtros.fechaFin);
                if (filtros.programado) params.set('programado', filtros.programado);

                const res = await fetch(`api/opciones_equipos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const equipos = await res.json();

                if (!modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion] = {};
                }

                modal.opciones[claveSeccion].equipos = Array.isArray(equipos) ? equipos : [];
            } catch (err) {
                console.error('Error cargando equipos para exportacion:', err);
                if (modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion].equipos = [];
                }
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

                const res = await fetch(`api/opciones_codigos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);

                const lista = await res.json();

                if (!modal.opciones[claveSeccion]) {
                    modal.opciones[claveSeccion] = {};
                }

                modal.opciones[claveSeccion].codigos = Array.isArray(lista) ? lista : [];
            } catch (err) {
                console.error('Error cargando codigos para exportacion:', err);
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
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
        },

        // Recarga códigos cuando cambia el equipo dentro del modal.
        async onCambioEquipoExportacion(claveSeccion, tipoModal = 'csv') {
            if (claveSeccion === 'riesgo') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion, tipoModal);
            }
        },

        cambiarPeriodoTendencia(periodo) {
            this.periodoTendencia = periodo;
            if(this.vistaActiva === 'tendencia') {
                this.cargarTendencia();
            }
        },

                /* == Navegación entre vistas ==
                     Cambia la pantalla y dispara la consulta que corresponde a cada paso. */
        async seleccionarVista(vista) {
            this.vistaActiva = vista;
            this.paso = this.pasoDesdeVista(vista);
            this.mensajeVista = '';
            await this.cargarOpcionesEquipos();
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

            if (this.vistaActiva === 'ponderacion') {
                await this.cargarPonderacion();
            } else if (this.vistaActiva === 'riesgo') {
                await this.cargarRiesgo();
            } else if (this.vistaActiva === 'tendencia') {
                await Promise.all([
                    this.cargarTendencia(),
                    this.cargarUptimeVsDowntime(),
                ]);
            } else if (this.vistaActiva === 'estadisticas') {
                await this.cargarEstadisticas();
            }
        },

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
            this.cargarOpcionesCodigos();
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        // Reinicia códigos cuando cambia el equipo.
        onCambioEquipo() {
            this.filtros.codigos = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.seleccion.equipo = this.filtros.equipo || null;
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            // Vuelve a pedir códigos porque el equipo ya reduce el conjunto que tiene sentido mostrar.
            this.cargarOpcionesCodigos();
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

        // Reaplica el filtro cuando cambia el estado de programado.
        onCambioProgramado() {
            if (this.hayModalExportacionAbierto()) this.sincronizarModalExportacionDrilldown();
            this.aplicarFiltros();
        },

                /* == Gestión de códigos seleccionados ==
                     Mantiene un único TM activo para las gráficas de tendencia y estadísticas. */
        agregarCodigoDesdeSelect(select) {
            const valor = select ? String(select.value || '').trim() : '';
            if (!valor) return;

            const esRiesgo = this.vistaActiva === 'riesgo';
            const opciones = Array.isArray(this.opcionesCodigos) ? this.opcionesCodigos : [];

            if (valor === '__TODOS__') {
                const codigos = opciones.map(item => item.Codigo).filter(Boolean);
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
                this.cargarRiesgo(false);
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

            if (this.modalExportarReporte?.secciones?.riesgo?.filtros) {
                this.modalExportarReporte.secciones.riesgo.filtros.codigos = [];
                this.modalExportarReporte.secciones.riesgo.filtros.codigo = '';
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
            if (this.charts.tendencia) {
                this.charts.tendencia.destroy();
                this.charts.tendencia = null;
            }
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

                /* == Carga de datos y gráficos ==
                     Ejecuta consultas y dibuja las vistas que ve el usuario. */
        async cargarPonderacion() {
            if (!this.filtros.fechaIni || !this.filtros.fechaFin) {
                this.mensajeVista = 'Selecciona fecha inicio y fecha fin para cargar Ponderación.';
                return;
            }

            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                pesoHoras: this.filtros.pesoHoras,
                pesoEventos: this.filtros.pesoEventos,
            });

            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);
            try {
                const res = await fetch(`api/ponderacion.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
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

        async cargarOpcionesEquipos() {
            try {
                const params = new URLSearchParams();
                if (this.filtros.planta) {
                    params.set('planta', this.filtros.planta);
                }
                if (this.filtros.fechaIni) params.set('fechaIni', this.filtros.fechaIni);
                if (this.filtros.fechaFin) params.set('fechaFin', this.filtros.fechaFin);
                if (this.filtros.programado) params.set('programado', this.filtros.programado);

                const res = await fetch(`api/opciones_equipos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const lista = await res.json();
                this.opcionesEquipos = Array.isArray(lista) ? lista.filter(Boolean) : [];

                const current = this.filtros.equipo || '';
                if (current) {
                    if (this.opcionesEquipos.includes(current)) {
                        this.seleccion.equipo = current;
                    } else {
                        this.filtros.equipo = '';
                        this.seleccion.equipo = null;
                    }
                } else {
                    this.seleccion.equipo = null;
                }
            } catch (err) {
                console.error('Error cargando equipos:', err);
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
            const result = [];
            const vistos = new Set();

            if (incluirTodos) {
                result.push({ Codigo: '__TODOS__', Descripcion: etiquetaTodos });
            }

            for (const item of Array.isArray(lista) ? lista : []) {
                const codigo = String(item?.Codigo ?? '').trim();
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
            const descripcionPrincipal = codigoPrincipal ? (this.opcionesCodigos.find(item => item.Codigo === codigoPrincipal)?.Descripcion || '') : '';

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

        async dibujarUptimeVsDowntime(datos) {
            if (this.charts.uptimeVsDowntime) this.charts.uptimeVsDowntime.destroy();

            await this.esperarCanvasListo('chart-uptime');
            const ctx = this.getCanvasContext('chart-uptime');
            if (!ctx) return;

            const codigoActual = this.obtenerCodigoSeleccionado();

            // Antes de dibujar, confirma que sí haya datos útiles para evitar una gráfica vacía o engañosa.
            if (!Array.isArray(datos) || datos.length === 0) {
                console.warn('No hay datos para uptime vs downtime');
                return;
            }

            const mesesMap = new Map();
            for (const fila of datos) {
                if (!mesesMap.has(Number(fila.Mes))) {
                    mesesMap.set(Number(fila.Mes), fila.NombreMes);
                }
            }

            const meses = [...mesesMap.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([mes, nombreMes]) => ({ mes, nombreMes }));

            const codigos = [...new Set(datos.map(row => row.Codigo))];
            const anioActual = new Date().getFullYear();

            const porCodigo = new Map();
            for (const codigo of codigos) {
                porCodigo.set(codigo, new Array(meses.length).fill(0));
            }

            const downtimePorMes = new Array(meses.length).fill(0);

            for (let indice = 0; indice < meses.length; indice++) {
                const mes = meses[indice].mes;
                const filasMes = datos.filter(row => Number(row.Mes) === Number(mes));

                for (const fila of filasMes) {
                    const valor = Number(fila.TotalHoras) || 0;
                    porCodigo.get(fila.Codigo)[indice] = valor;
                    downtimePorMes[indice] += valor;
                }
            }

            const uptimePorMes = meses.map((mes, indice) => {
                const diasDelMes = new Date(anioActual, mes.mes, 0).getDate();
                return (diasDelMes * 24) - downtimePorMes[indice];
            });

            const datasets = [{
                label: 'Uptime',
                data: uptimePorMes,
                stack: 'tiempo',
                backgroundColor: 'rgba(34, 197, 94, 0.75)',
                borderColor: '#16a34a',
                borderWidth: 1,
            }];

            const codigoSeleccionado = codigoActual.codigo;
            const seleccionadoPorMes = codigoSeleccionado
                ? porCodigo.get(codigoSeleccionado) || new Array(meses.length).fill(0)
                : new Array(meses.length).fill(0);
            const restoPorMes = meses.map((_, indice) => {
                let suma = 0;
                for (const codigo of codigos) {
                    if (codigo === codigoSeleccionado) continue;
                    suma += porCodigo.get(codigo)[indice] || 0;
                }
                return suma;
            });

            if (codigoSeleccionado) {
                datasets.push({
                    label: `TM ${codigoSeleccionado}`,
                    codigoTM: codigoSeleccionado,
                    data: seleccionadoPorMes,
                    stack: 'tiempo',
                    backgroundColor: '#f97316',
                    borderColor: '#ffffff',
                    borderWidth: 2,
                    borderSkipped: false,
                });
            }

            datasets.push({
                label: 'Otros TM',
                codigoTM: null,
                data: restoPorMes,
                stack: 'tiempo',
                backgroundColor: 'rgba(107, 114, 128, 0.72)',
                borderColor: '#ffffff',
                borderWidth: 2,
                borderSkipped: false,
            });

            this.charts.uptimeVsDowntime = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: meses.map(mes => mes.nombreMes),
                    datasets,
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    scales: {
                        x: {
                            stacked: true,
                            title: { display: true, text: 'Mes' },
                        },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            title: { display: true, text: 'Horas por mes' },
                        },
                    },
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.raw).toFixed(2)} h`,
                            },
                        },
                        legend: {
                            labels: { color: '#333' },
                            onClick: (event, legendItem) => {
                                if (!legendItem || legendItem.text === 'Uptime') return;
                                const dataset = event?.chart?.data?.datasets?.[legendItem.datasetIndex];
                                if (!dataset || !dataset.codigoTM) return;
                                this.seleccionarCodigoEstadisticas(dataset.codigoTM);
                            },
                        },
                    },
                    onClick: (event, elements, chart) => {
                        if (!elements || elements.length === 0) return;
                        const elemento = elements[0];
                        const dataset = chart.data.datasets[elemento.datasetIndex];
                        if (!dataset || !dataset.codigoTM) return;
                        this.seleccionarCodigoEstadisticas(dataset.codigoTM);
                    },
                },
            });

            const botonDescargaUptimeVsDowntime = document.getElementById('descargar-uptime-vs-downtime');
            if (botonDescargaUptimeVsDowntime) {
                botonDescargaUptimeVsDowntime.onclick = () => {
                    const titulo = this.tituloGrafica('tendencia', this.tituloUptimeReincidencia());
                    this.descargarGraficoConTitulo(this.charts.uptimeVsDowntime, 'uptime_vs_downtime.png', titulo);
                };
            }
        },

        async dibujarPonderacion(datos) {
            if (this.charts.ponderacion) this.charts.ponderacion.destroy();

            await this.esperarCanvasListo('chart-ponderacion');
            const ctx = this.getCanvasContext('chart-ponderacion');
            if (!ctx) return;

            this.charts.ponderacion = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: datos.map(d => `${d.Planta} - ${d.Equipo}`),
                    datasets: [{
                        label: 'Ponderación',
                        data: datos.map(d => d.Ponderacion),
                        backgroundColor: '#f08080',
                    }],
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    scales: {
                        x: {
                            title: { display: true, text: 'Ponderacion (indice)' },
                        },
                        y: {
                            title: { display: true, text: 'Equipo' },
                        },
                    },
                    onClick: (event, elements) => {
                        if (elements.length === 0) return;
                        const idx = elements[0].index;
                        const equipo = datos[idx];
                        this.filtros.planta = equipo.Planta || '';
                        this.filtros.equipo = equipo.Equipo || '';
                        this.seleccion.planta = equipo.Planta || null;
                        this.seleccion.equipo = equipo.Equipo || null;
                        this.sincronizarCodigoSeleccionado('', '');
                        this.seleccionarVista('riesgo');
                    },
                },
            });
            const botonDescarga = document.getElementById("descargar-ponderacion");
            if(botonDescarga) {
                botonDescarga.onclick = () => {
                    const titulo = this.tituloGrafica('ponderacion', 'Top de equipos de tiempos muertos');
                    this.descargarGraficoConTitulo(this.charts.ponderacion, 'grafico_ponderacion.png', titulo);
                };
            }
        },

        async irPaso(nuevoPaso) {
            this.paso = nuevoPaso;
            this.vistaActiva = this.vistaDesdePaso(nuevoPaso);
            this.mensajeVista = '';
            await this.esperarRender();

            if (nuevoPaso === 2) {
                await this.cargarOpcionesEquipos();
            }

            if (nuevoPaso === 2) {
                await this.cargarRiesgo();
            } else if (nuevoPaso === 3) {
                await Promise.all([
                    this.cargarTendencia(),
                    this.cargarUptimeVsDowntime(),
                ]);
            } else if (nuevoPaso === 4) {
                await this.cargarEstadisticas();
            }
        },

        async volverA(paso) {
            await this.irPaso(paso);
        },

        async cargarRiesgo(sincronizarDrilldown = true) {
            if (!this.filtros.planta || !this.filtros.equipo) {
                this.mensajeVista = 'En Riesgo debes seleccionar una planta y un equipo.';
                this.datosRiesgo = [];
                return;
            }

            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
            });
            if (this.filtros.planta) params.set('planta', this.filtros.planta);
            if (this.filtros.equipo) params.set('equipo', this.filtros.equipo);
            if (this.filtros.programado) params.set('programado', this.filtros.programado);

            if (Array.isArray(this.filtros.codigos) && this.filtros.codigos.length > 0) {
                params.set('codigo', this.filtros.codigos.join(','));
            } else {
                const codigoActual = this.obtenerCodigoSeleccionado();
                if (codigoActual.codigo) {
                    params.set('codigo', codigoActual.codigo);
                    params.set('descripcion', codigoActual.descripcion || '');
                }
            }

            try {
                const res = await fetch(`api/riesgo.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                const lista = Array.isArray(data) ? data : [];
                this.datosRiesgo = lista;

                const codigosDelDrillDown = [...new Set(lista.map(fila => fila.Codigo).filter(Boolean))];

                if (sincronizarDrilldown) {
                    this.filtros.codigos = [...codigosDelDrillDown];
                    const primero = this.filtros.codigos[0] || '';
                    const descripcion = primero ? (this.opcionesCodigos.find(item => item.Codigo === primero)?.Descripcion || '') : '';
                    this.filtros.codigo = primero ? `${primero}|${descripcion}` : '';
                    this.filtros.descripcion = descripcion;
                    this.seleccion.codigo = primero || null;
                    this.seleccion.descripcion = descripcion || null;
                }

                await this.dibujarRiesgo(lista);
            } catch (err) {
                console.error('Error cargando riesgo:', err);
                alert('Error al cargar riesgo. Revisa la consola.');
            }
        },

        async dibujarRiesgo(datos) {
            if (this.charts.riesgo) this.charts.riesgo.destroy();

            await this.esperarCanvasListo('chart-riesgo');
            const ctx = this.getCanvasContext('chart-riesgo');
            if (!ctx) return;

            const fondoRiesgo = {
                id: 'fondoRiesgo',
                beforeDatasetsDraw(chart) {
                    const {ctx, chartArea} = chart;
                    if (!chartArea) return;

                    const width = chartArea.right - chartArea.left;
                    const height = chartArea.bottom - chartArea.top;
                    const cols = 5;
                    const rows = 5;
                    const cellWidth = width / cols;
                    const cellHeight = height / rows;

                    ctx.save();
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(chartArea.left, chartArea.top, width, height);

                    for (let fila = 0; fila < rows; fila++) {
                        for (let columna = 0; columna < cols; columna++) {
                            const severity = fila + (cols - 1 - columna);
                            let fill = 'rgba(255, 255, 255, 0.96)';

                            if (severity <= 2) {
                                fill = 'rgba(239, 68, 68, 0.30)';
                            } else if (severity <= 4) {
                                fill = 'rgba(251, 191, 36, 0.32)';
                            }

                            ctx.fillStyle = fill;
                            ctx.fillRect(
                                chartArea.left + (columna * cellWidth),
                                chartArea.top + (fila * cellHeight),
                                cellWidth,
                                cellHeight
                            );
                        }
                    }

                    ctx.strokeStyle = 'rgba(51, 51, 51, 0.28)';
                    ctx.lineWidth = 1;
                    for (let linea = 0; linea <= cols; linea++) {
                        const x = chartArea.left + (linea * cellWidth);
                        ctx.beginPath();
                        ctx.moveTo(x, chartArea.top);
                        ctx.lineTo(x, chartArea.bottom);
                        ctx.stroke();
                    }

                    for (let linea = 0; linea <= rows; linea++) {
                        const y = chartArea.top + (linea * cellHeight);
                        ctx.beginPath();
                        ctx.moveTo(chartArea.left, y);
                        ctx.lineTo(chartArea.right, y);
                        ctx.stroke();
                    }

                    ctx.strokeRect(chartArea.left, chartArea.top, width, height);
                    ctx.restore();
                },
            };

            this.charts.riesgo = new Chart(ctx, {
                type: 'scatter',
                plugins: [fondoRiesgo],
                data: {
                    datasets: [{
                        label: 'TM',
                        data: datos.map(d => ({
                            x: parseFloat(d.TotalHoras),
                            y: parseInt(d.TotalEventos),
                            codigo: d.Codigo,
                            descripcion: d.Descripcion,
                        })),
                        backgroundColor: '#dc2626',
                        borderColor: '#000000',
                        pointBackgroundColor: '#dc2626',
                        pointBorderColor: '#000000',
                        pointBorderWidth: 1,
                        pointRadius: 8,
                        pointHoverRadius: 9,
                    }],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    scales: {
                        x: {
                            title: {display: true, text: 'Horas de downtime', color: '#333'},
                            ticks: {color: '#333'},
                        },
                        y: {
                            title: {display: true, text: 'Número de Eventos', color: '#333'},
                            ticks: {color: '#333'},
                        },
                    },
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.raw.codigo}: ${ctx.raw.descripcion}`,
                            },
                        },
                        legend: {
                            labels: {color: '#333'},
                        },
                    },
                    onClick: (event, elements) => {
                        if (elements.length === 0) return;
                        const punto = datos[elements[0].index];
                        this.seleccionarCodigoRiesgo(punto.Codigo, punto.Descripcion);
                    },
                },
            });

            const botonDescarga = document.getElementById('descargar-riesgo');
            if (botonDescarga) {
                botonDescarga.onclick = () => {
                    const titulo = this.tituloGrafica('riesgo', 'Riesgo', { incluirTm: false });
                    this.descargarGraficoConTitulo(this.charts.riesgo, 'grafico_riesgo.png', titulo);
                };
            }
        },

        async cargarTendencia() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Selecciona un código de TM para generar esta gráfica.';
                return;
            }

            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                periodo: this.periodoTendencia,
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
            try {
                const res = await fetch(`api/tendencia.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.error) {
                    console.error('Error del servidor:', data.error);
                    return;
                }
                
                await this.dibujarTendencia(data);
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

            try {
                const res = await fetch(`api/uptime_vs_downtime.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.error) {
                    console.error('Error del servidor:', data.error);
                    return;
                }
                
                await this.dibujarUptimeVsDowntime(data);
            } catch (err) {
                console.error('Error cargando uptime vs downtime:', err);
                alert('Error al cargar uptime vs downtime. Revisa la consola.');
            }
        },

        async dibujarTendencia(datos) {
            if (this.charts.tendencia) this.charts.tendencia.destroy();

            await this.esperarCanvasListo('chart-tendencia');
            const ctx = this.getCanvasContext('chart-tendencia');
            if (!ctx) return;

            const codigoActual = this.obtenerCodigoSeleccionado();
            const periodoTexto = this.periodoTendencia === 'dia'
                ? 'Día'
                : (this.periodoTendencia === 'semana' ? 'Semana' : 'Mes');

            const etiquetas = datos.map(d => d.EtiquetaPeriodo ?? d.NombreMes ?? d.ClavePeriodo ?? '');
            const valores = datos.map(d => Number(d.TotalHoras ?? 0));

            this.charts.tendencia = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: etiquetas,
                    datasets: [{
                        label: `Downtime - ${codigoActual.codigo}${codigoActual.descripcion ? ' - ' + codigoActual.descripcion : ''}`,
                        data: valores,
                        backgroundColor: '#3498db',
                    }],
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    scales: {
                        x: {
                            title: {display: true, text: periodoTexto},
                        },
                        y: {
                            beginAtZero: true,
                            title: {display: true, text: 'Horas de downtime'},
                        },
                    },
                },
            });

            const botonDescarga = document.getElementById('descargar-tendencia');
            if (botonDescarga) {
                botonDescarga.onclick = () => {
                    const titulo = this.tituloGrafica('tendencia', `Tendencia por ${periodoTexto}`);
                    this.descargarGraficoConTitulo(this.charts.tendencia, 'grafico_tendencia.png', titulo);
                };
            }
        },

    
        async cargarEstadisticas() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Selecciona un código de TM para generar esta gráfica.';
                return;
            }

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
            
            try {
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
                
                this.datosEstadisticas = {downtime: dataDt, uptime: dataUt};
            } catch (err) {
                console.error('Error cargando estadísticas:', err);
                alert('Error al cargar estadísticas. Revisa la consola.');
            }
        },
    };
}
