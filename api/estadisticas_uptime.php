<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

tmValidarAccesoApi();

/* Endpoint de histograma de uptime.
   Entrega distribución para análisis de reincidencia y disponibilidad. */
try {
	$pdo = getDB();
	// Filtro común (similares: estadisticas_downtime.php, riesgo.php, tendencia.php).
	// Mantiene mismos filtros que downtime para comparación equivalente.
	$filtros = tmConstruirFiltrosTmDesdeRequest();

	// Obtiene valores crudos de uptime para construir bins estadísticos.
	$sql = "
		SELECT Uptime
		FROM tm_uptime
		WHERE {$filtros['where']}
		ORDER BY ID
	";

	$stmt = $pdo->prepare($sql);
	$stmt->execute($filtros['params']);

	$valores = array_map(fn($row) => (float)$row['Uptime'], $stmt->fetchAll(PDO::FETCH_ASSOC));

	// Helper analítico compartido (similar: aplicarPonderacion para ranking).
	// Reusa cálculo común para preservar reglas estadísticas en toda la app.
	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
