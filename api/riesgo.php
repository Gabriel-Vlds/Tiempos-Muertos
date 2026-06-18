<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

/* Endpoint de riesgo por código TM.
   Resume horas y eventos para priorizar focos críticos. */
try {
    $pdo = getDB();

    // Reutiliza constructor común para asegurar filtros consistentes.
    $filtros = tmConstruirFiltrosTmDesdeRequest();

    // Agrupa por código y descripción para consolidar exposición al riesgo.
    $sql = "
        SELECT Codigo, Descripcion,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE {$filtros['where']}
        GROUP BY Codigo, Descripcion
        ORDER BY TotalHoras DESC, TotalEventos DESC
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($filtros['params']);

    $rows = $stmt->fetchAll();

    jsonResponse($rows);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>