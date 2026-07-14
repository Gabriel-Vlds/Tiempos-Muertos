<?php
require_once 'includes/db.php';
require_once 'includes/helpers.php';
tmIniciarSesion();
$csrfToken = tmObtenerCsrfToken();
// Abre la conexión al inicio para construir los select y dejar listos los filtros antes de pintar la pantalla.
$pdo = getDB();
?>

<!DOCTYPE html>
<html lang="es">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Análisis de tiempos muertos</title>
        <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231f2937'/%3E%3Ctext x='50%25' y='56%25' text-anchor='middle' font-size='34' fill='white' font-family='Arial, sans-serif'%3ETM%3C/text%3E%3C/svg%3E">
        <link rel="stylesheet" href="assets/css/styles.css?v=<?php echo filemtime(__DIR__ . '/assets/css/styles.css'); ?>">

        <script src="assets/vendor/alpine-persist/cdn.min.js"></script>
        <script src="assets/vendor/amcharts5/index.js"></script>
        <script src="assets/vendor/amcharts5/themes/Animated.js"></script>
        <script src="assets/vendor/amcharts5/xy.js"></script>
        <script src="assets/vendor/amcharts5/percent.js"></script>
        <script src="assets/vendor/amcharts5/plugins/exporting.js"></script>
        <script>
            window.TM_CSRF_TOKEN = '<?php echo htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8'); ?>';
        </script>
        <script src="assets/js/app.js?v=<?php echo filemtime(__DIR__ . '/assets/js/app.js'); ?>"></script>
        <script src="assets/vendor/alpine/cdn.min.js" defer></script>
    </head>

    <body>
        <div class="dashboard" x-data="dashboard()" x-init="init()">
            <main class="dashboard-main">
                <header class="dashboard-header">
                    <div>
                        <h1>Análisis de tiempos muertos</h1>
                        <p class="dashboard-subtitle">Selecciona una gráfica y luego ajusta los filtros del panel derecho para regenerarla.</p>
                    </div>
                    <div class="botones-dashboard">
                        <button class="boton-secundario boton-nav-vista" x-show="vistaActiva" :disabled="paso <= 1" @click="irPaso(Math.max(1, paso - 1))" aria-label="Vista anterior" title="Vista anterior">
                            <img class="boton-icono-archivo boton-icono-archivo--anterior" src="assets/imagenes/next-svgrepo-com.svg" alt="" aria-hidden="true">
                        </button>
                        <button class="boton-secundario boton-home" x-show="vistaActiva" @click="volverAlMenu()" aria-label="Volver al menú" title="Volver al menú">
                            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                <path d="M3 10.5L12 3l9 7.5v9a1 1 0 0 1-1 1h-5.5a.5.5 0 0 1-.5-.5V15a2 2 0 1 0-4 0v5.5a.5.5 0 0 1-.5.5H4a1 1 0 0 1-1-1v-9z" fill="currentColor"></path>
                            </svg>
                        </button>
                        <button class="boton-secundario boton-nav-vista" x-show="vistaActiva" :disabled="paso >= 4" @click="irPaso(Math.min(4, paso + 1))" aria-label="Vista siguiente" title="Vista siguiente">
                            <img class="boton-icono-archivo" src="assets/imagenes/next-svgrepo-com.svg" alt="" aria-hidden="true">
                        </button>
                    </div>
                </header>

                <section class="menu-graficas" x-show="!vistaActiva">
                    <div class="menu-graficas__intro">
                        <h2>Elige el tipo de gráfica</h2>
                        <p>Elige qué tipo de gráfica quieres generar sobre los datos de tiempos muertos.</p>
                    </div>

                    <div class="menu-graficas__grid">
                        <template x-for="vista in vistasDisponibles" :key="vista.id">
                            <button class="grafica-card" @click="seleccionarVista(vista.id)">
                                <div class="grafica-card__preview" :class="'grafica-card__preview--' + vista.id">
                                    <template x-if="vista.id === 'ponderacion'">
                                        <div class="preview-bars">
                                            <span class="preview-bar preview-bar--xl"></span>
                                            <span class="preview-bar preview-bar--lg"></span>
                                            <span class="preview-bar preview-bar--md"></span>
                                        </div>
                                    </template>
                                    <template x-if="vista.id === 'riesgo'">
                                        <div class="preview-scatter">
                                            <span></span><span></span><span></span><span></span><span></span>
                                        </div>
                                    </template>
                                    <template x-if="vista.id === 'tendencia'">
                                        <div class="preview-line">
                                            <span></span><span></span><span></span><span></span><span></span>
                                        </div>
                                    </template>
                                    <template x-if="vista.id === 'estadisticas'">
                                        <div class="preview-histogram">
                                            <span></span><span></span><span></span><span></span><span></span>
                                        </div>
                                    </template>
                                </div>
                                <div class="grafica-card__body">
                                    <h3 x-text="vista.titulo"></h3>
                                    <p x-text="vista.descripcion"></p>
                                    <small x-text="vista.nota"></small>
                                </div>
                            </button>
                        </template>
                    </div>
                </section>
                <div
                    class="modal-estadisticas"
                    x-show="modalEstadisticas.abierto"
                    x-cloak
                    @keydown.escape.window="cerrarModalEstadisticas()">

                    <div class="modal-estadisticas__overlay" @click="cerrarModalEstadisticas()"></div>

                    <div class="modal-estadisticas__contenido">
                        <div class="modal-estadisticas__encabezado">
                            <h3 x-text="modalEstadisticas.tipo === 'uptime' ? 'Estadísticas-Uptime hasta reincidencia de código TM' : 'Estadísticas-Distribución por clases'"></h3>
                            <button type="button" class="modal-estadisticas__cerrar" @click="cerrarModalEstadisticas()">x</button>
                        </div>

                        <div class="modal-estadisticas__body">
                            <div class="seccion-grafica__encabezado seccion-grafica__encabezado--modal">
                                <h2 x-text="tituloGraficaVisible('estadisticas', modalEstadisticas.tipo === 'uptime' ? 'Estadísticas-Uptime hasta reincidencia de código TM' : 'Estadísticas-Distribución por clases')"></h2>
                                <button type="button" id="descargar-estadisticas-modal" class="boton-descarga-modal" aria-label="Descargar gráfica" title="Descargar gráfica">
                                    <img class="boton-icono-archivo" src="assets/imagenes/download-svgrepo-com.svg" alt="" aria-hidden="true">
                                </button>
                            </div>

                            <div class="modal-estadisticas__grafica">
                                <div id="chart-hist-estadisticas-modal" class="grafica-amcharts"></div>
                            </div>

                            <div class="tabla-estadisticas"
                                x-show="modalEstadisticas.tipo === 'downtime'
                                    ? (datosEstadisticas.downtime && datosEstadisticas.downtime.bins && datosEstadisticas.downtime.bins.length)
                                    : (datosEstadisticas.uptime && datosEstadisticas.uptime.bins && datosEstadisticas.uptime.bins.length)">
                                <h3 x-text="modalEstadisticas.tipo === 'uptime' ? 'Tabla de intervalos (Uptime)' : 'Tabla de intervalos (Downtime)'"></h3>
                                <table>
                                    <thead>
                                        <tr>
                                            <th>Intervalo</th>
                                            <th>Inicio</th>
                                            <th>Fin</th>
                                            <th>Frecuencia</th>
                                            <th>Densidad</th>
                                            <th>Densidad acumulada</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <template x-for="(bin, idx) in (modalEstadisticas.tipo === 'uptime' ? (datosEstadisticas.uptime?.bins || []) : (datosEstadisticas.downtime?.bins || []))" :key="`modal-${idx}`">
                                            <tr>
                                                <td x-text="`${Number(bin.inicio).toFixed(2)} - ${Number(bin.fin).toFixed(2)}`"></td>
                                                <td x-text="Number(bin.inicio).toFixed(2)"></td>
                                                <td x-text="Number(bin.fin).toFixed(2)"></td>
                                                <td x-text="Number(bin.frecuencia || 0)"></td>
                                                <td x-text="Number(bin.densidad || 0).toFixed(4)"></td>
                                                <td x-text="Number(bin.densidadAcumulada || 0).toFixed(4)"></td>
                                            </tr>
                                        </template>
                                    </tbody>
                                </table>
                            </div>

                            <p class="tabla-estadisticas__vacia"
                                x-show="modalEstadisticas.tipo === 'downtime'
                                    ? (datosEstadisticas.downtime && (!datosEstadisticas.downtime.bins || datosEstadisticas.downtime.bins.length === 0))
                                    : (datosEstadisticas.uptime && (!datosEstadisticas.uptime.bins || datosEstadisticas.uptime.bins.length === 0))">
                                No hay datos para el rango de fechas seleccionado.
                            </p>
                        </div>
                    </div>
                </div>

                <section class="mensaje-vista" x-show="mensajeVista" x-cloak>
                    <p x-text="mensajeVista"></p>
                </section>

                <section class="seccion-grafica" x-show="vistaActiva === 'ponderacion'" x-cloak>
                    <div class="seccion-grafica__encabezado">
                        <h2 x-text="tituloGraficaVisible('ponderacion', 'Ponderación')"></h2>
                        <div class="seccion-grafica__acciones">
                            <button type="button" class="boton-exportar-csv" @click="abrirModalExportar()" aria-label="Exportar CSV" title="Exportar CSV">
                                <img class="boton-icono-archivo" src="assets/imagenes/archivo-excel.svg" alt="" aria-hidden="true">
                            </button>
                            <button type="button" class="boton-exportar-reporte" @click="abrirModalExportarReporte()" aria-label="Exportar reporte PDF" title="Exportar reporte PDF">
                                <img class="boton-icono-archivo" src="assets/imagenes/file-pdf-1754-svgrepo-com.svg" alt="" aria-hidden="true">
                            </button>
                                    <button type="button" id="descargar-ponderacion" class="boton-secundario boton-descarga" aria-label="Descargar gráfica" title="Descargar gráfica">
                                        <img class="boton-icono-archivo" src="assets/imagenes/download-svgrepo-com.svg" alt="" aria-hidden="true">
                                    </button>
                        </div>
                    </div>
                    <div id="chart-ponderacion" class="grafica-amcharts"></div>
                </section>

                <section class="seccion-grafica seccion-grafica--riesgo" x-show="vistaActiva === 'riesgo'" x-cloak>
                    <div class="seccion-grafica__encabezado">
                        <h2 x-text="tituloGraficaVisible('riesgo', 'Riesgo', { incluirTm: false })"></h2>
                        <div class="seccion-grafica__acciones">
                            <button type="button" class="boton-exportar-csv" @click="abrirModalExportar()" aria-label="Exportar CSV" title="Exportar CSV">
                                <img class="boton-icono-archivo" src="assets/imagenes/archivo-excel.svg" alt="" aria-hidden="true">
                            </button>
                            <button type="button" class="boton-exportar-reporte" @click="abrirModalExportarReporte()" aria-label="Exportar reporte PDF" title="Exportar reporte PDF">
                                <img class="boton-icono-archivo" src="assets/imagenes/file-pdf-1754-svgrepo-com.svg" alt="" aria-hidden="true">
                            </button>
                                    <button type="button" id="descargar-riesgo" class="boton-secundario boton-descarga" aria-label="Descargar gráfica" title="Descargar gráfica">
                                        <img class="boton-icono-archivo" src="assets/imagenes/download-svgrepo-com.svg" alt="" aria-hidden="true">
                                    </button>
                        </div>
                    </div>
                    <div id="chart-riesgo" class="grafica-amcharts"></div>

                    <div class="tabla-estadisticas tabla-indice-riesgo"
                        x-show="construirFilasIndiceRiesgoVista().length > 0">
                        <h3>Índice de códigos TM</h3>
                        <div class="tabla-indice-riesgo__controles">
                            <input
                                type="search"
                                class="tabla-indice-riesgo__buscador"
                                x-model="riesgoTablaBusqueda"
                                @input="onBuscarIndiceRiesgoVista()"
                                placeholder="Buscar código TM"
                                aria-label="Buscar código TM">
                            <button
                                type="button"
                                class="boton-secundario tabla-indice-riesgo__boton-todos"
                                @click="toggleMostrarTodosIndiceRiesgoVista()"
                                x-text="riesgoTablaMostrarTodos ? 'Ver paginado' : 'Mostrar todos'"
                                :aria-label="riesgoTablaMostrarTodos ? 'Ver paginado' : 'Mostrar todos los códigos TM'"
                                :title="riesgoTablaMostrarTodos ? 'Ver paginado' : 'Mostrar todos los códigos TM'">
                            </button>
                            <div class="tabla-indice-riesgo__paginacion">
                                <span x-text="riesgoTablaMostrarTodos ? 'Mostrando todos los códigos TM' : `Página ${riesgoTablaPaginaActual} de ${totalPaginasIndiceRiesgoVista()}`"></span>
                                <button
                                    type="button"
                                    class="boton-secundario tabla-indice-riesgo__boton-icono tabla-indice-riesgo__boton-icono--prev"
                                    @click="retrocederPaginaIndiceRiesgoVista()"
                                    :disabled="riesgoTablaMostrarTodos || riesgoTablaPaginaActual <= 1"
                                    aria-label="Página anterior"
                                    title="Página anterior">
                                    <img src="assets/imagenes/next-svgrepo-com.svg" alt="" aria-hidden="true">
                                </button>
                                <button
                                    type="button"
                                    class="boton-secundario tabla-indice-riesgo__boton-icono"
                                    @click="avanzarPaginaIndiceRiesgoVista()"
                                    :disabled="riesgoTablaMostrarTodos || riesgoTablaPaginaActual >= totalPaginasIndiceRiesgoVista()"
                                    aria-label="Página siguiente"
                                    title="Página siguiente">
                                    <img src="assets/imagenes/next-svgrepo-com.svg" alt="" aria-hidden="true">
                                </button>
                            </div>
                        </div>
                        <table>
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Código</th>
                                    <th>Descripción</th>
                                    <th>Eventos</th>
                                    <th>Horas</th>
                                </tr>
                            </thead>
                            <tbody>
                                <template x-for="fila in construirFilasIndiceRiesgoVistaPaginadas()" :key="`${fila.indice}-${fila.codigo}`">
                                    <tr
                                        class="tabla-indice-riesgo__fila"
                                        role="button"
                                        tabindex="0"
                                        @click="seleccionarCodigoTablaRiesgo(fila.codigo)"
                                        @keydown.enter.prevent="seleccionarCodigoTablaRiesgo(fila.codigo)"
                                        @keydown.space.prevent="seleccionarCodigoTablaRiesgo(fila.codigo)"
                                        :class="{ 'tabla-indice-riesgo__fila--activa': esCodigoRiesgoResaltado(fila.codigo) }">
                                        <td x-text="fila.indice"></td>
                                        <td x-text="fila.codigo"></td>
                                        <td x-text="fila.descripcion || '-' "></td>
                                        <td x-text="fila.totalEventos"></td>
                                        <td x-text="Number(fila.totalHoras || 0).toFixed(2)"></td>
                                    </tr>
                                </template>
                            </tbody>
                        </table>
                        <p class="tabla-estadisticas__vacia" x-show="construirFilasIndiceRiesgoVistaFiltradas().length === 0">
                            No hay códigos que coincidan con la búsqueda.
                        </p>
                    </div>
                </section>

                <section class="seccion-grafica" x-show="vistaActiva === 'tendencia'" x-cloak>
                    <div class="seccion-grafica__encabezado">
                        <h2 x-text="tituloGraficaVisible('tendencia', 'Tendencia')"></h2>
                        <div class="seccion-grafica__acciones">
                            <button type="button" class="boton-exportar-csv" @click="abrirModalExportar()" aria-label="Exportar CSV" title="Exportar CSV">
                                <img class="boton-icono-archivo" src="assets/imagenes/archivo-excel.svg" alt="" aria-hidden="true">
                            </button>
                            <button type="button" class="boton-exportar-reporte" @click="abrirModalExportarReporte()" aria-label="Exportar reporte PDF" title="Exportar reporte PDF">
                                <img class="boton-icono-archivo" src="assets/imagenes/file-pdf-1754-svgrepo-com.svg" alt="" aria-hidden="true">
                            </button>
                        </div>
                    </div>

                    <div class="tendencia-atajos">
                        <button class="grafica-card tendencia-atajo" @click="abrirModalTendencia('tendencia')">
                            <div class="grafica-card__preview tendencia-atajo__preview tendencia-atajo__preview--linea">
                                <span class="tendencia-atajo__icon" aria-hidden="true">↗</span>
                            </div>
                            <div class="grafica-card__body">
                                <h3>Tendencia</h3>
                                <p>Evolución por formato del TM seleccionado.</p>
                                <small>Haz clic para abrir la gráfica de tendencia en modal.</small>
                            </div>
                        </button>

                        <button class="grafica-card tendencia-atajo" @click="abrirModalTendencia('uptime')">
                            <div class="grafica-card__preview tendencia-atajo__preview tendencia-atajo__preview--uptime">
                                <span class="tendencia-atajo__icon" aria-hidden="true">↑</span>
                            </div>
                            <div class="grafica-card__body">
                                <h3>Tiempo disponible</h3>
                                <p>Comparación de uptime con TM seleccionado y otros TM.</p>
                                <small>Haz clic para abrir la gráfica de tiempo disponible en modal.</small>
                            </div>
                        </button>
                    </div>
                </section>

                

                <section class="seccion-grafica" x-show="vistaActiva === 'estadisticas'" x-cloak>
                    <div class="seccion-grafica__encabezado">
                        <h2 x-text="tituloGraficaVisible('estadisticas', 'Estadísticas')"></h2>
                        <div class="seccion-grafica__acciones">
                            <button type="button" class="boton-exportar-csv" @click="abrirModalExportar()" aria-label="Exportar CSV" title="Exportar CSV">
                                <img class="boton-icono-archivo" src="assets/imagenes/archivo-excel.svg" alt="" aria-hidden="true">
                            </button>
                            <button type="button" class="boton-exportar-reporte" @click="abrirModalExportarReporte()" aria-label="Exportar reporte PDF" title="Exportar reporte PDF">
                                <img class="boton-icono-archivo" src="assets/imagenes/file-pdf-1754-svgrepo-com.svg" alt="" aria-hidden="true">
                            </button>
                        </div>
                    </div>

                    <div class="estadisticas-atajos">
                        <button class="grafica-card estadisticas-atajo" @click="abrirModalEstadisticas('downtime')">
                            <div class="grafica-card__preview estadisticas-atajo__preview estadisticas-atajo__preview--down">
                                <span class="estadisticas-atajo__icon" aria-hidden="true">↓</span>
                            </div>
                            <div class="grafica-card__body">
                                <h3>Downtime</h3>
                                <p>Histograma y tabla de intervalos de downtime.</p>
                                <small>Haz clic para abrir una ventana que muestre las estadísticas de Downtime</small>
                            </div>
                        </button>

                        <button class="grafica-card estadisticas-atajo" @click="abrirModalEstadisticas('uptime')">
                            <div class="grafica-card__preview estadisticas-atajo__preview estadisticas-atajo__preview--up">
                                <span class="estadisticas-atajo__icon" aria-hidden="true">↑</span>
                            </div>
                            <div class="grafica-card__body">
                                <h3>Uptime</h3>
                                <p>Histograma y tabla de intervalos de uptime.</p>
                                <small>Haz clic para abrir una ventana que muestre las estadísticas de Uptime</small>
                            </div>
                        </button>
                    </div>
                </section>

                <div
                    class="modal-tendencia"
                    x-show="modalTendencia.abierto"
                    x-cloak
                    @keydown.escape.window="cerrarModalTendencia()">

                    <div class="modal-tendencia__overlay" @click="cerrarModalTendencia()"></div>

                    <div class="modal-tendencia__contenido">
                        <div class="modal-tendencia__encabezado">
                            <h3 x-text="modalTendencia.tipo === 'tendencia' ? 'Tendencia por período' : 'Tiempo disponible'"></h3>
                            <button type="button" class="modal-tendencia__cerrar" @click="cerrarModalTendencia()">x</button>
                        </div>

                        <div class="modal-tendencia__body">
                            <template x-if="modalTendencia.tipo === 'tendencia'">
                                <div class="modal-tendencia__bloque">
                                    <div class="seccion-grafica__encabezado seccion-grafica__encabezado--modal">
                                        <h2 x-text="tituloGraficaVisible('tendencia', 'Tendencia')"></h2>
                                        <button type="button" id="descargar-tendencia-modal" class="boton-descarga-modal" aria-label="Descargar gráfica" title="Descargar gráfica">
                                            <img class="boton-icono-archivo" src="assets/imagenes/download-svgrepo-com.svg" alt="" aria-hidden="true">
                                        </button>
                                    </div>

                                    <div class="modal-tendencia__grafica-stack">
                                        <section class="modal-tendencia__subgrafica">
                                            <div class="modal-tendencia__grafica modal-tendencia__grafica--total">
                                                <div id="chart-tendencia-mes" class="grafica-amcharts"></div>
                                            </div>
                                        </section>
                                    </div>

                                </div>
                            </template>

                            <template x-if="modalTendencia.tipo === 'uptime'">
                                <div class="modal-tendencia__bloque">
                                    <div class="seccion-grafica__encabezado seccion-grafica__encabezado--modal">
                                        <h2 x-text="tituloGraficaVisible('tendencia', 'Tiempo disponible')"></h2>
                                        <button type="button" id="descargar-uptime-vs-downtime" class="boton-descarga-modal" aria-label="Descargar gráfica" title="Descargar gráfica">
                                            <img class="boton-icono-archivo" src="assets/imagenes/download-svgrepo-com.svg" alt="" aria-hidden="true">
                                        </button>
                                    </div>

                                    <div class="botones-periodo" role="group" aria-label="Periodo de tiempo disponible">
                                        <button type="button" @click="cambiarPeriodoUptime('mes')" :class="{ 'is-active': periodoUptime === 'mes' }">Mes</button>
                                        <button type="button" @click="cambiarPeriodoUptime('semana')" :class="{ 'is-active': periodoUptime === 'semana' }">Semana</button>
                                        <button type="button" @click="cambiarPeriodoUptime('dia')" :class="{ 'is-active': periodoUptime === 'dia' }">Dia</button>
                                    </div>

                                    <div class="modal-tendencia__grafica">
                                        <div id="chart-uptime" class="grafica-amcharts"></div>
                                    </div>
                                </div>
                            </template>
                        </div>
                    </div>
                </div>

            </main>
            <aside class="panel-filtros">
                    <h2>Filtros</h2>

                <!-- == Navegación de vistas ==
                     Vive dentro del panel para dejar libre el espacio central de la pantalla. -->
                <nav class="breadcrumb panel-filtros__vistas" x-show="vistaActiva">
                    <button :class="{ 'is-active': vistaActiva === 'ponderacion' }" @click="seleccionarVista('ponderacion')">Ponderación</button>
                    <button :class="{ 'is-active': vistaActiva === 'riesgo' }" @click="seleccionarVista('riesgo')">Riesgo</button>
                    <button :class="{ 'is-active': vistaActiva === 'tendencia' }" @click="seleccionarVista('tendencia')">Tendencia</button>
                    <button :class="{ 'is-active': vistaActiva === 'estadisticas' }" @click="seleccionarVista('estadisticas')">Estadísticas</button>
                </nav>

                <div class="filtros-fechas filtros-bloque">
                    <label>
                        Fecha inicio
                        <input id="fecha-inicio" name="fechaIni" type="date" x-model="filtros.fechaIni" @change="aplicarFiltros()">
                    </label>

                    <label>
                        Fecha fin
                        <input id="fecha-fin" name="fechaFin" type="date" x-model="filtros.fechaFin" @change="aplicarFiltros()">
                    </label>
                </div>

                <div class="filtros-bloque">
                    <label>
                        Planta
                        <select x-model="filtros.planta" @change="onCambioPlanta()">
                            <?php echo obtenerOpcionesPlantas($pdo); ?>
                        </select>
                    </label>

                    <label>
                        Equipo
                        <select id="select-equipo" x-model="filtros.equipo" @change="onCambioEquipo()">
                            <option value="" :disabled="vistaActiva === 'riesgo'" x-text="vistaActiva === 'riesgo' ? 'Selecciona un equipo' : 'Todos'"></option>
                            <template x-for="equipo in opcionesEquipos" :key="equipo">
                                <option :value="equipo" x-text="equipo"></option>
                            </template>
                        </select>
                    </label>

                    <label>
                        Programado
                        <select x-model="filtros.programado" @change="onCambioProgramado()">
                            <?php echo obtenerOpcionesProgramado(); ?>
                        </select>
                    </label>

                    <label>
                        Asignación
                        <select x-model="filtros.asignacion" @change="onCambioAsignacion()">
                            <option value="">Todas</option>
                            <template x-for="asignacion in opcionesAsignaciones" :key="asignacion">
                                <option :value="asignacion" x-text="asignacion"></option>
                            </template>
                        </select>
                    </label>

                    <label>
                        Código de TM
                        <select id="select-codigo" @change="agregarCodigoDesdeSelect($event.target)">
                            <option value="">Selecciona un código</option>
                            <template x-for="codigo in opcionesCodigosParaSelect(vistaActiva === 'riesgo')" :key="String(codigo.Codigo)">
                                <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                            </template>
                        </select>
                    </label>

                    <div class="chips-codigos__dropdown" x-show="filtros.codigos && filtros.codigos.length">
                        <button type="button" class="chips-codigos__toggle" @click="toggleChipsCodigos()" :aria-expanded="chipsCodigosAbiertos.toString()">
                            <span x-text="chipsCodigosAbiertos ? 'Ocultar TM seleccionado' : `TM seleccionado${filtros.codigos.length > 1 ? 's' : ''} (${filtros.codigos.length})`"></span>
                            <span class="chips-codigos__caret" aria-hidden="true" x-text="chipsCodigosAbiertos ? '▾' : '▸'"></span>
                        </button>
                        <div class="chips-codigos" x-show="chipsCodigosAbiertos" x-cloak>
                            <template x-for="codigo in filtros.codigos" :key="codigo">
                                <span class="chip-codigo" role="button" tabindex="0" @click="seleccionarCodigoRiesgo(codigo)" @keydown.enter.prevent="seleccionarCodigoRiesgo(codigo)" @keydown.space.prevent="seleccionarCodigoRiesgo(codigo)">
                                    <span x-text="etiquetaCodigo(codigo)"></span>
                                    <button type="button" class="chip-codigo__quitar" @click="quitarCodigoSeleccionado(codigo)" aria-label="Quitar TM">×</button>
                                </span>
                            </template>
                        </div>
                    </div>
                </div>

                <div class="filtros-bloque filtros-bloque--ponderacion">
                    <div class="ponderacion-controles">
                        <label class="ponderacion-campo">
                            Peso horas
                            <input id="peso-horas" name="pesoHoras" type="number" min="0" max="1" step="0.01" x-model.number="filtros.pesoHoras" @input="actualizarPesoEventos()">
                        </label>

                        <label class="ponderacion-campo">
                            Peso eventos
                            <input id="peso-eventos" name="pesoEventos" type="number" min="0" max="1" step="0.01" x-model.number="filtros.pesoEventos" @input="actualizarPesoHoras()">
                        </label>

                        <input class="ponderacion-slider" type="range" id="rango_peso" min="0" max="1" step="0.01" x-model="filtros.pesoEventos" @input="actualizarPesoHoras()">
                    </div>
                </div>

                <div class="panel-filtros__acciones">
                    <button type="button" id="boton-aplicar-pesos" @click="aplicarPesos()">Aplicar pesos</button>
                    <div class="panel-filtros__grupo-botones">
                            <button id="boton-limpiar" class="boton-limpiar-filtros" @click="limpiarFiltros()">
                            Limpiar filtros
                        </button>
                        <button id="boton-limpiar-codigos" class="boton-limpiar-codigos" @click="limpiarCodigosTM()">
                            Limpiar códigos de TM
                        </button>
                    </div>
                        <button class="boton-secundario" @click="vistaActiva = null; paso = 0; mensajeVista = '';">Cambiar gráfica</button>
                </div>
               
            </aside>

            <!-- Modal de exportación ubicado dentro del scope de Alpine -->
            <div
                class="modal-exportar"
                x-show="modalExportar.abierto"
                x-cloak 
                @keydown.escape.window="cerrarModalExportar()">

                <div class="modal-exportar__overlay" @click="cerrarModalExportar()"></div>

                <div class="modal-exportar__contenido">
                    <div class="modal-exportar__encabezado">
                        <h3>Exportar archivo CSV para Excel</h3>
                        <button type="button" class="modal-exportar__cerrar" @click="cerrarModalExportar()">x</button>
                    </div>

                    <div class="modal-exportar__body">
                        <div class="modal-exportar__grupo modal-exportar__grupo--comunes">
                            <h4>Filtros globales</h4>
                            <label>
                                Fecha inicio
                                <input type="date" x-model="modalExportar.comunes.fechaIni" @change="onCambioFechaExportacion()">
                            </label>
                            <label>
                                Fecha fin
                                <input type="date" x-model="modalExportar.comunes.fechaFin" @change="onCambioFechaExportacion()">
                            </label>
                            <div class="modal-exportar__pesos">
                                <label>
                                    Peso horas
                                    <input type="number" min="0" max="1" step="0.01" x-model.number="modalExportar.comunes.pesoHoras" @input="actualizarPesoHorasExportacion()">
                                </label>
                                <label>
                                    Peso eventos
                                    <input type="number" min="0" max="1" step="0.01" x-model.number="modalExportar.comunes.pesoEventos" @input="actualizarPesoEventosExportacion()">
                                </label>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo">
                            <h4>Ponderación</h4>
                            <label>
                                Planta
                                <select x-model="modalExportar.secciones.ponderacion.filtros.planta" @change="onCambioPlantaExportacion('ponderacion')">
                                    <?php echo obtenerOpcionesPlantas($pdo); ?>
                                </select>
                            </label>
                            <label>
                                Equipo
                                <select x-model="modalExportar.secciones.ponderacion.filtros.equipo" @change="onCambioEquipoExportacion('ponderacion')">
                                    <option value="">Todos</option>
                                    <template x-for="equipo in (modalExportar.opciones.ponderacion.equipos || [])" :key="equipo">
                                        <option :value="equipo" x-text="equipo"></option>
                                    </template>
                                </select>
                            </label>
                            <label>
                                Programado
                                <select x-model="modalExportar.secciones.ponderacion.filtros.programado">
                                    <?php echo obtenerOpcionesProgramado(); ?>
                                </select>
                            </label>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                                <h4>Riesgo</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportar.secciones.riesgo.filtros.planta" @change="onCambioPlantaExportacion('riesgo')">
                                        <?php echo obtenerOpcionesPlantas($pdo); ?>
                                    </select>
                                </label>
                                <label>
                                    Equipo
                                    <select x-model="modalExportar.secciones.riesgo.filtros.equipo" @change="onCambioEquipoExportacion('riesgo')">
                                        <option value="">Todos</option>
                                        <template x-for="equipo in (modalExportar.opciones.riesgo.equipos || [])" :key="equipo">
                                            <option :value="equipo" x-text="equipo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Programado
                                    <select x-model="modalExportar.secciones.riesgo.filtros.programado">
                                        <?php echo obtenerOpcionesProgramado(); ?>
                                    </select>
                                </label>
                                    <label>
                                    TM
                                    <select x-model="modalExportar.secciones.riesgo.filtros.codigo" @change="onCambioCodigoExportacion('riesgo', $event.target.value)">
                                        <option value="">Selecciona un TM</option>
                                        <option value="__TODOS__">Todos los TM</option>
                                        <template x-for="codigo in opcionesCodigosParaExportacion('riesgo')" :key="String(codigo.Codigo)">
                                            <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                                        </template>
                                    </select>
                                </label>
                            </div>
                            <div class="modal-exportar__chips-panel">
                                <div class="chips-codigos" x-show="modalExportar.secciones.riesgo.filtros.codigos && modalExportar.secciones.riesgo.filtros.codigos.length">
                                    <template x-for="codigo in modalExportar.secciones.riesgo.filtros.codigos" :key="codigo">
                                        <span class="chip-codigo">
                                            <span x-text="codigo"></span>
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('riesgo', codigo)" aria-label="Quitar TM">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                                <h4>Estadísticas</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.planta" @change="onCambioPlantaExportacion('estadisticas')">
                                        <?php echo obtenerOpcionesPlantas($pdo); ?>
                                    </select>
                                </label>
                                <label>
                                    Equipo
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.equipo" @change="onCambioEquipoExportacion('estadisticas')">
                                        <option value="">Todos</option>
                                        <template x-for="equipo in (modalExportar.opciones.estadisticas.equipos || [])" :key="equipo">
                                            <option :value="equipo" x-text="equipo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Programado
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.programado">
                                        <?php echo obtenerOpcionesProgramado(); ?>
                                    </select>
                                </label>
                                <label>
                                    TM
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.codigo" @change="onCambioCodigoExportacion('estadisticas', $event.target.value)">
                                        <option value="">Selecciona un TM</option>
                                        <option value="__TODOS__">Todos los TM</option>
                                        <template x-for="codigo in opcionesCodigosParaExportacion('estadisticas')" :key="String(codigo.Codigo)">
                                            <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Tipo
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.tipoEstadistica">
                                        <option value="ambos">Ambos</option>
                                        <option value="downtime">Downtime</option>
                                        <option value="uptime">Uptime</option>
                                    </select>
                                </label>
                            </div>
                            <div class="modal-exportar__chips-panel">
                                <div class="chips-codigos" x-show="modalExportar.secciones.estadisticas.filtros.codigos && modalExportar.secciones.estadisticas.filtros.codigos.length">
                                    <template x-for="codigo in modalExportar.secciones.estadisticas.filtros.codigos" :key="codigo">
                                        <span class="chip-codigo">
                                            <span x-text="codigo"></span>
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('estadisticas', codigo)" aria-label="Quitar TM">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="panel-filtros__acciones">
                            <button type="button" @click="descargarCsvDesdeModal()">Exportar CSV</button>
                            <button type="button" class="boton-secundario" @click="cerrarModalExportar()">Cerrar</button>
                        </div>
                    </div>
                </div>
                </div>

            <div
                class="modal-exportar"
                x-show="modalExportarReporte.abierto"
                x-cloak
                @keydown.escape.window="cerrarModalExportarReporte()">

                <div class="modal-exportar__overlay" @click="cerrarModalExportarReporte()"></div>

                <div class="modal-exportar__contenido">
                    <div class="modal-exportar__encabezado">
                        <h3>Exportar reporte PDF</h3>
                        <button type="button" class="modal-exportar__cerrar" @click="cerrarModalExportarReporte()">x</button>
                    </div>

                    <div class="modal-exportar__body">
                        <div class="modal-exportar__grupo modal-exportar__grupo--comunes">
                            <h4>Filtros globales</h4>
                            <label>
                                Fecha inicio
                                <input type="date" x-model="modalExportarReporte.comunes.fechaIni" @change="onCambioFechaExportacion('reporte')">
                            </label>
                            <label>
                                Fecha fin
                                <input type="date" x-model="modalExportarReporte.comunes.fechaFin" @change="onCambioFechaExportacion('reporte')">
                            </label>
                            <div class="modal-exportar__pesos">
                                <label>
                                    Peso horas
                                    <input type="number" min="0" max="1" step="0.01" x-model.number="modalExportarReporte.comunes.pesoHoras" @input="actualizarPesoHorasExportacion('reporte')">
                                </label>
                                <label>
                                    Peso eventos
                                    <input type="number" min="0" max="1" step="0.01" x-model.number="modalExportarReporte.comunes.pesoEventos" @input="actualizarPesoEventosExportacion('reporte')">
                                </label>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--comunes">
                            <h4>Opciones PDF</h4>
                            <label>
                                <span>Incluir gráficas</span>
                                <select x-model="modalExportarReporte.opcionesPdf.incluirGraficas">
                                    <option :value="true">Sí</option>
                                    <option :value="false">No</option>
                                </select>
                            </label>
                            <label>
                                Formato de imagen
                                <select x-model="modalExportarReporte.opcionesPdf.mimeImagen">
                                    <option value="image/png">PNG</option>
                                    <option value="image/jpeg">JPEG</option>
                                </select>
                            </label>
                        </div>

                        <div class="modal-exportar__grupo">
                            <h4>Ponderación</h4>
                            <label>
                                Planta
                                <select x-model="modalExportarReporte.secciones.ponderacion.filtros.planta" @change="onCambioPlantaExportacion('ponderacion', 'reporte')">
                                    <?php echo obtenerOpcionesPlantas($pdo); ?>
                                </select>
                            </label>
                            <label>
                                Equipo
                                <select x-model="modalExportarReporte.secciones.ponderacion.filtros.equipo" @change="onCambioEquipoExportacion('ponderacion', 'reporte')">
                                    <option value="">Todos</option>
                                    <template x-for="equipo in (modalExportarReporte.opciones.ponderacion.equipos || [])" :key="equipo">
                                        <option :value="equipo" x-text="equipo"></option>
                                    </template>
                                </select>
                            </label>
                            <label>
                                Programado
                                <select x-model="modalExportarReporte.secciones.ponderacion.filtros.programado">
                                    <?php echo obtenerOpcionesProgramado(); ?>
                                </select>
                            </label>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                            <h4>Riesgo</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportarReporte.secciones.riesgo.filtros.planta" @change="onCambioPlantaExportacion('riesgo', 'reporte')">
                                        <?php echo obtenerOpcionesPlantas($pdo); ?>
                                    </select>
                                </label>
                                <label>
                                    Equipo
                                    <select x-model="modalExportarReporte.secciones.riesgo.filtros.equipo" @change="onCambioEquipoExportacion('riesgo', 'reporte')">
                                        <option value="">Todos</option>
                                        <template x-for="equipo in (modalExportarReporte.opciones.riesgo.equipos || [])" :key="equipo">
                                            <option :value="equipo" x-text="equipo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Programado
                                    <select x-model="modalExportarReporte.secciones.riesgo.filtros.programado">
                                        <?php echo obtenerOpcionesProgramado(); ?>
                                    </select>
                                </label>
                                <label>
                                    TM
                                    <select x-model="modalExportarReporte.secciones.riesgo.filtros.codigo" @change="onCambioCodigoExportacion('riesgo', $event.target.value, 'reporte')">
                                        <option value="">Selecciona un TM</option>
                                        <option value="__TODOS__">Todos los TM</option>
                                        <template x-for="codigo in opcionesCodigosParaExportacionReporte('riesgo')" :key="String(codigo.Codigo)">
                                            <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                                        </template>
                                    </select>
                                </label>
                            </div>
                            <div class="modal-exportar__chips-panel">
                                <div class="chips-codigos" x-show="modalExportarReporte.secciones.riesgo.filtros.codigos && modalExportarReporte.secciones.riesgo.filtros.codigos.length">
                                    <template x-for="codigo in modalExportarReporte.secciones.riesgo.filtros.codigos" :key="codigo">
                                        <span class="chip-codigo">
                                            <span x-text="codigo"></span>
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('riesgo', codigo, 'reporte')" aria-label="Quitar TM">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                            <h4>Tendencia</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportarReporte.secciones.tendencia.filtros.planta" @change="onCambioPlantaExportacion('tendencia', 'reporte')">
                                        <?php echo obtenerOpcionesPlantas($pdo); ?>
                                    </select>
                                </label>
                                <label>
                                    Equipo
                                    <select x-model="modalExportarReporte.secciones.tendencia.filtros.equipo" @change="onCambioEquipoExportacion('tendencia', 'reporte')">
                                        <option value="">Todos</option>
                                        <template x-for="equipo in (modalExportarReporte.opciones.tendencia.equipos || [])" :key="equipo">
                                            <option :value="equipo" x-text="equipo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Programado
                                    <select x-model="modalExportarReporte.secciones.tendencia.filtros.programado">
                                        <?php echo obtenerOpcionesProgramado(); ?>
                                    </select>
                                </label>
                                <label>
                                    TM
                                    <select x-model="modalExportarReporte.secciones.tendencia.filtros.codigo" @change="onCambioCodigoExportacion('tendencia', $event.target.value, 'reporte')">
                                        <option value="">Selecciona un TM</option>
                                        <template x-for="codigo in opcionesCodigosParaExportacionReporte('tendencia')" :key="String(codigo.Codigo)">
                                            <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                                        </template>
                                    </select>
                                </label>
                            </div>
                            <div class="modal-exportar__chips-panel">
                                <div class="chips-codigos" x-show="modalExportarReporte.secciones.tendencia.filtros.codigos && modalExportarReporte.secciones.tendencia.filtros.codigos.length">
                                    <template x-for="codigo in modalExportarReporte.secciones.tendencia.filtros.codigos" :key="codigo">
                                        <span class="chip-codigo">
                                            <span x-text="codigo"></span>
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('tendencia', codigo, 'reporte')" aria-label="Quitar TM">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                            <h4>Estadísticas</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportarReporte.secciones.estadisticas.filtros.planta" @change="onCambioPlantaExportacion('estadisticas', 'reporte')">
                                        <?php echo obtenerOpcionesPlantas($pdo); ?>
                                    </select>
                                </label>
                                <label>
                                    Equipo
                                    <select x-model="modalExportarReporte.secciones.estadisticas.filtros.equipo" @change="onCambioEquipoExportacion('estadisticas', 'reporte')">
                                        <option value="">Todos</option>
                                        <template x-for="equipo in (modalExportarReporte.opciones.estadisticas.equipos || [])" :key="equipo">
                                            <option :value="equipo" x-text="equipo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Programado
                                    <select x-model="modalExportarReporte.secciones.estadisticas.filtros.programado">
                                        <?php echo obtenerOpcionesProgramado(); ?>
                                    </select>
                                </label>
                                <label>
                                    TM
                                    <select x-model="modalExportarReporte.secciones.estadisticas.filtros.codigo" @change="onCambioCodigoExportacion('estadisticas', $event.target.value, 'reporte')">
                                        <option value="">Selecciona un TM</option>
                                        <option value="__TODOS__">Todos los TM</option>
                                        <template x-for="codigo in opcionesCodigosParaExportacionReporte('estadisticas')" :key="String(codigo.Codigo)">
                                            <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                                        </template>
                                    </select>
                                </label>
                                <label>
                                    Tipo
                                    <select x-model="modalExportarReporte.secciones.estadisticas.filtros.tipoEstadistica">
                                        <option value="ambos">Ambos</option>
                                        <option value="downtime">Downtime</option>
                                        <option value="uptime">Uptime</option>
                                    </select>
                                </label>
                            </div>
                            <div class="modal-exportar__chips-panel">
                                <div class="chips-codigos" x-show="modalExportarReporte.secciones.estadisticas.filtros.codigos && modalExportarReporte.secciones.estadisticas.filtros.codigos.length">
                                    <template x-for="codigo in modalExportarReporte.secciones.estadisticas.filtros.codigos" :key="codigo">
                                        <span class="chip-codigo">
                                            <span x-text="codigo"></span>
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('estadisticas', codigo, 'reporte')" aria-label="Quitar TM">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="panel-filtros__acciones">
                            <button type="button" @click="exportarReporteDesdeModal()">Exportar reporte PDF</button>
                            <button type="button" class="boton-secundario" @click="cerrarModalExportarReporte()">Cerrar</button>
                        </div>
                    </div>
                </div>
            </div>
            </aside>
        </div>

    </body>




</html>