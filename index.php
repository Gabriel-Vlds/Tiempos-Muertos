<?php
require_once 'includes/db.php';
require_once 'includes/helpers.php';
// Abre la conexión al inicio para construir los select y dejar listos los filtros antes de pintar la pantalla.
$pdo = getDB();
?>

<!DOCTYPE html>
<html lang="es">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Análisis de Tiempos Muertos</title>
        <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231f2937'/%3E%3Ctext x='50%25' y='56%25' text-anchor='middle' font-size='34' fill='white' font-family='Arial, sans-serif'%3ETM%3C/text%3E%3C/svg%3E">
        <link rel="stylesheet" href="assets/css/styles.css?v=<?php echo filemtime(__DIR__ . '/assets/css/styles.css'); ?>">

        <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
        <script src="assets/js/app.js?v=<?php echo filemtime(__DIR__ . '/assets/js/app.js'); ?>"></script>
        <script src="https://cdn.jsdelivr.net/npm/alpinejs@3.13.3/dist/cdn.min.js" defer></script>
    </head>

    <body>
        <div class="dashboard" x-data="dashboard()" x-init="init()">
            <main class="dashboard-main">
                 <!-- == Cabecera y navegación ==
                     Contiene el título, el estado de la vista y las acciones que acompañan todo el recorrido. -->
                <header class="dashboard-header">
                    <div>   
                        <h1>Analisis tiempos muertos</h1>
                        <p class="dashboard-subtitle">Selecciona una gráfica, luego ajusta los filtros del panel derecho para regenerarla.</p>
                    </div>
                    <div class="botones-dashboard">
                        <button class="boton-secundario" x-show="vistaActiva" @click="volverAlMenu()">Volver al menú</button>
                        <button id="boton-exportar"  @click="abrirModalExportar()">Exportar CSV</button>
                    </div>
                </header>

                 <!-- == Menú de gráficas ==
                     Es la pantalla de entrada: aquí el usuario elige qué análisis quiere abrir primero. -->
                <section class="menu-graficas" x-show="!vistaActiva">
                    <div class="menu-graficas__intro">
                        <h2>Elige el tipo de gráfica</h2>
                        <p>Elige que tipo de grafica quieres generar sobre los datos de tiempos muertos..</p>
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
                                            <span></span><span></span><span></span><span></span><span></span>
                                        </div>
                                    </template>
                                    <template x-if="vista.id === 'tendencia'">
                                        <div class="preview-line">
                                            <span class="preview-line__trace"></span>
                                            <span class="preview-line__point preview-line__point--1"></span>
                                            <span class="preview-line__point preview-line__point--2"></span>
                                            <span class="preview-line__point preview-line__point--3"></span>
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

                 <!-- == Navegación de vistas ==
                     Permite saltar entre pasos cuando ya hay contexto cargado y se necesita cambiar de enfoque. -->
                <nav class="breadcrumb" x-show="vistaActiva">
                    <button @click="seleccionarVista('ponderacion')">Ponderación</button>
                    <button @click="seleccionarVista('riesgo')">Riesgo</button>
                    <button @click="seleccionarVista('tendencia')">Tendencia</button>
                    <button @click="seleccionarVista('estadisticas')">Estadísticas</button>
                </nav>

                <section class="mensaje-vista" x-show="mensajeVista">
                    <p x-text="mensajeVista"></p>
                </section>

                 <!-- == Vista de ponderación ==
                     Muestra el ranking inicial para ubicar qué equipos concentran más tiempo perdido. -->
                <section x-show="vistaActiva === 'ponderacion' && !mensajeVista" class="seccion-grafica">
                    <div class="seccion-grafica__encabezado">
                        <h2>Top equipos tiempos muertos</h2>
                        <button id="descargar-ponderacion">Descargar</button>
                    </div>
                    <canvas id="chart-ponderacion" width="1200" height="600"></canvas>
                </section>

                 <!-- == Vista de riesgo ==
                     Baja al detalle de los códigos para ver qué fallas empujan el comportamiento del equipo. -->
                <section x-show="vistaActiva === 'riesgo' && !mensajeVista" class="seccion-grafica">
                    <div class="seccion-grafica__encabezado">
                        <h2>Riesgo por codigo de falla</h2>
                        <button id="descargar-riesgo">Descargar</button>
                    </div>
                    <canvas id="chart-riesgo" width="1200" height="600"></canvas>
                    <div x-show="filtros.codigo" class="acciones-codigo">
                        <p>Codigo seleccionado: <strong x-text="obtenerCodigoSeleccionado().codigo"></strong></p>
                        <button @click="irPaso(3)">Ver Tendencias</button>
                        <button @click="irPaso(4)">Ver estadisticas</button>
                    </div>
                </section>

                 <!-- == Vista de tendencia ==
                     Resume la evolución en el tiempo para entender si el problema sube, baja o se repite. -->
                <section x-show="vistaActiva === 'tendencia' && !mensajeVista" class="seccion-grafica">
                    <div class="seccion-grafica__encabezado">
                        <h2>Tendencia del codigo <span x-text="obtenerCodigoSeleccionado().codigo"></span></h2>
                        <button id="descargar-tendencia">Descargar</button>
                    </div>
                    <canvas id="chart-tendencia" width="1200" height="600"></canvas>
                    <div class="seccion-grafica__encabezado">
                        <h3>Uptime VS Downtime</h3>
                        <button id="descargar-uptime-vs-downtime">Descargar</button>
                    </div>
                    <canvas id="chart-uptime" width="1200" height="600"></canvas>
                </section>

                 <!-- == Vista de estadísticas ==
                     Presenta la distribución de tiempos para revisar la forma del comportamiento, no solo su volumen. -->
                <section x-show="vistaActiva === 'estadisticas' && !mensajeVista" class="seccion-grafica">
                    <div class="seccion-grafica__encabezado">
                        <h2>Estadisticas del codigo <span x-text="obtenerCodigoSeleccionado().codigo"></span></h2>
                        <button id="descargar-estadisticas">Descargar</button>
                    </div>
                    <h3>Distribucion Downtime</h3>
                    <canvas id="chart-hist-downtime" width="1200" height="600"></canvas>
                    <table class="tabla-intervalos" x-show="datosEstadisticas.downtime && datosEstadisticas.downtime.bins && datosEstadisticas.downtime.bins.length">
                        <thead>
                            <tr>
                                <th>Intervalo</th>
                                <th>Frecuencia</th>
                                <th>Densidad</th>
                                <th>Densidad acumulada</th>
                            </tr>
                        </thead>
                        <tbody>
                            <template x-for="bin in datosEstadisticas.downtime.bins" :key="bin.inicio + '-' + bin.fin">
                                <tr>
                                    <td><span x-text="bin.inicio.toFixed(2) + ' - ' + bin.fin.toFixed(2)"></span></td>
                                    <td><span x-text="bin.frecuencia"></span></td>
                                    <td><span x-text="bin.densidad.toFixed(4)"></span></td>
                                    <td><span x-text="bin.densidadAcumulada.toFixed(4)"></span></td>
                                </tr>
                            </template>
                        </tbody>
                    </table>
                    <div class="seccion-grafica__encabezado seccion-grafica__encabezado--subtitulo">
                        <h3>Distribucion de Uptime</h3>
                        <button id="descargar-uptime">Descargar</button>
                    </div>
                    <canvas id="chart-hist-uptime" width="1200" height="600"></canvas>
                    <table class="tabla-intervalos" x-show="datosEstadisticas.uptime && datosEstadisticas.uptime.bins && datosEstadisticas.uptime.bins.length">
                        <thead>
                            <tr>
                                <th>Intervalo</th>
                                <th>Frecuencia</th>
                                <th>Densidad</th>
                                <th>Densidad acumulada</th>
                            </tr>
                        </thead>
                        <tbody>
                            <template x-for="bin in datosEstadisticas.uptime.bins" :key="bin.inicio + '-' + bin.fin">
                                <tr>
                                    <td><span x-text="bin.inicio.toFixed(2) + ' - ' + bin.fin.toFixed(2)"></span></td>
                                    <td><span x-text="bin.frecuencia"></span></td>
                                    <td><span x-text="bin.densidad.toFixed(4)"></span></td>
                                    <td><span x-text="bin.densidadAcumulada.toFixed(4)"></span></td>
                                </tr>
                            </template>
                        </tbody>
                    </table>
                </section>
            </main>

                 <!-- == Panel de filtros ==
                     Mantiene los controles persistentes que ajustan la consulta sin cambiar de vista. -->
            <aside class="panel-filtros">
                <div class="panel-filtros__encabezado">
                    <h2>Filtros</h2>
                </div>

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
                        <select id="select-equipo" x-model="filtros.equipo" @change="onCambioEquipo(); cargarOpcionesCodigos()">
                            <option value="">Todos</option>
                        </select>
                    </label>

                    <label>
                        Programado
                        <select x-model="filtros.programado" @change="onCambioProgramado()">
                            <?php echo obtenerOpcionesProgramado(); ?>
                        </select>
                    </label>

                    <label>
                        Codigo de error
                        <select id="select-codigo" @change="agregarCodigoDesdeSelect($event.target)">
                            <option value="">Selecciona un código</option>
                            <option value="__TODOS__">Todos los codigos</option>
                            <template x-for="codigo in opcionesCodigos" :key="codigo.Codigo">
                                <option :value="codigo.Codigo" x-text="codigo.Descripcion ? `${codigo.Codigo} - ${codigo.Descripcion}` : codigo.Codigo"></option>
                            </template>
                        </select>
                    </label>

                    <div class="chips-codigos" x-show="filtros.codigos && filtros.codigos.length">
                        <template x-for="codigo in filtros.codigos" :key="codigo">
                            <span class="chip-codigo" role="button" tabindex="0" @click="seleccionarCodigoRiesgo(codigo)" @keydown.enter.prevent="seleccionarCodigoRiesgo(codigo)" @keydown.space.prevent="seleccionarCodigoRiesgo(codigo)">
                                <span x-text="etiquetaCodigo(codigo)"></span>
                                <button type="button" class="chip-codigo__quitar" @click="quitarCodigoSeleccionado(codigo)" aria-label="Quitar código">×</button>
                            </span>
                        </template>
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
                    <button id="boton-limpiar" @click="limpiarFiltros()">Limpiar filtros</button>
                    <button class="boton-secundario" @click="vistaActiva = null; paso = 0; mensajeVista = '' ;">Cambiar gráfica</button>
                </div>
               
                    </div>
                </div>
                <div
                class="modal-exportar"
                x-show="modalExportar.abierto"
                x-cloak 
                @keydown.escape.window="cerrarModalExportar()">

                <div class="modal-exportar__overlay" @click="cerrarModalExportar()"></div>

                <div class="modal-exportar__contenido">
                    <div class="modal-exportar__encabezado">
                        <h3>Exportar CSV unificado</h3>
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
                            <h4>Ponderacion</h4>
                            <label>
                                Planta
                                <select x-model="modalExportar.secciones.ponderacion.filtros.planta" @change="onCambioPlantaExportacion('ponderacion')">
                                    <option value="">Todas</option>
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
                                        <option value="">Todas</option>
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
                                    Código de falla
                                    <select @change="onCambioCodigoExportacion('riesgo', $event.target.value)">
                                        <option value="">Selecciona un código</option>
                                        <option value="__TODOS__">Todos los códigos</option>
                                        <template x-for="codigo in (modalExportar.opciones.riesgo.codigos || [])" :key="codigo.Codigo">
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
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('riesgo', codigo)" aria-label="Quitar código">×</button>
                                        </span>
                                    </template>
                                </div>
                            </div>
                        </div>

                        <div class="modal-exportar__grupo modal-exportar__grupo--codigos">
                            <h4>Estadisticas</h4>
                            <div class="modal-exportar__grupo-filtros">
                                <label>
                                    Planta
                                    <select x-model="modalExportar.secciones.estadisticas.filtros.planta" @change="onCambioPlantaExportacion('estadisticas')">
                                        <option value="">Todas</option>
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
                                    Código de error
                                    <select @change="onCambioCodigoExportacion('estadisticas', $event.target.value)">
                                        <option value="">Selecciona un código</option>
                                        <option value="__TODOS__">Todos los códigos</option>
                                        <template x-for="codigo in (modalExportar.opciones.estadisticas.codigos || [])" :key="codigo.Codigo">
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
                                            <button type="button" class="chip-codigo__quitar" @click.stop="quitarCodigoExportacion('estadisticas', codigo)" aria-label="Quitar código">×</button>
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
            </aside>
        </div>

    </body>




</html>