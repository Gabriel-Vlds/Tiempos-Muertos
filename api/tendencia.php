<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

/* Endpoint de tendencia temporal de horas.
   Genera series por día, semana o mes para análisis evolutivo. */
try {
    $pdo = getDB();

    // Usa filtros comunes para mantener coherencia entre gráficas.
    $filtros = tmConstruirFiltrosTmDesdeRequest();
    $periodo = strtolower(trim((string)(getParam('periodo', 'mes'))));

    if (!in_array($periodo, ['mes', 'semana', 'dia'], true)) {
        $periodo = 'mes';
    }

    // Selecciona granularidad temporal según la vista solicitada.
    switch ($periodo) {
        case 'dia':
            $sql = "
                SELECT
                    DATE(Fecha) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%d/%m/%Y') AS EtiquetaPeriodo,
                    DATE(MIN(Fecha)) AS FechaInicio,
                    DATE(MAX(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY DATE(Fecha)
                ORDER BY FechaInicio
            ";
            break;

        case 'semana':
            $sql = "
                SELECT
                    YEARWEEK(MIN(Fecha), 1) AS ClavePeriodo,
                    CONCAT(YEAR(MIN(Fecha)), '-W', LPAD(WEEK(MIN(Fecha), 1), 2, '0')) AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY YEARWEEK(Fecha, 1)
                ORDER BY ClavePeriodo
            ";
            break;

        case 'mes':
        default:
            $sql = "
                SELECT
                    CONCAT(YEAR(MIN(Fecha)), '-', LPAD(MONTH(MIN(Fecha)), 2, '0')) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%b %Y') AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE {$filtros['where']}
                GROUP BY YEAR(Fecha), MONTH(Fecha)
                ORDER BY YEAR(Fecha), MONTH(Fecha)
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
