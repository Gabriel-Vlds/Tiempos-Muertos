<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

tmValidarAccesoApi();

/* Endpoint de catalogo de minis por planta y rango de fechas.
   Alimenta el select dependiente de sub-planta. */
try {
    $pdo = getDB();

    // Patrón de catálogo filtrado (similares: opciones_equipos.php, opciones_asignaciones.php, opciones_codigos.php).
    $condiciones = [];
    $valores = [];

    $planta = trim((string)(getParam('planta', '')));
    $fechaIni = trim((string)(getParam('fechaIni', '')));
    $fechaFin = trim((string)(getParam('fechaFin', '')));
    $programado = trim((string)(getParam('programado', '')));

    if ($planta !== '') {
        $condiciones[] = 'Planta = :planta';
        $valores[':planta'] = $planta;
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

    $sql = "SELECT DISTINCT Mini FROM tm_uptime $where ORDER BY Mini";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $result = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $result[] = $row['Mini'] ?? '';
    }

    jsonResponse($result);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
