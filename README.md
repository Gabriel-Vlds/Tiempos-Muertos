# Tiempos Muertos 

## Descripción General

La aplicación funciona como un panel de análisis con navegación progresiva: comenzando con un ranking de equipos, bajando a códigos de falla específicos, visualizando tendencias mensuales y terminando con distribuciones estadísticas de downtime y uptime.

## Cómo Funciona

### Flujo Principal

1. **Ponderación de Equipos** (Paso 1)
   - Genera un ranking de los 20 equipos con mayor criticidad.
   - El sistema combina la duración de las fallas (Horas) y la frecuencia (Eventos).
   - El usuario puede ajustar la relevancia de cada factor mediante un sistema de pesos decimales que siempre suman 1 (100%).
  - Fórmula/Query: Ponderación = df["HorasNorm"] * pesoHoras + df["EventosNorm"] * pesoEventos
Utiliza el siguiente query:
SELECT Planta, Mini, Equipo,
            SUM(Horas) AS TotalHoras,
            COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE Fecha BETWEEN '{initialDate}' AND '{finalDate}' AND Programado = 'No Programado'
        GROUP BY Planta, Mini, Equipo;


2. **Riesgo por Código de Falla** (Paso 2)
   - Muestra la dispersión de los tipos de falla (códigos TM) de un equipo.
   - Utiliza un plano cartesiano donde el eje horizontal es el tiempo perdido y el vertical es la cantidad de incidencias.
  - Permite seleccionar un código desde la tabla índice o desde el punto de la gráfica para continuar el drill-down.
   - Los cuadrantes superiores derechos indican las fallas que requieren atención inmediata.
  - Fórmula/Query: SELECT Codigo, Descripcion, SUM(Horas) AS TotalHoras, COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE Fecha BETWEEN '{initialDate}' AND '{finalDate}'
        AND Planta = '{planta}' AND Mini = '{mini}' AND Equipo = '{equipo}'
        GROUP BY Codigo


3. **Tendencia y Comparación** (Paso 3)
  - Analiza la evolución temporal de un problema específico por **mes, semana o día**.
  - Compara el tiempo operativo (Uptime) contra el tiempo de falla (Downtime) en periodos equivalentes.
   - Ayuda a identificar patrones estacionales o degradación de equipos.
  - Fórmulas/Query: Query utilizado:
SELECT
            MONTH(Fecha) AS Mes,
            DATE_FORMAT(Fecha, '%b') AS NombreMes,
            SUM(Horas) AS TotalHoras
        FROM tm_uptime
        WHERE YEAR(Fecha) = YEAR(CURDATE())
        AND Planta = '{planta}'
        AND Mini = '{mini}'
        AND Equipo = '{equipo}'
        AND Codigo = '{codigo}'
        AND Descripcion = '{descripcion}'
        GROUP BY MONTH(Fecha), NombreMes
        ORDER BY Mes;

SELECT
            MONTH(Fecha) AS Mes,
            DATE_FORMAT(Fecha, '%b') AS NombreMes,
            Codigo,
            SUM(Horas) AS TotalHoras
        FROM tm_uptime
        WHERE YEAR(Fecha) = YEAR(CURDATE())
        AND Planta = '{planta}'
        AND Mini = '{mini}'
        AND Equipo = '{equipo}'
        GROUP BY Mes, NombreMes, Codigo
        ORDER BY Mes;
        


4. **Estadísticas Detalladas** (Paso 4)
   - Descompone la duración de los eventos en rangos de frecuencia (Histogramas).
   - Calcula la probabilidad acumulada para entender el comportamiento típico de una falla.
   - Permite predecir la duración probable de un evento futuro basado en datos históricos.
  - Fórmulas/Query:
  Downtime:
Query necesario:
SELECT Horas AS Downtime
        FROM tm_uptime
        WHERE Fecha BETWEEN '{initialDate}' AND '{finalDate}'
        AND Planta = '{planta}' AND Mini = '{mini}' AND Equipo = '{equipo}' AND
        Codigo = '{codigo}' AND Descripcion = '{descripcion}'
        ORDER BY ID;

Uptime:
Query necesario:
SELECT Uptime
        FROM tm_uptime
        WHERE Fecha BETWEEN '{initialDate}' AND '{finalDate}'
        AND Planta = '{planta}' AND Mini = '{mini}' AND Equipo = '{equipo}' AND
        Codigo = '{codigo}' AND Descripcion = '{descripcion}'
        ORDER BY ID;


### Arquitectura

La aplicación sigue un modelo de **Aplicación de una sola página (SPA)**, donde la interfaz no se recarga, sino que actualiza sus componentes dinámicamente.

- **Capa de Interfaz (Frontend):** Gestionada por **Alpine.js**. Este framework mantiene un objeto de estado global (`dashboard()`) que sincroniza los filtros seleccionados con la interfaz. Cuando un filtro cambia, se dispara una petición asíncrona a la API.
- **Capa de Datos (API):** Escrita en PHP. Cada archivo en la carpeta `/api` actúa como un punto de acceso (endpoint) especializado. No contienen lógica de visualización, solo procesan datos y responden en formato **JSON**.
- **Capa de Lógica (Includes):**
    - `db.php`: Centraliza la conexión mediante **PDO**, utilizando sentencias preparadas para evitar ataques de inyección SQL.
    - `helpers.php`: Contiene funciones de utilidad para validar fechas, normalizar textos y estandarizar las respuestas del servidor.
    - `stats.php`: Contiene el motor matemático para el cálculo de ponderaciones e histogramas.

### Comunicación entre Componentes

El flujo de una petición sigue este camino:
1. El usuario interactúa con un filtro en `index.php`.
2. `app.js` detecta el cambio, recolecta los valores y construye una URL con parámetros (Query String).
3. Se ejecuta una función `fetch()` hacia un endpoint de `/api`.
4. El backend valida los permisos y parámetros mediante `helpers.php`, consulta la base de datos y procesa los resultados con `stats.php`.
5. El servidor responde con un objeto JSON.
6. `app.js` recibe el JSON, actualiza el estado interno y ordena a **amCharts 5** redibujar los gráficos con la nueva información.

## Stack

- **Lenguaje de Servidor:** PHP 8.x.
- **Base de Datos:** MySQL .
- **Reactividad:** Alpine.js (Framework para manejo de estado).
- **Visualización:** amCharts 5 para todas las gráficas (ponderación, riesgo, tendencia, uptime vs downtime e histogramas estadísticos).
- **Persistencia de Sesión:** `Alpine.$persist` guarda los filtros en el almacenamiento local del navegador (LocalStorage), permitiendo que el usuario retome su análisis tras cerrar la pestaña.

## Estructura del Proyecto

```
tiempos_muertos/
├── index.php                   Página principal de la aplicación
├── README.md                   Documentación del proyecto
├── .env.example                Plantilla de variables de entorno
├── api/
│   ├── ponderacion.php         Ranking de equipos por riesgo
│   ├── riesgo.php              Códigos de falla por equipo
│   ├── tendencia.php           Series temporales por código y período
│   ├── uptime_vs_downtime.php  Comparación uptime vs downtime por mes
│   ├── estadisticas_downtime.php  Histograma de downtime
│   ├── estadisticas_uptime.php    Histograma de uptime
│   ├── exportar_excel.php      Exportación CSV multi-sección
│   ├── exportar_reporte.php    Generación de reporte PDF (TCPDF)
│   ├── opciones_codigos.php    Catálogo de códigos TM para filtros
│   ├── opciones_equipos.php    Catálogo de equipos para filtros
│   ├── opciones_asignaciones.php Catálogo de asignaciones para filtros
│   ├── opciones_minis.php      Catálogo de sub-plantas para filtros
│   └── prueba_reporte.php      Endpoint de prueba PDF (solo desarrollo)
├── assets/
│   ├── css/
│   │   └── styles.css          Estilos del dashboard
│   └── js/
│       └── app.js              Estado y lógica de Alpine.js
├── includes/
│   ├── env.php                 Cargador de variables de entorno (.env)
│   ├── configExample.php       Referencia legacy (deprecated)
│   ├── db.php                  Fábrica de conexión PDO
│   ├── helpers.php             Validación, filtros y respuestas JSON
│   └── stats.php               Cálculos estadísticos
└── assets/vendor/              Librerías JS locales (Alpine, amCharts)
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
Series temporales de horas por código, agrupadas por día, semana o mes.

**Parámetros:**
- `planta`, `mini`, `equipo`: Ubicación del equipo
- `codigo`: Código de falla
- `fechaIni`, `fechaFin`: Rango de fechas
- `periodo`: Granularidad de agrupación: `mes` (por defecto), `semana` o `dia`

**Respuesta:**
```json
[
  {
    "ClavePeriodo": "2025-01",
    "EtiquetaPeriodo": "2025-01",
    "FechaInicio": "2025-01-01",
    "FechaFin": "2025-01-31",
    "Formato": "Tiempo muerto",
    "TotalHoras": 12.13
  }
]
```

### GET /api/uptime_vs_downtime.php
Serie base de horas por fecha y código para comparación uptime vs downtime.
El frontend agrega esta serie por mes/semana/día según la vista activa.

**Parámetros:**
- `planta`, `mini`, `equipo`: Ubicación del equipo
- `fechaIni`, `fechaFin`: Rango de fechas

**Respuesta:**
```json
[
  {
    "Fecha": "2025-01-15",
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

### POST /api/exportar_excel.php
Exporta a un archivo CSV multi-sección compatible con Excel.

**Parámetros:**
- `csrf_token`: Token CSRF de sesión
- `payload`: JSON del contrato unificado de exportación (secciones, filtros y orden)

**Notas:**
- El archivo se descarga como `.csv` con separador `;` y BOM UTF-8 para que Excel lo abra correctamente.
- Los números decimales se redondean para mantener consistencia tabular.
- Genera una sección separada por cada código cuando se pasan múltiples valores.

### POST /api/exportar_reporte.php
Genera un reporte PDF usando TCPDF.

**Parámetros:**
- `csrf_token`: Token CSRF de sesión
- `payload`: JSON con `seccionesPdf` (gráficas en base64 + tablas + metadatos de encabezado)

**Notas:**
- Requiere `assets/imagenes/logo_empresa.png` para el encabezado institucional.
- El payload tiene límite de tamaño y validación de imágenes para proteger memoria del proceso.

### GET /api/opciones_codigos.php
Catálogo de códigos TM para poblar selects de filtro.

**Parámetros opcionales:** `planta`, `mini`, `equipo`, `fechaIni`, `fechaFin`, `programado`, `q` (búsqueda por texto)

**Respuesta:** `[{ "Codigo": "D202", "Descripcion": "Sensor desalineado" }]`

### GET /api/opciones_equipos.php
Catálogo de equipos para poblar selects dependientes.

**Parámetros opcionales:** `planta`, `mini`, `fechaIni`, `fechaFin`, `programado`, `asignacion`

**Respuesta:** `["Prensa/Linea 1", "Prensa/Linea 2"]`

### GET /api/opciones_minis.php
Catálogo de sub-plantas (minis) para poblar selects dependientes.

**Parámetros opcionales:** `planta`, `fechaIni`, `fechaFin`, `programado`

**Respuesta:** `["San Jose 1 Mini 1", "San Jose 1 Mini 2"]`

### GET /api/opciones_asignaciones.php
Catálogo de asignaciones para poblar el filtro opcional de asignación.

**Parámetros opcionales:** `planta`, `equipo`, `fechaIni`, `fechaFin`, `programado`

**Respuesta:** `["Turno A", "Turno B"]`

## Validación y Seguridad

- Todos los parámetros se validan antes de usar
- Fechas se validan con formato YYYY-MM-DD
- Consultas SQL usan prepared statements con PDO
- Respuestas JSON se escapan correctamente
- Endpoints de exportación usan validación CSRF en POST
- Errores se reportan sin exponer detalles internos del servidor

## Notas de Desarrollo

- La aplicación corre sin necesidad de build step o compilación.
- Alpine.js y amCharts 5 se sirven desde `assets/vendor/` (sin CDN externo).
- La base de datos debe estar configurada en variables de entorno (`.env`) usando la plantilla `.env.example`.
- Todos los endpoints validan parámetros y devuelven mensajes de error en JSON consistentes.
- Los filtros de contexto (planta, mini, equipo, fechas, programado) se construyen de forma centralizada en `tmConstruirFiltrosTmDesdeRequest()` dentro de `helpers.php`.

## Notas para Desarrolladores

- **Estado y limpieza:** al volver al menú principal se debe limpiar también el estado local del modal (`modalExportar.secciones.*`) para evitar que los chips de selección queden persistentes entre aperturas. Ver función `limpiarFiltros()` en [assets/js/app.js](assets/js/app.js).
- **amCharts 5:** todas las visualizaciones usan amCharts. El ciclo de vida del root es crítico: nunca crear un nuevo root sobre el mismo nodo DOM sin haber dispuesto el anterior.
- **Exportación Excel:** `api/exportar_excel.php` acepta los mismos filtros que los endpoints JSON. Para pasar varios códigos, usar cadena separada por comas (`codigo=D202,D203`). El decimal se formatea con coma para locales ES mediante `formatearDecimalCsv()` en [api/exportar_excel.php](api/exportar_excel.php).
- **Exportación Excel/PDF:** ambos endpoints se consumen por `POST` con `payload` JSON y `csrf_token`.
- **Exportación PDF:** `api/exportar_reporte.php` recibe imágenes en base64 desde el frontend y arma el PDF institucional con TCPDF.
- **Requisitos:** PHP 8.x y MySQL con modo estricto (`only_full_group_by`) habilitado.

## Integración con portal (API key)

- Header recomendado: X-API-Key
- Alternativo: Authorization: Bearer <key>
- La llave se valida en servidor (no frontend).
- GET del dashboard local sigue permitido por mismo origen.
- POST del dashboard local sigue validado con CSRF.
- Respuesta 401: API key ausente o inválida.

### Generar API key

1. Genera una llave segura de 32 bytes aleatorios en PowerShell:

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
```

2. Copia el valor generado y configúralo en `.env`:

```env
TM_INTEGRATION_API_KEY=TU_KEY_GENERADA
```

3. Opcional (rotación sin downtime): define dos llaves activas temporalmente:

```env
TM_INTEGRATION_API_KEYS=KEY_NUEVA,KEY_ANTERIOR
```

4. Configura el portal principal para enviar la llave en cada request backend a backend:
   - `X-API-Key: TU_KEY_GENERADA`
   - o `Authorization: Bearer TU_KEY_GENERADA`

5. Prueba la integración:

```powershell
Invoke-WebRequest `
  -Uri "http://localhost/tiempos_muertos/api/opciones_equipos.php?fechaIni=2025-01-01&fechaFin=2025-01-31" `
  -Headers @{ "X-API-Key" = "TU_KEY_GENERADA" }
```

Si la llave es válida, el endpoint responde `200` con JSON.
