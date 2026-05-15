<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['codigo', 'descripcion', 'fechaIni', 'fechaFin']);
    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }

    $pdo = getDB();

    $condiciones = [
        'Fecha BETWEEN :fechaIni AND :fechaFin',
        'Codigo = :codigo',
        'Descripcion = :descripcion',
    ];
    $valores = [
        ':fechaIni' => $params['fechaIni'],
        ':fechaFin' => $params['fechaFin'],
        ':codigo' => $params['codigo'],
        ':descripcion' => $params['descripcion'],
    ];

    $planta = trim((string)(getParam('planta', '')));
    $equipo = trim((string)(getParam('equipo', '')));
    $programado = trim((string)(getParam('programado', '')));

    if ($planta !== '') {
        $condiciones[] = 'Planta = :planta';
        $valores[':planta'] = $planta;
    }

    if ($equipo !== '') {
        $condiciones[] = 'Equipo = :equipo';
        $valores[':equipo'] = $equipo;
    }

    if ($programado !== '') {
        $condiciones[] = 'Programado = :programado';
        $valores[':programado'] = $programado;
    }

    $sql = "
        SELECT
            MONTH(Fecha) AS Mes,
            DATE_FORMAT(Fecha, '%b') AS NombreMes,
            Codigo,
            SUM(Horas) AS TotalHoras
        FROM tm_uptime
        WHERE " . implode(' AND ', $condiciones) . "
        GROUP BY MONTH(Fecha), NombreMes, Codigo
        ORDER BY Mes, Codigo
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $rows = $stmt->fetchAll();
    
    // Asegurar que los valores numericos sean del tipo correcto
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
