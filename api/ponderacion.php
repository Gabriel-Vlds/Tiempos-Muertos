<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
    // Validar parámetros
    $params = requireParams(['fechaIni', 'fechaFin', 'pesoHoras', 'pesoEventos']);
    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }

    $pesoHoras = (float)$params['pesoHoras'];
    $pesoEventos = (float)$params['pesoEventos'];

    if ($pesoHoras < 0 || $pesoHoras > 1 || $pesoEventos < 0 || $pesoEventos > 1) {
        jsonError('Los pesos deben estar entre 0 y 1.');
    }

    $pdo = getDB();

    $condiciones = ["Fecha BETWEEN :fechaIni AND :fechaFin"];
    $valores = [
        ':fechaIni' => $params['fechaIni'],
        ':fechaFin' => $params['fechaFin'],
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
        SELECT Planta, Equipo,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE " . implode(' AND ', $condiciones) . "
        GROUP BY Planta, Equipo
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $rows = $stmt->fetchAll();

    $resultado = aplicarPonderacion($rows, $pesoHoras, $pesoEventos);
    $top20 = array_slice($resultado, 0, 20);
    jsonResponse($top20);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>