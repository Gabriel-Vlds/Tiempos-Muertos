# Prompt para Copilot: Migración de mocks a queries reales

> Este documento sirve como prompt de contexto para GitHub Copilot Chat y también como guía de trabajo para sesiones en oficina. Puede pegarse completo en una conversación con Copilot al inicio de la sesión.

-----

## Contexto del proyecto

Soy desarrollador junior aprendiendo PHP. Estoy trabajando en un dashboard de análisis de tiempos muertos de equipos industriales. El proyecto tiene drill-down de 4 niveles: ponderación de equipos → riesgo por código → tendencia/estadísticas.

**Stack:**

- Backend: PHP 8.x + Apache 2.4 + MySQL (vía PDO)
- Frontend: HTML + Alpine.js + Chart.js, todo cargado desde CDN sin build step
- Versionado: Git + GitHub Desktop

**Modelo de trabajo:** un solo repo sincronizado entre dos laptops (oficina Windows y Mac de casa). En casa tengo MySQL local con datos sintéticos. En oficina no tengo BD.

## Estado actual del código

**Implementado:**

- `index.html` con secciones por paso del drill-down y controles
- `assets/js/app.js` con estado Alpine.js, fetch a endpoints y render de Chart.js
- `assets/css/styles.css` con estilos del dashboard
- 6 endpoints en `api/`:
  - `ponderacion.php`, `riesgo.php`, `tendencia.php`, `uptime_vs_downtime.php`, `estadisticas_downtime.php`, `estadisticas_uptime.php`
- `includes/helpers.php` con `jsonResponse`, `jsonError`, `getParam`, `validarFecha`, `requireParams`
- `includes/stats.php` con `aplicarPonderacion` y `calcularHistograma` (regla de Sturges)
- `includes/db.php` con fábrica de conexión PDO

**Pendiente (objetivo de esta migración):**

- Los 6 endpoints devuelven datos mock (arrays hardcodeados). Hay que reemplazarlos por queries reales a MySQL usando PDO.
- `includes/config.php` está vacío.
- `includes/config.example.php` tiene un error de sintaxis en `charset` que hay que corregir.
- `db.php` está listo pero ningún endpoint lo usa todavía.

## Estructura de la base de datos

La tabla principal es `tm_uptime`. Estructura relevante:

|Columna        |Tipo              |Descripción                     |
|---------------|------------------|--------------------------------|
|ID             |int auto_increment|Parte de PK compuesta con Planta|
|Fecha          |date              |Para filtros de rango           |
|Semana         |int               |Semana del año                  |
|Planta         |varchar(50)       |Particionada por esto           |
|Mini           |varchar(50)       |Sub-planta                      |
|Turno          |varchar(10)       |T1/T2/T3                        |
|Equipo         |varchar(50)       |Máquina específica              |
|TipoEquipo     |varchar(50)       |Categoría                       |
|Programado     |varchar(50)       |‘Programado’ / ‘No Programado’  |
|Codigo         |varchar(20)       |Código de falla                 |
|Descripcion    |text              |Descripción del código          |
|Horas          |float             |Horas de downtime del evento    |
|Asignacion     |varchar(50)       |Quién atendió                   |
|Formato        |varchar(50)       |Producto que se hacía           |
|HoraSolucionado|float             |Hora de resolución              |
|Uptime         |float(10,4)       |Horas de uptime asociadas       |

La tabla está particionada por `Planta` en 12 particiones (San Jose 1, San Jose 2, Mosaicos, Chihuahua, etc.). Esto hace que los filtros por planta sean muy eficientes.

## Queries originales del documento del proyecto

Estas son las queries de referencia que me dieron en el documento original. Hay que usarlas como base para los endpoints, parametrizadas con PDO.

### Paso 1: Ponderación

```sql
SELECT Planta, Mini, Equipo,
       SUM(Horas) AS TotalHoras,
       COUNT(*) AS TotalEventos
FROM tm_uptime
WHERE Fecha BETWEEN :fechaIni AND :fechaFin
  AND Programado = 'No Programado'
GROUP BY Planta, Mini, Equipo;
```

Después del query, aplicar `aplicarPonderacion()` de `stats.php` que normaliza horas/eventos y calcula `Ponderacion = HorasNorm * pesoHoras + EventosNorm * pesoEventos`. Devolver top 20 ordenado descendente.

### Paso 2: Riesgo

```sql
SELECT Codigo, Descripcion,
       SUM(Horas) AS TotalHoras,
       COUNT(*) AS TotalEventos
FROM tm_uptime
WHERE Fecha BETWEEN :fechaIni AND :fechaFin
  AND Planta = :planta
  AND Mini = :mini
  AND Equipo = :equipo
GROUP BY Codigo, Descripcion;
```

### Paso 3a: Tendencia mensual de un código

```sql
SELECT
    MONTH(Fecha) AS Mes,
    DATE_FORMAT(Fecha, '%b') AS NombreMes,
    SUM(Horas) AS TotalHoras
FROM tm_uptime
WHERE YEAR(Fecha) = YEAR(CURDATE())
  AND Planta = :planta
  AND Mini = :mini
  AND Equipo = :equipo
  AND Codigo = :codigo
  AND Descripcion = :descripcion
GROUP BY MONTH(Fecha), NombreMes
ORDER BY Mes;
```

### Paso 3b: Uptime vs Downtime apilado por código

```sql
SELECT
    MONTH(Fecha) AS Mes,
    DATE_FORMAT(Fecha, '%b') AS NombreMes,
    Codigo,
    SUM(Horas) AS TotalHoras
FROM tm_uptime
WHERE YEAR(Fecha) = YEAR(CURDATE())
  AND Planta = :planta
  AND Mini = :mini
  AND Equipo = :equipo
GROUP BY Mes, NombreMes, Codigo
ORDER BY Mes;
```

Después del query, calcular uptime por mes como `(diasDelMes * 24) - sumaDowntimeDelMes`.

### Paso 4: Estadísticas (valores crudos)

Downtime:

```sql
SELECT Horas AS Downtime
FROM tm_uptime
WHERE Fecha BETWEEN :fechaIni AND :fechaFin
  AND Planta = :planta
  AND Mini = :mini
  AND Equipo = :equipo
  AND Codigo = :codigo
  AND Descripcion = :descripcion
ORDER BY ID;
```

Uptime:

```sql
SELECT Uptime
FROM tm_uptime
WHERE Fecha BETWEEN :fechaIni AND :fechaFin
  AND Planta = :planta
  AND Mini = :mini
  AND Equipo = :equipo
  AND Codigo = :codigo
  AND Descripcion = :descripcion
ORDER BY ID;
```

Después aplicar `calcularHistograma()` de `stats.php` (regla de Sturges con densidad y densidad acumulada).

-----

## Plan de migración a ejecutar

### Etapa 1: Configuración

1. **Verificar contenido actual de `includes/config.example.php`** y corregir el error de sintaxis en `charset`. La versión correcta debe verse así:

```php
<?php
return [
    'host' => '127.0.0.1',
    'port' => 3306,
    'dbname' => 'tm',
    'user' => 'root',
    'password' => '',
    'charset' => 'utf8mb4',
];
```

1. **Verificar `includes/db.php`** que tenga una función `getDB()` que devuelva un `PDO` ya configurado con:
- `PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION`
- `PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC`
- `PDO::ATTR_EMULATE_PREPARES => false`
- Connection singleton (no abrir nueva conexión en cada llamada)
1. **NO se va a crear `config.php` en oficina** (no hay MySQL local ahí). Eso se hace en casa. En `.gitignore` debe estar `includes/config.php`.

### Etapa 2: Patrón de migración por endpoint

Cada endpoint debe seguir este patrón. **Para cada uno, hay que:**

1. Eliminar el array mock hardcodeado.
1. Agregar `require __DIR__ . '/../includes/db.php';` si no está.
1. Validar parámetros con `requireParams()` y `validarFecha()` de helpers.
1. Llamar a `getDB()` para obtener PDO.
1. Preparar y ejecutar el query con parámetros nombrados.
1. Aplicar transformaciones (si las hay) usando funciones de `stats.php`.
1. Devolver con `jsonResponse()`.
1. Envolver todo en try/catch para devolver errores con `jsonError()`.

**Ejemplo de referencia (ponderacion.php):**

```php
<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
    $params = requireParams(['fechaIni', 'fechaFin', 'pesoHoras', 'pesoEventos']);

    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha inválido. Usa YYYY-MM-DD.');
    }

    $pesoHoras = (float)$params['pesoHoras'];
    $pesoEventos = (float)$params['pesoEventos'];

    if ($pesoHoras < 0 || $pesoHoras > 1 || $pesoEventos < 0 || $pesoEventos > 1) {
        jsonError('Los pesos deben estar entre 0 y 1.');
    }

    $pdo = getDB();

    $sql = "
        SELECT Planta, Mini, Equipo,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE Fecha BETWEEN :fechaIni AND :fechaFin
          AND Programado = 'No Programado'
        GROUP BY Planta, Mini, Equipo
    ";
    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':fechaIni' => $params['fechaIni'],
        ':fechaFin' => $params['fechaFin'],
    ]);
    $rows = $stmt->fetchAll();

    $resultado = aplicarPonderacion($rows, $pesoHoras, $pesoEventos);
    $top20 = array_slice($resultado, 0, 20);

    jsonResponse($top20);

} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Exception $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
```

### Etapa 3: Endpoints a migrar (en orden)

1. **ponderacion.php** — Migrar primero. Es el más simple y el punto de entrada del flujo.
1. **riesgo.php** — Mismo patrón, query del Paso 2.
1. **tendencia.php** — Query del Paso 3a.
1. **uptime_vs_downtime.php** — Query del Paso 3b. Después del query, hay que armar la estructura para apilado: agrupar por mes, calcular uptime restando del total.
1. **estadisticas_downtime.php** — Query simple, después `calcularHistograma()`.
1. **estadisticas_uptime.php** — Idéntico al anterior pero con la columna `Uptime`.

### Etapa 4: Validación

Después de migrar, **no probar el frontend todavía**. Validar cada endpoint directamente abriéndolo en navegador con parámetros de prueba en la URL, por ejemplo:

```
http://localhost/api/ponderacion.php?fechaIni=2025-01-01&fechaFin=2025-06-30&pesoHoras=0.5&pesoEventos=0.5
```

Debe devolver JSON con un array de objetos. Si devuelve error, leer el mensaje.

**Nota importante:** en oficina (sin MySQL) los endpoints van a devolver error de conexión. Eso es esperado. La validación real es en casa.

## Instrucciones específicas para Copilot

Cuando ayudes con este proyecto, **respeta estos principios**:

1. **No reemplazar archivos completos** sin antes ver qué tienen. Pedir el contenido actual si no se ha mostrado.
1. **Preferir cambios incrementales** sobre reescrituras grandes.
1. **Usar siempre consultas preparadas con parámetros nombrados** (`:nombre`). Nunca concatenar variables al SQL.
1. **Validar inputs** antes de pasarlos al query, usando los helpers ya existentes.
1. **Mantener el estilo del código existente.** Si los endpoints actuales usan cierto formato de respuesta JSON, mantenerlo.
1. **No introducir dependencias nuevas.** El proyecto usa solo PHP estándar, Alpine.js y Chart.js desde CDN.
1. **Comentar en español** cuando haya que explicar lógica no obvia.
1. **Avisar cuando algo difiera de lo esperado** en el código actual y proponer cómo resolverlo.

## Lo que Copilot debe pedir antes de cambiar archivos

Antes de proponer cambios concretos, **Copilot debe revisar el contenido actual de:**

- `includes/config.example.php` (para corregir el error de sintaxis)
- `includes/db.php` (para confirmar que `getDB()` está bien)
- `includes/stats.php` (para confirmar la firma de `aplicarPonderacion` y `calcularHistograma`)
- `includes/helpers.php` (para confirmar los nombres de los helpers)
- Cada endpoint antes de migrarlo

Si algo difiere de lo descrito en este documento, Copilot debe avisar y proponer adaptación.

## Notas finales

- Las laptops no comparten BD. Oficina = solo código, casa = pruebas reales.
- El `.gitignore` ya excluye `includes/config.php`.
- Los commits deben ser pequeños y descriptivos. Un commit por endpoint migrado es buena granularidad.
- Si Copilot detecta inconsistencias entre el código y este documento, **el código real manda**. Este documento es contexto, no especificación rígida.

-----

**Última actualización:** mayo 2026
**Versión:** 1.0