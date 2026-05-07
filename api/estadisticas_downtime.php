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

	// Datos mock - valores individuales de downtime
	$valores = [0.5, 0.8, 1.2, 0.6, 0.9, 1.5, 0.7, 1.1, 0.4, 0.9, 1.3, 0.8, 
	            0.6, 1.0, 0.7, 0.9, 1.2, 0.5, 0.8, 1.4, 0.9, 0.7, 1.1, 0.6,
	            0.8, 1.0, 0.9, 0.7, 1.2, 0.8];

	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
