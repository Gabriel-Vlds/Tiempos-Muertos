<?php
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['fechaIni', 'fechaFin', 'planta', 'mini', 'equipo']);
    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }

    // Datos mock - códigos de falla por equipo seleccionado
    $rows = [
        ['Codigo' => 'D200', 'Descripcion' => 'Secador / Atorón de piezas', 'TotalHoras' => 15.3, 'TotalEventos' => 4],
        ['Codigo' => 'D101', 'Descripcion' => 'Prensa / Limpieza de parrilla', 'TotalHoras' => 12.5, 'TotalEventos' => 3],
        ['Codigo' => 'D102', 'Descripcion' => 'Prensa / Falta de Tierra', 'TotalHoras' => 8.2, 'TotalEventos' => 2],
        ['Codigo' => 'D303', 'Descripcion' => 'Linea de transportacion / Atoron de piezas', 'TotalHoras' => 5.8, 'TotalEventos' => 1],
        ['Codigo' => 'D500', 'Descripcion' => 'Paro en lineas', 'TotalHoras' => 3.4, 'TotalEventos' => 1],
    ];

    jsonResponse($rows);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>