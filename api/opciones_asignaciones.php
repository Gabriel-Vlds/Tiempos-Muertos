<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

tmValidarAccesoApi();

/* Endpoint de opciones de asignacion.
   Devuelve lista unica para poblar el filtro opcional del panel. */
try {
    $pdo = getDB();

    // Patrón de catálogo filtrado (similares: opciones_equipos.php, opciones_minis.php, opciones_codigos.php).
    $condiciones = [];
    $valores = [];

    $planta = trim((string)(getParam('planta', '')));
    $equipo = trim((string)(getParam('equipo', '')));
    $fechaIni = trim((string)(getParam('fechaIni', '')));
    $fechaFin = trim((string)(getParam('fechaFin', '')));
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
    if ($fechaIni !== '' && $fechaFin !== '' && validarFecha($fechaIni) && validarFecha($fechaFin)) {
        $condiciones[] = 'Fecha BETWEEN :fechaIni AND :fechaFin';
        $valores[':fechaIni'] = $fechaIni;
        $valores[':fechaFin'] = $fechaFin;
    }

    $where = count($condiciones) ? ('WHERE ' . implode(' AND ', $condiciones)) : '';

    $sql = "
        SELECT DISTINCT Asignacion
        FROM tm_uptime
        $where
        ORDER BY Asignacion
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $result = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $valor = trim((string)($row['Asignacion'] ?? ''));
        if ($valor !== '') {
            $result[] = $valor;
        }
    }

    jsonResponse($result);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
