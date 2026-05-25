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
        vistaActiva: null,
        mensajeVista: '',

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
                nota: 'Requiere seleccionar un código de error.',
            },
            {
                id: 'estadisticas',
                titulo: 'Estadísticas',
                descripcion: 'Histogramas de uptime y downtime del código.',
                nota: 'Requiere seleccionar un código de error.',
            },
        ],
        
                /* == Filtros globales ==
                     Base común que alimenta todas las consultas y gráficos. */
        filtros: {
            fechaIni: '2025-01-01',
            fechaFin: '2025-06-30',
            planta: '',
            equipo: '',
            programado: '',
            codigos: [],
            codigosRiesgo: [],
            codigo: '',
            descripcion: '',
            pesoHoras: 0.5,
            pesoEventos: 0.5,
        },
        seleccion: {
            planta: null,
            equipo: null,
            codigo: null,
            descripcion: null,
        },
                /* == Datos de cada paso ==
                     Conserva lo que devuelve cada consulta para reutilizarlo en pantalla. */
        opcionesCodigos: [],
        datosRiesgo: [],
        datosEstadisticas: {
            downtime: {bins: []},
            uptime: {bins: []},
        },
        
                /* == Gráficos y exportación ==
                     Mantiene los charts activos y el modal de descarga sincronizado. */
        charts: {},
        modalExportar:{
            abierto: false,
            comunes: {
                fechaIni: '2025-01-01',
                fechaFin: '2025-06-30',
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

        /* == Inicialización y navegación ==
           Arranca la vista y prepara los datos dependientes del contexto actual. */
        async init() {
            await this.esperarRender();
            this.reubicarModalExportar();
            this.actualizarPesoEventos();
            // Carga las opciones dependientes para que el panel no arranque vacío.
            this.cargarOpcionesEquipos();
            this.cargarOpcionesCodigos();
        },

        // Reubica el modal dentro del dashboard para que Alpine lo controle con el resto de la pantalla.
        reubicarModalExportar() {
            const modal = document.querySelector('.modal-exportar');
            const dashboard = document.querySelector('.dashboard');

            if (!modal || !dashboard) return;

            if (modal.parentElement !== dashboard) {
                dashboard.appendChild(modal);
            }

            modal.removeAttribute('x-cloak');

            if (window.Alpine && typeof window.Alpine.initTree === 'function') {
                window.Alpine.initTree(modal);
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
                const codigo = this.filtros.codigos[0];
                return { codigo: codigo, descripcion: '' };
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

        // Selecciona el código de riesgo y salta a la vista de tendencia.
        seleccionarCodigoRiesgo(codigo){
            const descripcion = this.opcionesCodigos.find(item => item.codigo === codigo)?.Descripcion || '';
            this.filtros.codigos = [codigo];
            this.filtros.codigo = codigo ? `${codigo}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = codigo || null;
            this.seleccion.descripcion = descripcion || null;

            this.seleccionarVista('tendencia');
        },

        // Selecciona el código para estadísticas y abre esa vista.
        seleccionarCodigoEstadisticas(codigo){
            const descripcion = this.opcionesCodigos.find(item => item.codigo === codigo)?.Descripcion || '';
            this.filtros.codigos = [codigo];
            this.filtros.codigo = codigo ? `${codigo}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = codigo || null;
            this.seleccion.descripcion = descripcion || null;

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

            if (this.modalExportar.abierto && this.modalExportar.secciones?.estadisticas?.filtros) {
                const codigoActual = this.obtenerCodigoSeleccionado();
                this.modalExportar.secciones.estadisticas.filtros.codigo = codigoActual.codigo || '';
            }
        },

        // Abre el modal de exportación con una copia de los filtros actuales.
        abrirModalExportar(){
            this.modalExportar.secciones = this.crearFiltrosExportacionBase();
            this.modalExportar.comunes.fechaIni = this.filtros.fechaIni;
            this.modalExportar.comunes.fechaFin = this.filtros.fechaFin;
            this.modalExportar.comunes.pesoHoras = this.filtros.pesoHoras;
            this.modalExportar.comunes.pesoEventos = this.filtros.pesoEventos;

            const codigosEstadisticas = Array.isArray(this.filtros.codigos)
                ? [...new Set(this.filtros.codigos)].filter(Boolean)
                : [];
            
            const codigosRiesgo = Array.isArray(this.filtros.codigosRiesgo)
            ? [...new Set(this.filtros.codigosRiesgo)].filter(Boolean)
            : [];

            this.modalExportar.secciones.riesgo.filtros.codigos = [...codigosRiesgo];
            this.modalExportar.secciones.riesgo.filtros.codigo = codigosRiesgo.join(',');
            
            this.modalExportar.secciones.estadisticas.filtros.codigos = [...codigosEstadisticas];
            this.modalExportar.secciones.estadisticas.filtros.codigo = codigosEstadisticas.join(',');

            this.modalExportar.abierto = true;
            this.cargarOpcionesExportacionSeccion('ponderacion');
            this.cargarOpcionesExportacionSeccion('riesgo');
            this.cargarOpcionesExportacionSeccion('estadisticas');
            this.cargarOpcionesCodigosExportacion('riesgo');
            this.cargarOpcionesCodigosExportacion('estadisticas');
        },

        // Cierra el modal de exportación sin tocar el estado del dashboard.
        cerrarModalExportar(){
            this.modalExportar.abierto = false;
        },

        // Arma el payload y envía el CSV al endpoint de exportación.
        descargarCsvDesdeModal(){
            if (!this.modalExportar.abierto || !this.modalExportar.secciones) return;

            const fechaIni = this.modalExportar.comunes?.fechaIni || '';
            const fechaFin = this.modalExportar.comunes?.fechaFin || '';
            const pesoHoras = this.normalizarPeso(this.modalExportar.comunes?.pesoHoras);
            const pesoEventos = Number((1 - pesoHoras).toFixed(2));
            const codigosRiesgo = Array.isArray(this.modalExportar.secciones.riesgo.filtros.codigos)
                ? [...new Set(this.modalExportar.secciones.riesgo.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];
            const codigosEstadisticas = Array.isArray(this.modalExportar.secciones.estadisticas.filtros.codigos)
                ? [...new Set(this.modalExportar.secciones.estadisticas.filtros.codigos.map(codigo => String(codigo).trim()).filter(Boolean))]
                : [];

            const payload = {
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
                            ...this.modalExportar.secciones.ponderacion.filtros,
                            fechaIni,
                            fechaFin,
                            pesoHoras,
                            pesoEventos,
                        },
                    },
                    {
                        clave: 'riesgo',
                        filtros: {
                            ...this.modalExportar.secciones.riesgo.filtros,
                            fechaIni,
                            fechaFin,
                            codigo: codigosRiesgo.join(','),
                            codigos: codigosRiesgo,
                        },
                    },
                    {
                        clave: 'estadisticas',
                        filtros: {
                            ...this.modalExportar.secciones.estadisticas.filtros,
                            fechaIni,
                            fechaFin,
                            codigo: codigosEstadisticas.join(','),
                            codigos: codigosEstadisticas,
                        },
                    },
                ],
            };

            const form = document.createElement('form');
            form.method = 'POST';
            form.action = 'api/exportar_excel.php';
            form.target = '_blank';
            form.style.display = 'none';

            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = 'payload';
            input.value = JSON.stringify(payload);
            form.appendChild(input);

            document.body.appendChild(form);
            form.submit();
            form.remove();

            this.cerrarModalExportar();

        },

        // Devuelve los filtros de una sección mezclando el rango común de fechas.
        obtenerFiltrosSeccionExportacion(claveSeccion) {
            const filtros = this.modalExportar.secciones?.[claveSeccion]?.filtros || {};
            return {
                ...filtros,
                fechaIni: this.modalExportar.comunes?.fechaIni || filtros.fechaIni || '',
                fechaFin: this.modalExportar.comunes?.fechaFin || filtros.fechaFin || '',
            };
        },

        // Mantiene el peso de horas normalizado dentro del modal de exportación.
        actualizarPesoHorasExportacion() {
            const comunes = this.modalExportar.comunes;
            comunes.pesoHoras = this.normalizarPeso(comunes.pesoHoras);
            comunes.pesoEventos = Number((1 - comunes.pesoHoras).toFixed(2));
        },

        // Mantiene el peso de eventos normalizado dentro del modal de exportación.
        actualizarPesoEventosExportacion() {
            const comunes = this.modalExportar.comunes;
            comunes.pesoEventos = this.normalizarPeso(comunes.pesoEventos);
            comunes.pesoHoras = Number((1 - comunes.pesoEventos).toFixed(2));
        },

        // Copia el rango de fechas del modal a cada sección exportable.
        async onCambioFechaExportacion() {
            this.modalExportar.secciones.ponderacion.filtros.fechaIni = this.modalExportar.comunes.fechaIni;
            this.modalExportar.secciones.ponderacion.filtros.fechaFin = this.modalExportar.comunes.fechaFin;
            this.modalExportar.secciones.riesgo.filtros.fechaIni = this.modalExportar.comunes.fechaIni;
            this.modalExportar.secciones.riesgo.filtros.fechaFin = this.modalExportar.comunes.fechaFin;
            this.modalExportar.secciones.estadisticas.filtros.fechaIni = this.modalExportar.comunes.fechaIni;
            this.modalExportar.secciones.estadisticas.filtros.fechaFin = this.modalExportar.comunes.fechaFin;

            await Promise.all([
                this.cargarOpcionesExportacionSeccion('ponderacion'),
                this.cargarOpcionesExportacionSeccion('riesgo'),
                this.cargarOpcionesExportacionSeccion('estadisticas'),
                this.cargarOpcionesCodigosExportacion('riesgo'),
                this.cargarOpcionesCodigosExportacion('estadisticas'),
            ]);
        },

        // Carga las opciones de equipos de una sección del modal.
        async cargarOpcionesExportacionSeccion(claveSeccion) {
            try {
                const filtros = this.obtenerFiltrosSeccionExportacion(claveSeccion);
                const params = new URLSearchParams();
                if (filtros.planta) params.set('planta', filtros.planta);
                if (filtros.fechaIni) params.set('fechaIni', filtros.fechaIni);
                if (filtros.fechaFin) params.set('fechaFin', filtros.fechaFin);
                if (filtros.programado) params.set('programado', filtros.programado);

                const res = await fetch(`api/opciones_equipos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const equipos = await res.json();
                if (!this.modalExportar.opciones[claveSeccion]) {
                    this.modalExportar.opciones[claveSeccion] = {};
                }
                this.modalExportar.opciones[claveSeccion].equipos = Array.isArray(equipos) ? equipos : [];
            } catch (err) {
                console.error('Error cargando equipos para exportacion:', err);
                if (this.modalExportar.opciones[claveSeccion]) {
                    this.modalExportar.opciones[claveSeccion].equipos = [];
                }
            }
        },

        // Carga los códigos disponibles para una sección del modal.
        async cargarOpcionesCodigosExportacion(claveSeccion) {
            try {
                const filtros = this.obtenerFiltrosSeccionExportacion(claveSeccion);
                const params = new URLSearchParams();
                if (filtros.planta) params.set('planta', filtros.planta);
                if (filtros.equipo) params.set('equipo', filtros.equipo);
                if (filtros.fechaIni) params.set('fechaIni', filtros.fechaIni);
                if (filtros.fechaFin) params.set('fechaFin', filtros.fechaFin);
                if (filtros.programado) params.set('programado', filtros.programado);

                const res = await fetch(`api/opciones_codigos.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const lista = await res.json();
                if (!this.modalExportar.opciones[claveSeccion]) {
                    this.modalExportar.opciones[claveSeccion] = {};
                }
                this.modalExportar.opciones[claveSeccion].codigos = Array.isArray(lista) ? lista : [];
            } catch (err) {
                console.error('Error cargando codigos para exportacion:', err);
                if (this.modalExportar.opciones[claveSeccion]) {
                    this.modalExportar.opciones[claveSeccion].codigos = [];
                }
            }
        },

        // Recompone el código principal a partir de la lista de chips.
        refrescarCodigoPrincipalExportacion(claveSeccion){
            const filtros = this.modalExportar.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            filtros.codigos = Array.isArray(filtros.codigos) ? [...new Set(filtros.codigos)] : [];
            filtros.codigo = filtros.codigos.join(',');
        },

        // Agrega o reemplaza un código en la sección exportable.
        seleccionarCodigoExportacion(claveSeccion, codigo){
            const filtros = this.modalExportar.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            const opciones = this.modalExportar.opciones?.[claveSeccion]?.codigos || [];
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

            this.refrescarCodigoPrincipalExportacion(claveSeccion);
        },

        // Maneja el cambio del select de códigos dentro del modal.
        onCambioCodigoExportacion(claveSeccion, selectOrValue){
            const filtros = this.modalExportar.secciones?.[claveSeccion]?.filtros;
            const valor = String(selectOrValue || '').trim();

            if (!filtros) return;

            if (valor === '__TODOS__') {
                this.seleccionarCodigoExportacion(claveSeccion, '__TODOS__');
            } else if (valor) {
                this.seleccionarCodigoExportacion(claveSeccion, valor);
            } else {
                filtros.codigos = [];
                filtros.codigo = '';
            }

            this.refrescarCodigoPrincipalExportacion(claveSeccion);
        },

        // Elimina un código del conjunto exportable de una sección.
        quitarCodigoExportacion(claveSeccion, codigo) {
            const filtros = this.modalExportar.secciones?.[claveSeccion]?.filtros;
            if (!filtros) return;

            filtros.codigos = (Array.isArray(filtros.codigos) ? filtros.codigos : []).filter(item => item !== codigo);
            this.refrescarCodigoPrincipalExportacion(claveSeccion);
        },

        // Recarga filtros dependientes cuando cambia la planta dentro del modal.
        async onCambioPlantaExportacion(claveSeccion) {
            await this.cargarOpcionesExportacionSeccion(claveSeccion);
            if (claveSeccion === 'riesgo') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion);
            }
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion);
            }
        },

        // Recarga códigos cuando cambia el equipo dentro del modal.
        async onCambioEquipoExportacion(claveSeccion) {
            if (claveSeccion === 'riesgo') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion);
            }
            if (claveSeccion === 'estadisticas') {
                await this.cargarOpcionesCodigosExportacion(claveSeccion);
            }
        },



                /* == Navegación entre vistas ==
                     Cambia la pantalla y dispara la consulta que corresponde a cada paso. */
        async seleccionarVista(vista) {
            this.vistaActiva = vista;
            this.paso = this.pasoDesdeVista(vista);
            this.mensajeVista = '';
            await this.cargarVistaActual();
        },

        // Carga la vista activa según el paso elegido.
        async cargarVistaActual() {
            if (!this.vistaActiva) return;

            if ((this.vistaActiva === 'tendencia' || this.vistaActiva === 'estadisticas') && !this.obtenerCodigoSeleccionado().codigo) {
                this.mensajeVista = 'Seleccione un código de error para generar esta gráfica.';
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

            this.mensajeVista = '';

            if ((this.vistaActiva === 'tendencia' || this.vistaActiva === 'estadisticas') && !this.obtenerCodigoSeleccionado().codigo) {
                this.mensajeVista = 'Seleccione un código de error para generar esta gráfica.';
                return;
            }

            await this.cargarVistaActual();
        },

        // Reinicia planta y dependencias cuando cambia el filtro principal.
        onCambioPlanta() {
            this.filtros.codigos = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            // Vuelve a pedir equipos y códigos porque la planta cambia el universo de opciones disponibles.
            this.cargarOpcionesEquipos();
            this.cargarOpcionesCodigos();
            this.aplicarFiltros();
        },

        // Reinicia códigos cuando cambia el equipo.
        onCambioEquipo() {
            this.filtros.codigos = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            // Vuelve a pedir códigos porque el equipo ya reduce el conjunto que tiene sentido mostrar.
            this.cargarOpcionesCodigos();
            this.aplicarFiltros();
        },

        // Reaplica el filtro cuando cambia el estado de programado.
        onCambioProgramado() {
            this.aplicarFiltros();
        },

                /* == Gestión de códigos seleccionados ==
                     Convierte el select en chips y deja un código principal usable por las gráficas. */
        agregarCodigoDesdeSelect(select) {
            const valor = select ? String(select.value || '').trim() : '';
            if (!valor) return;

            if (!Array.isArray(this.filtros.codigos)) {
                this.filtros.codigos = [];
            }
            if (valor === '__TODOS__') {
                this.filtros.codigos = this.opcionesCodigos.map(item => item.Codigo).filter(Boolean);
            } else if (!this.filtros.codigos.includes(valor)) {
                this.filtros.codigos = [...this.filtros.codigos, valor];
            }

            const codigoPrincipal = this.filtros.codigos[0] || '';
            const descripcion = this.opcionesCodigos.find(item => item.Codigo === (valor === '__TODOS__' ? codigoPrincipal : valor))?.Descripcion || '';
            this.filtros.codigo = this.filtros.codigos.length > 0 ? `${this.filtros.codigos[0]}|${descripcion}` : '';
            this.filtros.descripcion = descripcion;
            this.seleccion.codigo = this.filtros.codigos[0] || null;
            this.seleccion.descripcion = descripcion || null;
            
            if (select) {
                select.value = '';
            }

            this.aplicarFiltros();
        },

        // Limpia filtros y opcionales dependientes sin perder el contexto del menú.
        async limpiarFiltros(opciones = {}) {
            this.filtros.fechaIni = '2025-01-01';
            this.filtros.fechaFin = '2025-06-30';
            this.filtros.planta = '';
            this.filtros.equipo = '';
            this.filtros.programado = '';
            this.filtros.codigos = [];
            this.filtros.codigosRiesgo = [];
            this.filtros.codigo = '';
            this.filtros.descripcion = '';
            this.sincronizarCodigoSeleccionado('', '');
            this.seleccion.codigo = null;
            this.seleccion.descripcion = null;
            this.filtros.pesoHoras = 0.5;
            this.filtros.pesoEventos = 0.5;
            this.actualizarPesoEventos();

            if (this.modalExportar?.secciones?.riesgo?.filtros){
                this.modalExportar.secciones.riesgo.filtros.codigos = [];
                this.modalExportar.secciones.riesgo.filtros.codigo = '';
            }
            if(this.modalExportar?.secciones?.estadisticas?.filtros){
                this.modalExportar.secciones.estadisticas.filtros.codigos = [];
                this.modalExportar.secciones.estadisticas.filtros.codigo = '';
            }

            if (this.vistaActiva && !opciones.saliendoDelMenu) {
                await this.cargarVistaActual();
            }
        },

        // Vuelve al menú principal y deja la pantalla en estado inicial.
        async volverAlMenu() {
            this.vistaActiva = null;
            this.paso = 0;
            this.mensajeVista = '';
            await this.limpiarFiltros({ saliendoDelMenu: true });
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

                /* == Carga de datos y gráficos ==
                     Ejecuta consultas y dibuja las vistas que ve el usuario. */
        async cargarPonderacion() {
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
                const select = document.getElementById('select-equipo');
                if (!select) return;
                select.innerHTML = '<option value="">Todos</option>' + lista.map(e => `<option value="${e}">${e}</option>`).join('');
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
                this.opcionesCodigos = Array.isArray(lista) ? lista : [];
            } catch (err) {
                console.error('Error cargando códigos:', err);
            }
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

            this.aplicarFiltros();
        },

        quitarCodigoSeleccionado(codigo) {
            this.filtros.codigos = (Array.isArray(this.filtros.codigos) ? this.filtros.codigos : []).filter(item => item !== codigo);
            this.onCambioCodigos();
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

            const datasets = [{
                label: 'Uptime',
                data: meses.map((mes, indice) => {
                    const diasDelMes = new Date(anioActual, mes.mes, 0).getDate();
                    return (diasDelMes * 24) - downtimePorMes[indice];
                }),
                stack: 'tiempo',
                backgroundColor: 'rgba(148, 163, 184, 0.65)',
                borderColor: 'rgba(100, 116, 139, 1)',
                borderWidth: 1,
            }];

            datasets.push(...codigos.map(codigo => ({
                label: codigo,
                data: porCodigo.get(codigo),
                stack: 'tiempo',
                backgroundColor: this.getColorCodigo(codigo, codigo === codigoActual.codigo),
                borderColor: '#111827',
                borderWidth: codigo === codigoActual.codigo ? 3 : 2,
            })));

            this.charts.uptimeVsDowntime = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: meses.map(mes => mes.nombreMes),
                    datasets,
                },
                options: {
                    responsive: true,
                    animation: false,
                    scales: {
                        x: {
                            stacked: true,
                        },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            title: {display: true, text: 'Horas por mes'},
                        },
                    },
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.raw).toFixed(2)} h`,
                            },
                        },
                        legend: {
                            labels: {color: '#333'},
                            onClick: (event, legendItem) => {
                                if (!legendItem || legendItem.text === 'Uptime') return;
                                this.seleccionarCodigoEstadisticas(legendItem.text);
                            },
                        },
                    },
                    onClick: (event, elements, chart) => {
                        if (!elements || elements.length === 0) return;
                        const elemento = elements[0];
                        const dataset = chart.data.datasets[elemento.datasetIndex];
                        if (!dataset || dataset.label === 'Uptime') return;
                        this.seleccionarCodigoEstadisticas(dataset.label);
                    },
                },
            });

            const botonDescargaUptimeVsDowntime = document.getElementById('descargar-uptime-vs-downtime');
            if (botonDescargaUptimeVsDowntime) {
                botonDescargaUptimeVsDowntime.onclick = () => {
                    const link = document.createElement('a');
                    link.href = this.charts.uptimeVsDowntime.toBase64Image();
                    link.download = 'uptime_vs_downtime.png';
                    link.click();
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
                    animation: false,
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
                    const link = document.createElement("a");
                    link.href = this.charts.ponderacion.toBase64Image();
                    link.download = "grafico_ponderacion.png";
                    link.click();
                };
            }
        },

        async irPaso(nuevoPaso) {
            this.paso = nuevoPaso;
            this.vistaActiva = this.vistaDesdePaso(nuevoPaso);
            this.mensajeVista = '';
            await this.esperarRender();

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

        async cargarRiesgo() {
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
                this.filtros.codigos = codigosDelDrillDown;

                const primero = codigosDelDrillDown[0] || '';
                const descripcion = primero ? (this.opcionesCodigos.find(item => item.Codigo === primero)?.Descripcion || '') : '';
                this.filtros.codigo = primero ? `${primero}|${descripcion}` : '';
                this.filtros.descripcion = descripcion;
                this.seleccion.codigo = primero || null;
                this.seleccion.descripcion = descripcion || null;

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
                        label: 'Códigos de Falla',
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
                    animation: false,
                    scales: {
                        x: {
                            title: {display: true, text: 'Horas de Downtime', color: '#333'},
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
                    const link = document.createElement('a');
                    link.href = this.charts.riesgo.toBase64Image();
                    link.download = 'grafico_riesgo.png';
                    link.click();
                };
            }
        },

        async cargarTendencia() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Seleccione un código de error para generar esta gráfica.';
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
                this.mensajeVista = 'Seleccione un código de error para generar esta gráfica.';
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

            this.charts.tendencia = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: datos.map(d => d.NombreMes),
                    datasets: [{
                        label: `Downtime - ${codigoActual.codigo}`,
                        data: datos.map(d => d.TotalHoras),
                        backgroundColor: '#3498db',
                    }],
                },
                options: {
                    responsive: true,
                    animation: false,
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {display: true, text: 'Horas'},
                        },
                    },
                },
            });

            const botonDescarga = document.getElementById('descargar-tendencia');
            if (botonDescarga) {
                botonDescarga.onclick = () => {
                    const link = document.createElement('a');
                    link.href = this.charts.tendencia.toBase64Image();
                    link.download = 'grafico_tendencia.png';
                    link.click();
                };
            }
        },

    
        async cargarEstadisticas() {
            const codigoActual = this.obtenerCodigoSeleccionado();
            if (!codigoActual.codigo) {
                this.mensajeVista = 'Seleccione un código de error para generar esta gráfica.';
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
                const resDt = await fetch(`api/estadisticas_downtime.php?${paramsDt}`);
                const resUt = await fetch(`api/estadisticas_uptime.php?${paramsDt}`);
                
                if (!resDt.ok || !resUt.ok) throw new Error('Error fetching data');
                
                const dataDt = await resDt.json();
                const dataUt = await resUt.json();
                
                this.datosEstadisticas = {downtime: dataDt, uptime: dataUt};
                await this.dibujarEstadisticas(dataDt, dataUt);
            } catch (err) {
                console.error('Error cargando estadísticas:', err);
                alert('Error al cargar estadísticas. Revisa la consola.');
            }
        },

        async dibujarEstadisticas(dataDt, dataUt) {
            // Dibuja primero downtime porque sirve como base para comparar después con uptime.
            if (this.charts.histDt) this.charts.histDt.destroy();

            await this.esperarCanvasListo('chart-hist-downtime');
            const ctxDt = this.getCanvasContext('chart-hist-downtime');
            const binsDt = dataDt.bins;
            if (ctxDt) {
                this.charts.histDt = new Chart(ctxDt, {
                    type: 'bar',
                    data: {
                        labels: binsDt.map(b => `${b.inicio.toFixed(2)} - ${b.fin.toFixed(2)}`),
                        datasets: [{
                            label: 'Downtime (Horas)',
                            data: binsDt.map(b => b.frecuencia),
                            backgroundColor: '#e74c3c',
                        }],
                    },
                    options: {
                        responsive: true,
                        animation: false,
                        scales: {
                            y: {beginAtZero: true},
                        },
                    },
                });
            }
            const botonDescargaUptime = document.getElementById('descargar-uptime');
            if (botonDescargaUptime) {
                botonDescargaUptime.onclick = () => {
                    const fuente = this.charts.histUt;
                    if (!fuente) return;

                    const link = document.createElement('a');
                    link.href = fuente.toBase64Image();
                    link.download = 'distribucion_uptime.png';
                    link.click();
                }
            }

            // Completa la vista con uptime para que la distribución quede cerrada en una sola lectura.
            if (this.charts.histUt) this.charts.histUt.destroy();

            await this.esperarCanvasListo('chart-hist-uptime');
            const ctxUt = this.getCanvasContext('chart-hist-uptime');
            const binsUt = dataUt.bins;
            if (ctxUt) {
                this.charts.histUt = new Chart(ctxUt, {
                    type: 'bar',
                    data: {
                        labels: binsUt.map(b => `${b.inicio.toFixed(2)} - ${b.fin.toFixed(2)}`),
                        datasets: [{
                            label: 'Uptime (Horas)',
                            data: binsUt.map(b => b.frecuencia),
                            backgroundColor: '#2ecc71',
                        }],
                    },
                    options: {
                        responsive: true,
                        animation: false,
                        scales: {
                            y: {beginAtZero: true},
                        },
                    },
                });
            }

            const botonDescarga = document.getElementById('descargar-estadisticas');
            if (botonDescarga) {
                botonDescarga.onclick = () => {
                    const link = document.createElement('a');
                    const fuente = this.charts.histDt || this.charts.histUt;
                    if (!fuente) return;
                    link.href = fuente.toBase64Image();
                    link.download = 'estadisticas.png';
                    link.click();
                };
            }
        },
    };
}
