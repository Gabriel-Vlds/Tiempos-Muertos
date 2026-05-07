<?php
require __DIR__ . '/../includes/helpers.php';

try {
	$params = requireParams(['planta', 'mini', 'equipo', 'codigo']);

	// Datos mock - tendencia por mes
	$rows = [
		['Mes' => 1, 'NombreMes' => 'Ene', 'TotalHoras' => 8.5],
		['Mes' => 2, 'NombreMes' => 'Feb', 'TotalHoras' => 7.2],
		['Mes' => 3, 'NombreMes' => 'Mar', 'TotalHoras' => 9.3],
		['Mes' => 4, 'NombreMes' => 'Abr', 'TotalHoras' => 6.8],
		['Mes' => 5, 'NombreMes' => 'May', 'TotalHoras' => 8.1],
		['Mes' => 6, 'NombreMes' => 'Jun', 'TotalHoras' => 7.6],
	];

	jsonResponse($rows);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
