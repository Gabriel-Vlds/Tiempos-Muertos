<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
	$params = requireParams([
		'fechaIni',
		'fechaFin',
		'codigo',
		'descripcion',
	]);

	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();

	$condiciones = [
		'Fecha BETWEEN :fechaIni AND :fechaFin',
		'Codigo = :codigo',
		'Descripcion = :descripcion',
	];
	$valores = [
		':fechaIni' => $params['fechaIni'],
		':fechaFin' => $params['fechaFin'],
		':codigo' => $params['codigo'],
		':descripcion' => $params['descripcion'],
	];

	$planta = trim((string)(getParam('planta', '')));
	$equipo = trim((string)(getParam('equipo', '')));
	$programado = trim((string)(getParam('programado', '')));

	if ($planta !== '') {
		$condiciones[] = 'Planta = :planta';
		$valores[':planta'] = $planta;
	}

	if ($equipo !== '') {
		$condiciones[] = 'Equipo = :equipo';
		$valores[':equipo'] = $equipo;
	}

	if ($programado !== '') {
		$condiciones[] = 'Programado = :programado';
		$valores[':programado'] = $programado;
	}

	$sql = "
		SELECT Horas AS Downtime
		FROM tm_uptime
		WHERE " . implode(' AND ', $condiciones) . "
		ORDER BY ID
	";

	$stmt = $pdo->prepare($sql);
	$stmt->execute($valores);

	$valores = array_map(fn($row) => (float)$row['Downtime'], $stmt->fetchAll());

	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
