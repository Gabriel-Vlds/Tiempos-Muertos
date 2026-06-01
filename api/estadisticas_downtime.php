<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

try {
	[$fechaIni, $fechaFin] = obtenerRangoFechasRequerido();
	$pdo = getDB();
	$condiciones = [];
	$valores = [];
	agregarFiltroFecha($condiciones, $valores, $fechaIni, $fechaFin);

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
			$rawItems = array_filter(array_map('trim', explode(',', $codigo)));
			$placeholders = [];
			foreach ($rawItems as $i => $it) {
				// Limpiar descripción si viene en formato "CODIGO|DESCRIPCION"
				$p = strpos($it, '|');
				$cleanIt = ($p !== false) ? substr($it, 0, $p) : $it;
				$ph = ':codigo_' . $i;
				$placeholders[] = $ph;
				$valores[$ph] = $cleanIt;
			}
			if (count($placeholders) > 0) {
				$condiciones[] = 'Codigo IN (' . implode(',', $placeholders) . ')';
			}
		} else {
			$p = strpos($codigo, '|');
			$cleanCodigo = ($p !== false) ? substr($codigo, 0, $p) : $codigo;
			$condiciones[] = 'Codigo = :codigo';
			$valores[':codigo'] = $cleanCodigo;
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

	$valores = array_map(fn($row) => (float)$row['Downtime'], $stmt->fetchAll(PDO::FETCH_ASSOC));

	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
