<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['fechaIni', 'fechaFin', 'planta', 'mini', 'equipo']);
    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }

    $pdo = getDB();

    $sql = "
        SELECT Codigo, Descripcion,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE Fecha BETWEEN :fechaIni AND :fechaFin
          AND Planta = :planta
          AND Mini = :mini
          AND Equipo = :equipo
        GROUP BY Codigo, Descripcion
        ORDER BY TotalHoras DESC, TotalEventos DESC
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute([
        ':fechaIni' => $params['fechaIni'],
        ':fechaFin' => $params['fechaFin'],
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