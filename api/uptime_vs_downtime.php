<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

/* Endpoint de serie comparativa uptime vs downtime.
   Entrega acumulados por mes y código para gráfica apilada/comparativa. */
try {
    $pdo = getDB();
    // Centraliza filtros para alinear datos con el resto del dashboard.
    $filtros = tmConstruirFiltrosTmDesdeRequest([], false);

    // Mantiene orden temporal para trazado continuo en frontend.
    $sql = "
        SELECT
            MONTH(Fecha) AS Mes,
            DATE_FORMAT(Fecha, '%b') AS NombreMes,
            Codigo,
            SUM(Horas) AS TotalHoras
        FROM tm_uptime
        WHERE {$filtros['where']}
        GROUP BY MONTH(Fecha), NombreMes, Codigo
        ORDER BY Mes, Codigo
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($filtros['params']);

    $rows = $stmt->fetchAll();
    
    // Normaliza tipos numéricos para evitar parseos ambiguos en JS.
    foreach ($rows as &$row) {
        $row['Mes'] = (int)$row['Mes'];
        $row['TotalHoras'] = (float)$row['TotalHoras'];
    }

    jsonResponse($rows);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>
