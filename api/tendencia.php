<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';

try {
	$params = requireParams(['planta', 'mini', 'equipo', 'codigo', 'descripcion', 'fechaIni', 'fechaFin']);
	if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
		jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
	}

	$pdo = getDB();

	$sql = "
		SELECT
			MONTH(Fecha) AS Mes,
			DATE_FORMAT(Fecha, '%b') AS NombreMes,
			SUM(Horas) AS TotalHoras
		FROM tm_uptime
		WHERE Fecha BETWEEN :fechaIni AND :fechaFin
		  AND Planta = :planta
		  AND Mini = :mini
		  AND Equipo = :equipo
		  AND Codigo = :codigo
		  AND Descripcion = :descripcion
		GROUP BY MONTH(Fecha), NombreMes
		ORDER BY Mes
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

	$rows = $stmt->fetchAll();

	jsonResponse($rows);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
