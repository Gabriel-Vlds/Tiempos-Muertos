<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
	$params = requireParams([
		'initialDate',
		'finalDate',
		'planta',
		'mini',
		'equipo',
		'codigo',
		'descripcion',
	]);

	if (!validarFecha($params['initialDate']) || !validarFecha($params['finalDate'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();
	$sql = "
		SELECT Horas AS Downtime
		FROM tm_uptime
		WHERE Fecha BETWEEN :initialDate AND :finalDate
		AND Planta = :planta AND Mini = :mini AND Equipo = :equipo
		AND Codigo = :codigo AND Descripcion = :descripcion
		ORDER BY ID
	";

	$stmt = $pdo->prepare($sql);
	$stmt->execute([
		':initialDate' => $params['initialDate'],
		':finalDate' => $params['finalDate'],
		':planta' => $params['planta'],
		':mini' => $params['mini'],
		':equipo' => $params['equipo'],
		':codigo' => $params['codigo'],
		':descripcion' => $params['descripcion'],
	]);

	$rows = $stmt->fetchAll();
	$valores = array_map(fn($r) => (float)$r['Downtime'], $rows);
	$histograma = calcularHistograma($valores);

	jsonResponse($histograma);
} catch (Throwable $e) {
	jsonError('Error al consultar la BD.', 500);
}
