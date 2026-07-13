<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

tmValidarAccesoApi();

/* Endpoint de ponderación por planta/equipo.
   Calcula score ponderado para priorizar equipos con mayor impacto. */
try {
    // Helper de entrada (similares: getParam/obtenerRangoFechasRequerido en helpers.php).
    // Requiere pesos y rango de fechas para mantener comparabilidad.
    $params = requireParams(['pesoHoras', 'pesoEventos']);
    [$fechaIni, $fechaFin] = obtenerRangoFechasRequerido();

    if (($fechaIni !== '' || $fechaFin !== '') && (!validarFecha($fechaIni) || !validarFecha($fechaFin))) {
        jsonError('Formato de fecha inválido. Usa YYYY-MM-DD.');
    }

    $pesoHoras = (float)$params['pesoHoras'];
    $pesoEventos = (float)$params['pesoEventos'];

    if ($pesoHoras < 0 || $pesoHoras > 1 || $pesoEventos < 0 || $pesoEventos > 1) {
        jsonError('Los pesos deben estar entre 0 y 1.');
    }

    $pdo = getDB();

    // Bloque de filtros dinámicos (similar al patrón en opciones_* y riesgo.php).
    // Arma condiciones dinámicas según filtros opcionales de contexto.
    $condiciones = [];
    $valores = [];
    agregarFiltroFecha($condiciones, $valores, $fechaIni, $fechaFin);

    $planta = trim((string)(getParam('planta', '')));
    $mini = trim((string)(getParam('mini', '')));
    $programado = trim((string)(getParam('programado', '')));

    if ($planta !== '') {
        $condiciones[] = 'Planta = :planta';
        $valores[':planta'] = $planta;
    }

    if ($mini !== '') {
        $condiciones[] = 'Mini = :mini';
        $valores[':mini'] = $mini;
    }

    if ($programado !== '') {
        $condiciones[] = 'Programado = :programado';
        $valores[':programado'] = $programado;
    }

    if (count($condiciones) === 0) {
        $condiciones[] = '1 = 1';
    }

    // SQL agregado por equipo; entrega base compacta para aplicar ponderación en PHP.
    $sql = "
         SELECT Planta, Mini, Equipo,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime
        WHERE " . implode(' AND ', $condiciones) . "
         GROUP BY Planta, Mini, Equipo
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $rows = $stmt->fetchAll();

    // Transformación analítica (similar a calcularHistograma en stats.php).
    // Devuelve top 20 para mantener respuesta rápida en frontend.
    $resultado = aplicarPonderacion($rows, $pesoHoras, $pesoEventos);
    $top20 = array_slice($resultado, 0, 20);
    jsonResponse($top20);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>