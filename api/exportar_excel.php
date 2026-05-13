<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

function exportarCsv(array $headers, array $rows, string $nombreArchivo): void {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $nombreArchivo . '"');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');

    echo "\xEF\xBB\xBF";

    $salida = fopen('php://output', 'w');
    fputcsv($salida, $headers, ';');

    foreach ($rows as $row) {
        fputcsv($salida, $row, ';');
    }

    fclose($salida);
    exit;
}

function formatearSalida(string $vista, array $rows): array {
    return match ($vista) {
        'ponderacion' => array_map(static fn(array $row): array => [
            $row['Planta'],
            $row['Mini'],
            $row['Equipo'],
            (float)$row['TotalHoras'],
            (int)$row['TotalEventos'],
            (float)$row['Ponderacion'],
        ], $rows),
        'riesgo' => array_map(static fn(array $row): array => [
            $row['Codigo'],
            $row['Descripcion'],
            (float)$row['TotalHoras'],
            (int)$row['TotalEventos'],
        ], $rows),
        'tendencia' => array_map(static fn(array $row): array => [
            (int)$row['Mes'],
            $row['NombreMes'],
            (float)$row['TotalHoras'],
        ], $rows),
        'uptime_vs_downtime' => array_map(static fn(array $row): array => [
            (int)$row['Mes'],
            $row['NombreMes'],
            $row['Codigo'],
            (float)$row['TotalHoras'],
        ], $rows),
        'estadisticas_downtime', 'estadisticas_uptime' => array_map(static fn(array $row): array => [
            (float)$row['inicio'],
            (float)$row['fin'],
            (int)$row['frecuencia'],
            (float)$row['densidad'],
            (float)$row['densidadAcumulada'],
        ], $rows),
        default => [],
    };
}

try {
    $vista = getParam('vista');
    if ($vista === null || $vista === '') {
        jsonError('Falta el parametro: vista');
    }

    $vistasValidas = [
        'ponderacion',
        'riesgo',
        'tendencia',
        'uptime_vs_downtime',
        'estadisticas_downtime',
        'estadisticas_uptime',
    ];

    if (!in_array($vista, $vistasValidas, true)) {
        jsonError('Vista no valida para exportacion.');
    }

    $pdo = getDB();
    $nombreBase = 'export_' . $vista . '_' . date('Ymd_His');

    switch ($vista) {
        case 'ponderacion':
            $params = requireParams(['fechaIni', 'fechaFin', 'pesoHoras', 'pesoEventos']);
            if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
                jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
            }

            $pesoHoras = (float)$params['pesoHoras'];
            $pesoEventos = (float)$params['pesoEventos'];
            if ($pesoHoras < 0 || $pesoHoras > 1 || $pesoEventos < 0 || $pesoEventos > 1) {
                jsonError('Los pesos deben estar entre 0 y 1.');
            }

            $sql = "
                SELECT Planta, Mini, Equipo,
                       SUM(Horas) AS TotalHoras,
                       COUNT(*) AS TotalEventos
                FROM tm_uptime
                WHERE Fecha BETWEEN :fechaIni AND :fechaFin
                  AND Programado = 'No Programado'
                GROUP BY Planta, Mini, Equipo
            ";

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                ':fechaIni' => $params['fechaIni'],
                ':fechaFin' => $params['fechaFin'],
            ]);

            $rows = aplicarPonderacion($stmt->fetchAll(), $pesoHoras, $pesoEventos);
            $headers = ['Planta', 'Mini', 'Equipo', 'TotalHoras', 'TotalEventos', 'Ponderacion'];
            exportarCsv($headers, formatearSalida($vista, array_slice($rows, 0, 20)), $nombreBase . '.csv');
            break;

        case 'riesgo':
            $params = requireParams(['fechaIni', 'fechaFin', 'planta', 'mini', 'equipo']);
            if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
                jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
            }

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

            $headers = ['Codigo', 'Descripcion', 'TotalHoras', 'TotalEventos'];
            exportarCsv($headers, formatearSalida($vista, $stmt->fetchAll()), $nombreBase . '.csv');
            break;

        case 'tendencia':
            $params = requireParams(['planta', 'mini', 'equipo', 'codigo', 'descripcion', 'fechaIni', 'fechaFin']);
            if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
                jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
            }

            $sql = "
                SELECT
                    MONTH(Fecha) AS Mes,
                    DATE_FORMAT(Fecha, '%b') AS NombreMes,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE Fecha BETWEEN :fechaIni AND :fechaFin
                  AND Planta = :planta
                  AND Mini = :mini
                  AND Equipo = :equipo
                  AND Codigo = :codigo
                  AND Descripcion = :descripcion
                GROUP BY MONTH(Fecha), NombreMes
                ORDER BY Mes
            ";

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                ':fechaIni' => $params['fechaIni'],
                ':fechaFin' => $params['fechaFin'],
                ':planta' => $params['planta'],
                ':mini' => $params['mini'],
                ':equipo' => $params['equipo'],
                ':codigo' => $params['codigo'],
                ':descripcion' => $params['descripcion'],
            ]);

            $headers = ['Mes', 'NombreMes', 'TotalHoras'];
            exportarCsv($headers, formatearSalida($vista, $stmt->fetchAll()), $nombreBase . '.csv');
            break;

        case 'uptime_vs_downtime':
            $params = requireParams(['planta', 'mini', 'equipo', 'fechaIni', 'fechaFin']);
            if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
                jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
            }

            $sql = "
                SELECT
                    MONTH(Fecha) AS Mes,
                    DATE_FORMAT(Fecha, '%b') AS NombreMes,
                    Codigo,
                    SUM(Horas) AS TotalHoras
                FROM tm_uptime
                WHERE Fecha BETWEEN :fechaIni AND :fechaFin
                  AND Planta = :planta
                  AND Mini = :mini
                  AND Equipo = :equipo
                GROUP BY MONTH(Fecha), NombreMes, Codigo
                ORDER BY Mes, Codigo
            ";

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                ':fechaIni' => $params['fechaIni'],
                ':fechaFin' => $params['fechaFin'],
                ':planta' => $params['planta'],
                ':mini' => $params['mini'],
                ':equipo' => $params['equipo'],
            ]);

            $headers = ['Mes', 'NombreMes', 'Codigo', 'TotalHoras'];
            exportarCsv($headers, formatearSalida($vista, $stmt->fetchAll()), $nombreBase . '.csv');
            break;

        case 'estadisticas_downtime':
        case 'estadisticas_uptime':
            $params = requireParams(['fechaIni', 'fechaFin', 'planta', 'mini', 'equipo', 'codigo', 'descripcion']);
            if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
                jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
            }

            $campo = $vista === 'estadisticas_downtime' ? 'Horas' : 'Uptime';
            $sql = "
                SELECT {$campo} AS Valor
                FROM tm_uptime
                WHERE Fecha BETWEEN :fechaIni AND :fechaFin
                  AND Planta = :planta
                  AND Mini = :mini
                  AND Equipo = :equipo
                  AND Codigo = :codigo
                  AND Descripcion = :descripcion
                ORDER BY ID
            ";

            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                ':fechaIni' => $params['fechaIni'],
                ':fechaFin' => $params['fechaFin'],
                ':planta' => $params['planta'],
                ':mini' => $params['mini'],
                ':equipo' => $params['equipo'],
                ':codigo' => $params['codigo'],
                ':descripcion' => $params['descripcion'],
            ]);

            $valores = array_map(static fn(array $row): float => (float)$row['Valor'], $stmt->fetchAll());
            $histograma = calcularHistograma($valores);
            $headers = ['inicio', 'fin', 'frecuencia', 'densidad', 'densidadAcumulada'];
            exportarCsv($headers, formatearSalida($vista, $histograma['bins']), $nombreBase . '.csv');
            break;
    }
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>