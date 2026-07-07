<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

tmValidarAccesoApi();

/* Endpoint de histograma de downtime.
   Retorna bins estadísticos para modal y exportación. */
try {
	$pdo = getDB();
	// Filtro común (similares: estadisticas_uptime.php, riesgo.php, tendencia.php).
	// Aplica constructor común para no duplicar reglas de filtrado.
	$filtros = tmConstruirFiltrosTmDesdeRequest();

	// Extrae serie base ordenada para cálculo determinístico del histograma.
	$sql = "
		SELECT Horas AS Downtime
		FROM tm_uptime
		WHERE {$filtros['where']}
		ORDER BY ID
	";

	$stmt = $pdo->prepare($sql);
	$stmt->execute($filtros['params']);

	$valores = array_map(fn($row) => (float)$row['Downtime'], $stmt->fetchAll(PDO::FETCH_ASSOC));

	// Helper analítico compartido (similar: aplicarPonderacion para ponderación).
	// Delega cálculo de bins/densidades en módulo estadístico compartido.
	$histograma = calcularHistograma($valores);
	jsonResponse($histograma);
} catch (PDOException $e) {
	jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
	jsonError('Error: ' . $e->getMessage(), 500);
}
?>
