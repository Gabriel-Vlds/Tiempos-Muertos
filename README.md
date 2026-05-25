# Tiempos Muertos - Dashboard de Análisis

## Descripción General

La aplicación funciona como un panel de análisis con navegación progresiva: comenzando con un ranking de equipos, bajando a códigos de falla específicos, visualizando tendencias mensuales y terminando con distribuciones estadísticas de downtime y uptime.

## Cómo Funciona

### Flujo Principal

1. **Ponderación de Equipos** (Paso 1)
   - Muestra un ranking de los 20 equipos con mayor impacto
   - Calcula el impacto combinando horas de inactividad y número de eventos
   - Permite ajustar los pesos de estos dos factores en tiempo real
   - Filtros por rango de fechas

2. **Riesgo por Código de Falla** (Paso 2)
   - Al seleccionar un equipo, se muestran sus códigos de falla
   - Gráfico de dispersión: eje X = horas de inactividad, eje Y = número de eventos
   - Identifica qué códigos de falla son más críticos

3. **Tendencia y Comparación** (Paso 3)
   - Gráfico de tendencia mensual del código seleccionado
   - Gráfico apilado de downtime vs uptime por mes
   - Permite ver si el problema está mejorando o empeorando

4. **Estadísticas Detalladas** (Paso 4)
   - Histogramas de distribución de downtime y uptime
   - Tablas con densidad de probabilidad acumulada
   - Útil para análisis estadístico y predicción

### Arquitectura Técnica

**Frontend:**
- HTML5 con Alpine.js para estado reactivo
- Chart.js para gráficos interactivos
- CSS personalizado sin frameworks externos
- SPA (Single Page Application) sin proceso de compilación

**Backend:**
- PHP 8.x con POO y manejo de errores
- MySQL con PDO para consultas seguras
- Endpoints RESTful devolviendo JSON
- Validación de parámetros en todos los endpoints

**Base de Datos:**
- Tabla principal: `tm_uptime`
- Contiene registros de cada evento de inactividad
- Campos: fecha, planta, equipo, código de falla, horas, uptime, etc.
- Particionada por planta para optimizar consultas

## Stack Técnico

- **Servidor**: PHP 8.x + Apache/servidor web
- **Base de Datos**: MySQL 8.x
- **Frontend**: HTML5, CSS3, JavaScript (ES6+)
- **Librerías Frontend**: Alpine.js 3.x, Chart.js 4.x
- **Persistencia**: PDO (PHP Data Objects)

## Estructura del Proyecto

```
tiempos_muertos/
├── index.php               Página principal de la aplicación
├── README.md              Documentación del proyecto
├── QUICKSTART.md          Guía de inicio rápido
├── SECURITY_AUDIT.md      Análisis de seguridad y código muerto
├── api/
│   ├── ponderacion.php    Ranking de equipos por riesgo
│   ├── riesgo.php         Códigos de falla por equipo
│   ├── tendencia.php      Datos mensuales por código
│   ├── uptime_vs_downtime.php  Comparación uptime vs downtime
│   ├── estadisticas_downtime.php  Histograma de downtime
│   └── estadisticas_uptime.php    Histograma de uptime
├── assets/
│   ├── css/
│   │   └── styles.css    Estilos del dashboard
│   └── js/
│       └── app.js        Estado y lógica de Alpine.js
├── includes/
│   ├── config.php        Credenciales de BD (no versionado)
│   ├── config.example.php  Plantilla de configuración
│   ├── db.php            Fábrica de conexión PDO
│   ├── helpers.php       Validación y respuestas JSON
│   └── stats.php         Cálculos estadísticos
└── prompt.md             Contexto para Copilot
```

## Endpoints API

### GET /api/ponderacion.php
Calcula el ranking de equipos por riesgo combinado.

**Parámetros:**
- `fechaIni`: Fecha inicio (YYYY-MM-DD)
- `fechaFin`: Fecha fin (YYYY-MM-DD)
- `pesoHoras`: Peso para horas de inactividad (0-1)
- `pesoEventos`: Peso para cantidad de eventos (0-1)

**Respuesta:**
```json
[
  {
    "Planta": "San Jose 1",
    "Mini": "San Jose 1 Mini 1",
    "Equipo": "Prensa/Linea 1",
    "TotalHoras": 986.24,
    "TotalEventos": 943,
    "Ponderacion": 0.9757
  }
]
```

### GET /api/riesgo.php
Obtiene códigos de falla para un equipo específico.

**Parámetros:**
- `fechaIni`: Fecha inicio
- `fechaFin`: Fecha fin
- `planta`: Nombre de planta
- `mini`: Sub-planta
- `equipo`: Máquina específica

**Respuesta:**
```json
[
  {
    "Codigo": "D202",
    "Descripcion": "Sensor desalineado",
    "TotalHoras": 81.41,
    "TotalEventos": 69
  }
]
```

### GET /api/tendencia.php
Tendencia mensual de un código de falla específico.

**Parámetros:**
- `planta`, `mini`, `equipo`: Ubicación del equipo
- `codigo`: Código de falla
- `descripcion`: Descripción de la falla
- `fechaIni`, `fechaFin`: Rango de fechas

**Respuesta:**
```json
[
  {
    "Mes": 1,
    "NombreMes": "Jan",
    "TotalHoras": 12.13
  }
]
```

### GET /api/uptime_vs_downtime.php
Comparación de uptime vs downtime por mes.

**Parámetros:**
- `planta`, `mini`, `equipo`: Ubicación del equipo
- `fechaIni`, `fechaFin`: Rango de fechas

**Respuesta:**
```json
[
  {
    "Mes": 1,
    "NombreMes": "Jan",
    "Codigo": "D202",
    "TotalHoras": 12.13
  }
]
```

### GET /api/estadisticas_downtime.php
Histograma de distribución de downtime.

**Parámetros:** planta, mini, equipo, codigo, descripcion, fechaIni, fechaFin

**Respuesta:**
```json
{
  "bins": [
    {
      "inicio": 0.0,
      "fin": 2.5,
      "frecuencia": 15,
      "densidad": 0.0234,
      "densidadAcumulada": 0.0234
    }
  ]
}
```

### GET /api/estadisticas_uptime.php
Histograma de distribución de uptime. Misma estructura que estadisticas_downtime.php.

### GET /api/exportar_excel.php
Exporta a un archivo CSV compatible con Excel una de las vistas del dashboard.

**Parámetros:**
- `vista`: `ponderacion`, `riesgo`, `tendencia`, `uptime_vs_downtime`, `estadisticas_downtime` o `estadisticas_uptime`
- Los filtros son los mismos que usa el endpoint JSON correspondiente a esa vista

**Notas:**
- El endpoint consulta MySQL directamente, sin datos mock.
- El archivo se descarga como `.csv` con separador `;` para que Excel lo abra correctamente.

## Validación y Seguridad

- Todos los parámetros se validan antes de usar
- Fechas se validan con formato YYYY-MM-DD
- Consultas SQL usan prepared statements con PDO
- Respuestas JSON se escapan correctamente
- Errores se reportan sin exponer detalles internos del servidor

## Cambios Recientes

### Fix: Tendencia y Uptime vs Downtime

Los endpoints `tendencia.php` y `uptime_vs_downtime.php` estaban filtrando por año actual usando `YEAR(CURDATE())`, lo que causaba que no devolvieran datos cuando la base de datos contenía información de años anteriores.

**Solución aplicada:**
- Ambos endpoints ahora requieren parámetros `fechaIni` y `fechaFin`
- Se usan en un filtro `BETWEEN` en lugar de comparar solo año
- El frontend fue actualizado para pasar estos parámetros
- Las gráficas ahora muestran datos correctamente

## Notas de Desarrollo

- La aplicación corre sin necesidad de build step o compilación
- Alpine.js y Chart.js se cargan desde CDN
- Los archivos estáticos se sirven directamente
- La base de datos debe estar configurada en `includes/config.php`
- Todos los endpoints manejan errores y devuelven mensajes JSON consistentes

## Actualizaciones recientes (2026-05-22)

Se hicieron varias mejoras en la interfaz de exportación y en la generación de CSV para facilitar el análisis y la compatibilidad con Excel:

- Exportación por secciones: la ventana de exportación ahora permite seleccionar múltiples códigos para las secciones de `estadisticas` y `riesgo`. El backend genera una sección separada en el CSV por cada código seleccionado.
- UI de selección: los códigos seleccionados se muestran como "chips" en la columna derecha del modal de exportación para `riesgo` y `estadisticas`.
- Pesos comunes: los controles de ponderación (`pesoHoras` / `pesoEventos`) se han movido a los filtros comunes del modal y se normalizan automáticamente para que sumen 1.
- CSV compatible con Excel: los CSV se generan con separador `;` y se rellenan las filas para mantener una cantidad constante de columnas por sección (evita que Excel "corrija" columnas).
 - CSV compatible con Excel: los CSV se generan con separador `;` y se rellenan las filas para mantener una cantidad constante de columnas por sección (evita que Excel "corrija" columnas).
   - Se escribe un BOM UTF-8 al inicio para mejorar la detección de caracteres (`fwrite($salida, "\xEF\xBB\xBF")`) en [api/exportar_excel.php](api/exportar_excel.php#L17).
   - Los números decimales se formatean con coma decimal para que Excel en locales ES los interprete como números. La función encargada es `formatearDecimalCsv()` en [api/exportar_excel.php](api/exportar_excel.php#L103).
   - Campos numéricos clave ya pasan por esta función en los mapeos de secciones: `Ponderacion` (filas formateadas en [api/exportar_excel.php](api/exportar_excel.php#L209-L216)) y `Riesgo` (filas formateadas en [api/exportar_excel.php](api/exportar_excel.php#L253-L260)).
   - Si prefieres cambiar el comportamiento (usar punto decimal o exportar sin formateo), edita `formatearDecimalCsv()` en la línea indicada.

## Notas para desarrolladores

- Estado y limpieza: al volver al menú principal se debe limpiar también el estado local del modal (`modalExportar.secciones.*`) para evitar que las "chips" queden persistentes entre aperturas. Revisar la función `limpiarFiltros()` en `assets/js/app.js`.
- Chart.js: los histogramas de uptime y downtime se guardan en `this.charts.histUt` y `this.charts.histDt` respectivamente; usar exactamente esos nombres cuando se invoque `toBase64Image()` (sensible a mayúsculas/minúsculas).
- Endpoint de exportación: `api/exportar_excel.php` acepta las mismas filtros que los endpoints JSON correspondientes. Cuando se pase una lista de códigos debe aceptarse como cadena separada por comas (por ejemplo `codigo=D202,D203`).
- Requisitos: PHP 8.x es requerido para ejecutar correctamente los endpoints y la generación de CSV.

