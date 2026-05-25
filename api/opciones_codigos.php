<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    $pdo = getDB();

    $condiciones = [];
    $valores = [];

    $planta = trim((string)(getParam('planta', '')));
    $equipo = trim((string)(getParam('equipo', '')));
    $fechaIni = trim((string)(getParam('fechaIni', '')));
    $fechaFin = trim((string)(getParam('fechaFin', '')));
    $programado = trim((string)(getParam('programado', '')));
    $q = trim((string)(getParam('q', '')));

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

    if ($q !== '') {
        $condiciones[] = '(Codigo LIKE :q OR Descripcion LIKE :q)';
        $valores[':q'] = "%$q%";
    }

    $where = count($condiciones) ? ('WHERE ' . implode(' AND ', $condiciones)) : '';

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
