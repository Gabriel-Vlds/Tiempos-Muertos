<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

tmValidarAccesoApi();

/* Endpoint de catálogo de códigos TM.
   Entrega código y descripción para filtros y búsquedas rápidas. */
try {
    $pdo = getDB();

    // Patrón de catálogo filtrado (similares: opciones_equipos.php, opciones_minis.php).
    // Aplica filtros de contexto para no mezclar códigos fuera de alcance.
    $condiciones = [];
    $valores = [];

    $planta = trim((string)(getParam('planta', '')));
    $mini = trim((string)(getParam('mini', '')));
    $equipo = trim((string)(getParam('equipo', '')));
    $fechaIni = trim((string)(getParam('fechaIni', '')));
    $fechaFin = trim((string)(getParam('fechaFin', '')));
    $programado = trim((string)(getParam('programado', '')));
    $asignacion = trim((string)(getParam('asignacion', '')));
    $q = trim((string)(getParam('q', '')));

    if ($planta !== '') {
        $condiciones[] = 'Planta = :planta';
        $valores[':planta'] = $planta;
    }
    if ($mini !== '') {
        $condiciones[] = 'Mini = :mini';
        $valores[':mini'] = $mini;
    }
    if ($equipo !== '') {
        $condiciones[] = 'Equipo = :equipo';
        $valores[':equipo'] = $equipo;
    }
    if ($programado !== '') {
        $condiciones[] = 'Programado = :programado';
        $valores[':programado'] = $programado;
    }
    if ($asignacion !== '') {
        $condiciones[] = 'Asignacion = :asignacion';
        $valores[':asignacion'] = $asignacion;
    }
    if ($fechaIni !== '' && $fechaFin !== '' && validarFecha($fechaIni) && validarFecha($fechaFin)) {
        $condiciones[] = 'Fecha BETWEEN :fechaIni AND :fechaFin';
        $valores[':fechaIni'] = $fechaIni;
        $valores[':fechaFin'] = $fechaFin;
    }

    // Búsqueda incremental para typeahead en frontend.
    if ($q !== '') {
        $condiciones[] = '(Codigo LIKE :q OR Descripcion LIKE :q)';
        $valores[':q'] = "%$q%";
    }

    $where = count($condiciones) ? ('WHERE ' . implode(' AND ', $condiciones)) : '';

    // LIMIT protege rendimiento cuando el catálogo crece.
    $sql = "SELECT DISTINCT Codigo, COALESCE(Descripcion, '') AS Descripcion FROM tm_uptime $where ORDER BY Codigo, Descripcion LIMIT 500";
    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $result = [];
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $result[] = ['Codigo' => $row['Codigo'] ?? '', 'Descripcion' => $row['Descripcion'] ?? ''];
    }

    jsonResponse($result);
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}

?>
