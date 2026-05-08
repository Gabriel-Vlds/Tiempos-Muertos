<?php
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
	$params = requireParams([
		'fechaIni',
		'fechaFin',
		'planta',
		'mini',
		'equipo',
		'codigo',
	]);

	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	// Datos mock - valores individuales de uptime
	$valores = [8.5, 8.2, 7.9, 8.4, 8.1, 7.8, 8.3, 8.0, 8.6, 8.2, 7.9, 8.4,
	            8.1, 8.3, 8.0, 7.9, 8.2, 8.5, 8.3, 7.8, 8.4, 8.2, 8.0, 8.1,
	            8.3, 8.4, 8.2, 7.9, 8.1, 8.0];

	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
