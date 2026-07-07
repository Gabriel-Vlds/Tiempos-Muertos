<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

tmValidarAccesoApi();

/* Endpoint de tendencia temporal de horas.
   Genera series por día, semana o mes para análisis evolutivo. */
try {
    $pdo = getDB();

    // Helper común de filtros (similares: riesgo.php, uptime_vs_downtime.php).
    // Usa filtros comunes para mantener coherencia entre gráficas.
    $filtros = tmConstruirFiltrosTmDesdeRequest();
    $periodo = strtolower(trim((string)(getParam('periodo', 'mes'))));

    if (!in_array($periodo, ['mes', 'semana', 'dia'], true)) {
        $periodo = 'mes';
    }

    // Selecciona la granularidad temporal sin duplicar endpoint.
    switch ($periodo) {
        case 'dia':
            // Día: mantiene precisión máxima para ventanas cortas.
            $sql = "
                SELECT
                    DATE(Fecha) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%d/%m/%Y') AS EtiquetaPeriodo,
                    DATE(Fecha) AS FechaInicio,
                    DATE(Fecha) AS FechaFin,
                    COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO') AS Formato,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY DATE(Fecha), COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO')
                ORDER BY DATE(Fecha), Formato
            ";
            break;

        case 'semana':
            // Semana ISO: útil para suavizar ruido diario.
            $sql = "
                SELECT
                    YEARWEEK(Fecha, 1) AS ClavePeriodo,
                    CONCAT(YEAR(MIN(Fecha)), '-W', LPAD(WEEK(MIN(Fecha), 1), 2, '0')) AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO') AS Formato,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY YEARWEEK(Fecha, 1), COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO')
                ORDER BY YEARWEEK(Fecha, 1), Formato
            ";
            break;

        case 'mes':
        default:
            // Mes: vista ejecutiva de evolución acumulada.
            $sql = "
                SELECT
                    CONCAT(YEAR(MIN(Fecha)), '-', LPAD(MONTH(MIN(Fecha)), 2, '0')) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%Y-%m') AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO') AS Formato,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY YEAR(Fecha), MONTH(Fecha), COALESCE(NULLIF(TRIM(Formato), ''), 'SIN_FORMATO')
                ORDER BY YEAR(MIN(Fecha)), MONTH(MIN(Fecha)), Formato
            ";
            break;
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute($filtros['params']);

    $datosTendencia = $stmt->fetchAll(PDO::FETCH_ASSOC);
    jsonResponse($datosTendencia);

} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}

?>
