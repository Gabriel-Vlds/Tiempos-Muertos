<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

/* Endpoint de opciones de equipos.
   Devuelve lista única para poblar selects dependientes en UI. */
try {
    $pdo = getDB();

    // Construye filtros opcionales para limitar el catálogo de equipos.
    $condiciones = [];
    $valores = [];

    $planta = trim((string)(getParam('planta', '')));
    $mini = trim((string)(getParam('mini', '')));
    $fechaIni = trim((string)(getParam('fechaIni', '')));
    $fechaFin = trim((string)(getParam('fechaFin', '')));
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
    if ($fechaIni !== '' && $fechaFin !== '' && validarFecha($fechaIni) && validarFecha($fechaFin)) {
        $condiciones[] = 'Fecha BETWEEN :fechaIni AND :fechaFin';
        $valores[':fechaIni'] = $fechaIni;
        $valores[':fechaFin'] = $fechaFin;
    }

    $where = count($condiciones) ? ('WHERE ' . implode(' AND ', $condiciones)) : '';

    // Usa DISTINCT para evitar duplicados por registros históricos.
    $sql = "SELECT DISTINCT Equipo FROM tm_uptime $where ORDER BY Equipo";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    // Respuesta plana para consumo directo por Alpine/JS.
    $result = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $result[] = $row['Equipo'] ?? '';
    }

    jsonResponse($result);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}

?>
