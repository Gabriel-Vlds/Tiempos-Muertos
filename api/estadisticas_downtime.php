<?php
require __DIR__ . '/../includes/db.php';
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
		'descripcion',
	]);

	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();

	$sql = "
		SELECT Horas AS Downtime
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

	$valores = array_map(fn($row) => (float)$row['Downtime'], $stmt->fetchAll());

	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
