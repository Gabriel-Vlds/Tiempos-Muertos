<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
    [$fechaIni, $fechaFin] = obtenerRangoFechasRequerido();

    $pdo = getDB();

    $condiciones = [];
    $valores = [];
    agregarFiltroFecha($condiciones, $valores, $fechaIni, $fechaFin);

    $codigo = trim((string)(getParam('codigo', '')));
    $planta = trim((string)(getParam('planta', '')));
    $equipo = trim((string)(getParam('equipo', '')));
    $programado = trim((string)(getParam('programado', '')));
    $periodo = strtolower(trim((string)(getParam('periodo', 'mes'))));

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

    if ($codigo !== '') {
        if (strpos($codigo, ',') !== false) {
            $items = array_filter(array_map('trim', explode(',', $codigo)));
            $placeholders = [];
            foreach ($items as $i => $it) {
                $ph = ':codigo_' . $i;
                $placeholders[] = $ph;
                $valores[$ph] = $it;
            }
            if (count($placeholders) > 0) {
                $condiciones[] = 'Codigo IN (' . implode(',', $placeholders) . ')';
            }
        } else {
            $condiciones[] = 'Codigo = :codigo';
            $valores[':codigo'] = $codigo;
        }
    }

    if (!in_array($periodo, ['mes', 'semana', 'dia'], true)) {
        $periodo = 'mes';
    }

    switch ($periodo) {
        case 'dia':
            $sql = "
                SELECT
                    DATE(Fecha) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%d/%m/%Y') AS EtiquetaPeriodo,
                    DATE(MIN(Fecha)) AS FechaInicio,
                    DATE(MAX(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE " . implode(' AND ', $condiciones) . "
                GROUP BY DATE(Fecha)
                ORDER BY FechaInicio
            ";
            break;

        case 'semana':
            $sql = "
                SELECT
                    YEARWEEK(MIN(Fecha), 1) AS ClavePeriodo,
                    CONCAT(YEAR(MIN(Fecha)), '-W', LPAD(WEEK(MIN(Fecha), 1), 2, '0')) AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE " . implode(' AND ', $condiciones) . "
                GROUP BY YEARWEEK(Fecha, 1)
                ORDER BY ClavePeriodo
            ";
            break;

        case 'mes':
        default:
            $sql = "
                SELECT
                    CONCAT(YEAR(MIN(Fecha)), '-', LPAD(MONTH(MIN(Fecha)), 2, '0')) AS ClavePeriodo,
                    DATE_FORMAT(MIN(Fecha), '%b %Y') AS EtiquetaPeriodo,
                    MIN(DATE(Fecha)) AS FechaInicio,
                    MAX(DATE(Fecha)) AS FechaFin,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE " . implode(' AND ', $condiciones) . "
                GROUP BY YEAR(Fecha), MONTH(Fecha)
                ORDER BY YEAR(Fecha), MONTH(Fecha)
            ";
            break;
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute($valores);

    $datosTendencia = $stmt->fetchAll(PDO::FETCH_ASSOC);
    jsonResponse($datosTendencia);

} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}

?>
