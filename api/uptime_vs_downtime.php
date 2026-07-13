<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

tmValidarAccesoApi();

/* Endpoint de serie comparativa uptime vs downtime.
    Entrega acumulados diarios por codigo para permitir agregacion en frontend
    por dia/semana/mes, igual que tendencia. */
try {
    $pdo = getDB();
    // Filtro compartido (similares: riesgo.php, tendencia.php) sin forzar código único.
    // Centraliza filtros para alinear datos con el resto del dashboard.
    $filtros = tmConstruirFiltrosTmDesdeRequest([], false);

    // SQL base diario: frontend reagrupa a semana/mes sin recargar endpoint.
    $sql = "
        SELECT
            DATE(Fecha) AS Fecha,
            Codigo,
            SUM(Horas) AS TotalHoras
        FROM tm_uptime
        WHERE {$filtros['where']}
        GROUP BY DATE(Fecha), Codigo
        ORDER BY Fecha, Codigo
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($filtros['params']);

    $rows = $stmt->fetchAll();
    
    // Normaliza tipos numéricos para evitar parseos ambiguos en JS.
    foreach ($rows as &$row) {
        $row['Fecha'] = (string)$row['Fecha'];
        $row['TotalHoras'] = (float)$row['TotalHoras'];
    }

    jsonResponse($rows);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>
