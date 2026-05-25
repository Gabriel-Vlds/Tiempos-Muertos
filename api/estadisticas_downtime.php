<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
	$params = requireParams([
		'fechaIni',
		'fechaFin',
	]);

	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();

	$condiciones = ['Fecha BETWEEN :fechaIni AND :fechaFin'];
	$valores = [
		':fechaIni' => $params['fechaIni'],
		':fechaFin' => $params['fechaFin'],
	];

	$codigo = trim((string)(getParam('codigo', '')));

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

	if ($codigo !== '') {
		if (strpos($codigo, ',') !== false) {
			$items = array_filter(array_map('trim', explode(',', $codigo)));
			$placeholders = [];
			foreach ($items as $i => $it) {
				$ph = ':codigo_' . $i;
				$placeholders[] = $ph;
				$valores[$ph] = $it;
			}
			if (count($placeholders) > 0) {
				$condiciones[] = 'Codigo IN (' . implode(',', $placeholders) . ')';
			}
		} else {
			$condiciones[] = 'Codigo = :codigo';
			$valores[':codigo'] = $codigo;
		}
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
