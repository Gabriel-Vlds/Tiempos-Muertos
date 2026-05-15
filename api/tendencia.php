<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
try {
	$params = requireParams(['fechaIni', 'fechaFin']);
	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();

	$condiciones = ["Fecha BETWEEN :fechaIni AND :fechaFin"];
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
		SELECT
			MONTH(Fecha) AS Mes,
			DATE_FORMAT(Fecha, '%b') AS NombreMes,
			SUM(Horas) AS TotalHoras
		FROM tm_uptime
		WHERE " . implode(' AND ', $condiciones) . "
		GROUP BY MONTH(Fecha), NombreMes
		ORDER BY Mes
	";

	$stmt = $pdo->prepare($sql);
	$stmt->execute($valores);

	$rows = $stmt->fetchAll();

	jsonResponse($rows);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
