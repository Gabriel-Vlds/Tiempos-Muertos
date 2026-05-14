<?php
require_once 'includes/db.php';
require_once 'includes/helpers.php';
// Inicializar conexión PDO para usar en funciones helper
$pdo = getDB();
?>

<!DOCTYPE html>
<html lang="es">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Análisis de Tiempos Muertos</title>
        <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%231f2937'/%3E%3Ctext x='50%25' y='56%25' text-anchor='middle' font-size='34' fill='white' font-family='Arial, sans-serif'%3ETM%3C/text%3E%3C/svg%3E">
        <link rel="stylesheet" href="assets/css/styles.css">

        <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
        <script src="assets/js/app.js"></script>
        <script src="https://cdn.jsdelivr.net/npm/alpinejs@3.13.3/dist/cdn.min.js" defer></script>
    </head>

    <body>
        <div class="dashboard" x-data="dashboard()" x-init="init()">
        <header>
            <h1>Analisis tiempos muertos</h1>
        </header>

        <!--Filtros globales-->
    <section class="filtros">
        <div class="filtros-fechas">
            <label>
                Fecha inicio:
                <input id="fecha-inicio" name="fechaIni" type="date" x-model="filtros.fechaIni">
            </label>
            
            <label>
                Fecha fin:
                <input id="fecha-fin" name="fechaFin" type="date" x-model="filtros.fechaFin">
            </label>
        </div>

        <div class="filtros-controles">
            <div class="filtros-pesos">
                <label>
                    Peso horas:
                    <input id="peso-horas" name="pesoHoras" type="number" min="0" max="1" step="0.01" x-model.number="filtros.pesoHoras" @input="actualizarPesoEventos()">
                </label>
                <input type="range" id="rango_peso" min="0" max="1" step="0.01" x-model="filtros.pesoEventos" @input="actualizarPesoHoras()"></input>
                <label>
                    Peso eventos:
                    <input id="peso-eventos" name="pesoEventos" type="number" min="0" max="1" step="0.01" x-model.number="filtros.pesoEventos" @input="actualizarPesoHoras()">
                    <button id="boton-aplicar" @click="cargarPonderacion()">Aplicar</button>
                </label>
            </div>
        </div>

        <div>
            <select name="equipo" @change="(e) => { const v = e.target.value.split('|'); seleccion.planta = v[0] || null; seleccion.mini = v[1] || null; seleccion.equipo = v[2] || null; }">
                <option value="">-- Seleccionar equipo --</option>
                <?php  echo obtenerOpcionesEquipos($pdo);?>
            </select>
        </div>
    </section>

    <!--Breadcrumb del drill down-->
    <nav class="breadcrumb" x-show="paso > 1">
        <button @click="volverA(1)">Ponderacion</button>
        <span x-show="paso >= 2"> </span>
        <button x-show="paso >= 2" @click="volverA(2)">
            Riesgo <span x-text="seleccion.equipo"></span>
       </button>
            <span x-show="paso >= 3">  </span>
            <button x-show="paso >= 3" @click="volverA(3)">
                <span x-text="paso === 3 ? 'Tendencia' : 'Estadísticas'"></span>
                <span x-text="seleccion.codigo"></span>
            </button>
        </nav>

    <!--Ponderacion-->
    <section x-show="paso === 1" class="seccion-grafica">
        <h2>Top 20 equipos tiempos muertos</h2>
        <canvas id="chart-ponderacion" width="1200" height="600"></canvas>
        <button id="descargar-ponderacion">
            <i class="fa-solid fa-file-arrow-down"></i>
        </button>
    </section>

    <!--Grafica riesgo-->
    <section x-show="paso === 2" class="seccion-grafica">
        <h2> Riesgo por codigo de falla</h2>
        <canvas id="chart-riesgo" width="1200" height="600"></canvas>
        <button id="descargar-riesgo">
            <i class="fa-solid fa-file-arrow-down"></i>
        </button>
        <div x-show="seleccion.codigo" class="acciones-codigo">
            <p>Codigo seleccionado: <strong x-text="seleccion.codigo"></strong></p>
            <button @click="irPaso(3)">Ver Tendencias</button>
            <button @click="irPaso(4)">Ver estadisticas</button>
        </div>
    </section>

    <!--Tendencia-->
    <section x-show="paso === 3" class="seccion-grafica">
        <h2>Tendencia del codigo</h2>
        <canvas id="chart-tendencia" width="1200" height="600"></canvas>
        <button id="descargar-tendencia">
            <i class="fa-solid fa-file-arrow-down"></i>
        </button>
        <h3>Uptime VS Downtime</h3>
        <canvas id="chart-uptime" width="1200" height="600"></canvas>
    </section>

    <!--Estadisticas-->
    <section x-show="paso === 4" class="seccion-grafica">
        <h2>Estadisticas del codigo <span x-text="seleccion.codigo"></span></h2>
        <h3>Distribucion Downtime</h3>
        <canvas id="chart-hist-downtime" width="1200" height="600"></canvas>
        <button id="descargar-estadisticas">
            <i class="fa-solid fa-file-arrow-down"></i>
        </button>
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
        <h3>Distribucion de Uptime</h3>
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
    </div>

    </body>




</html>