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
        GROUP BY MONTH(Fecha), NombreMes, Codigo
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
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>
