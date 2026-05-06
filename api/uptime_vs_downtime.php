<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['planta', 'mini', 'equipo']);

    $pdo = getDB();
    $sql = "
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
        ORDER BY Mes
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':planta' => $params['planta'],
        ':mini' => $params['mini'],
        ':equipo' => $params['equipo'],
    ]);

    $rows = $stmt->fetchAll();
    jsonResponse($rows);
} catch (Throwable $e) {
    jsonError('Error al consultar la BD.', 500);
}
