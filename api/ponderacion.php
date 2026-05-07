<?php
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

    // Datos mock - simulan lo que vendría de la BD
    $rows = [
        ['Planta' => 'San Jose 1', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 1', 'TotalHoras' => 45.5, 'TotalEventos' => 12],
        ['Planta' => 'San Jose 1', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 2', 'TotalHoras' => 38.2, 'TotalEventos' => 9],
        ['Planta' => 'San Jose 1', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 3', 'TotalHoras' => 52.1, 'TotalEventos' => 15],
        ['Planta' => 'San Jose 2', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 1', 'TotalHoras' => 28.3, 'TotalEventos' => 8],
        ['Planta' => 'San Jose 2', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 2', 'TotalHoras' => 35.7, 'TotalEventos' => 10],
        ['Planta' => 'San Jose 2', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 3', 'TotalHoras' => 42.1, 'TotalEventos' => 11],
        ['Planta' => 'San Jose 2', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 4', 'TotalHoras' => 31.5, 'TotalEventos' => 7],
        ['Planta' => 'Mosaicos', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 1', 'TotalHoras' => 55.8, 'TotalEventos' => 18],
        ['Planta' => 'Mosaicos', 'Mini' => 'Mini 1', 'Equipo' => 'Prensa 2', 'TotalHoras' => 48.2, 'TotalEventos' => 14],
        ['Planta' => 'Chihuahua', 'Mini' => 'Mini 1', 'Equipo' => 'LR3', 'TotalHoras' => 25.4, 'TotalEventos' => 6],
        ['Planta' => 'Chihuahua', 'Mini' => 'Mini 1', 'Equipo' => 'LR4', 'TotalHoras' => 33.9, 'TotalEventos' => 9],
        ['Planta' => 'San Jose 1', 'Mini' => 'Mini 1', 'Equipo' => 'Linea 1', 'TotalHoras' => 62.3, 'TotalEventos' => 16],
        ['Planta' => 'San Jose 1', 'Mini' => 'Mini 1', 'Equipo' => 'Linea 2', 'TotalHoras' => 41.5, 'TotalEventos' => 11],
        ['Planta' => 'San Jose 2', 'Mini' => 'Mini 1', 'Equipo' => 'Linea 3', 'TotalHoras' => 29.8, 'TotalEventos' => 7],
        ['Planta' => 'Mosaicos', 'Mini' => 'Mini 1', 'Equipo' => 'Linea 1', 'TotalHoras' => 51.2, 'TotalEventos' => 13],
    ];

    $resultado = aplicarPonderacion($rows, $pesoHoras, $pesoEventos);
    $top20 = array_slice($resultado, 0, 20);
    jsonResponse($top20);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>