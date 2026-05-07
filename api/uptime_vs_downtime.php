<?php
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['planta', 'mini', 'equipo']);

    // Datos mock - downtime por mes y código
    $rows = [
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D200', 'TotalHoras' => 3.5],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D101', 'TotalHoras' => 2.1],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D102', 'TotalHoras' => 1.2],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D200', 'TotalHoras' => 2.8],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D101', 'TotalHoras' => 2.5],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D102', 'TotalHoras' => 0.9],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D200', 'TotalHoras' => 4.2],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D101', 'TotalHoras' => 3.1],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D303', 'TotalHoras' => 2.0],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D200', 'TotalHoras' => 2.3],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D500', 'TotalHoras' => 2.1],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D101', 'TotalHoras' => 2.4],
    ];

    jsonResponse($rows);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>
