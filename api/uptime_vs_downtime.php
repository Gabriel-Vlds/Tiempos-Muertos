<?php
require __DIR__ . '/../includes/helpers.php';

try {
    $params = requireParams(['planta', 'mini', 'equipo']);

    // Datos mock extendido - downtime por mes y código (6 meses)
    $rows = [
        // Enero - 48 horas downtime
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'DT170', 'TotalHoras' => 15.5],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'DT222', 'TotalHoras' => 12.3],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D003', 'TotalHoras' => 8.4],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D007', 'TotalHoras' => 6.2],
        ['Mes' => 1, 'NombreMes' => 'Ene', 'Codigo' => 'D010', 'TotalHoras' => 5.1],
        // Febrero - 38 horas downtime
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'DT170', 'TotalHoras' => 10.8],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D101', 'TotalHoras' => 9.2],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'DT222', 'TotalHoras' => 8.5],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D102', 'TotalHoras' => 6.1],
        ['Mes' => 2, 'NombreMes' => 'Feb', 'Codigo' => 'D104', 'TotalHoras' => 3.4],
        // Marzo - 55 horas downtime
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'DT170', 'TotalHoras' => 18.2],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'DT222', 'TotalHoras' => 14.7],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D117', 'TotalHoras' => 10.3],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D119', 'TotalHoras' => 7.6],
        ['Mes' => 3, 'NombreMes' => 'Mar', 'Codigo' => 'D121', 'TotalHoras' => 4.2],
        // Abril - 42 horas downtime
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'DT170', 'TotalHoras' => 12.3],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D122', 'TotalHoras' => 11.5],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D123', 'TotalHoras' => 9.7],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'D124', 'TotalHoras' => 5.2],
        ['Mes' => 4, 'NombreMes' => 'Abr', 'Codigo' => 'DT222', 'TotalHoras' => 3.3],
        // Mayo - 32 horas downtime
        ['Mes' => 5, 'NombreMes' => 'May', 'Codigo' => 'DT170', 'TotalHoras' => 11.2],
        ['Mes' => 5, 'NombreMes' => 'May', 'Codigo' => 'D140', 'TotalHoras' => 8.9],
        ['Mes' => 5, 'NombreMes' => 'May', 'Codigo' => 'D180', 'TotalHoras' => 7.1],
        ['Mes' => 5, 'NombreMes' => 'May', 'Codigo' => 'D181', 'TotalHoras' => 4.8],
        // Junio - 28 horas downtime
        ['Mes' => 6, 'NombreMes' => 'Jun', 'Codigo' => 'D200', 'TotalHoras' => 9.3],
        ['Mes' => 6, 'NombreMes' => 'Jun', 'Codigo' => 'D202', 'TotalHoras' => 7.6],
        ['Mes' => 6, 'NombreMes' => 'Jun', 'Codigo' => 'D207', 'TotalHoras' => 6.4],
        ['Mes' => 6, 'NombreMes' => 'Jun', 'Codigo' => 'D209', 'TotalHoras' => 4.7],
    ];

    jsonResponse($rows);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
?>
