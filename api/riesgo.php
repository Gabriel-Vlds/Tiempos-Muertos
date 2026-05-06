<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['initialDate', 'finalDate', 'planta', 'mini', 'equipo']);
    if (!validarFecha($params['initialDate']) || !validarFecha($params['finalDate'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }

    $pdo = getDB();
    $sql = "
        SELECT Codigo, Descripcion, SUM(Horas) AS TotalHoras, COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE Fecha BETWEEN :initialDate AND :finalDate
        AND Planta = :planta AND Mini = :mini AND Equipo = :equipo
        GROUP BY Codigo, Descripcion
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':initialDate' => $params['initialDate'],
        ':finalDate' => $params['finalDate'],
        ':planta' => $params['planta'],
        ':mini' => $params['mini'],
        ':equipo' => $params['equipo'],
    ]);

    $rows = $stmt->fetchAll();
    jsonResponse($rows);
} catch (Throwable $e) {
    jsonError('Error al consultar la BD.', 500);
}