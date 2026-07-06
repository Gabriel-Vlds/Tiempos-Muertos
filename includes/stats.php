<?php
/* Helper principal de ranking ponderado (similares: calcularHistograma para salida estadística estructurada).
   Normaliza dos métricas heterogéneas para combinarlas en un score comparable. */
function aplicarPonderacion(array $rows, float $pesoHoras, float $pesoEventos): array {
	// Sin filas no hay ranking; se devuelve estructura vacía estable.
	if (empty($rows)) return [];

	// Separa cada métrica para calcular su escala relativa.
	$horas = array_map(fn($r) => (float)$r['TotalHoras'], $rows);
	$eventos = array_map(fn($r) => (float)$r['TotalEventos'], $rows);

	// Límites del dataset para normalización min-max.
	$minHoras = min($horas);
	$maxHoras = max($horas);
	$minEventos = min($eventos);
	$maxEventos = max($eventos);

	// Evita división entre cero cuando todos los valores son iguales.
	$denHoras = ($maxHoras - $minHoras) ?: 1.0;
	$denEventos = ($maxEventos - $minEventos) ?: 1.0;

	foreach ($rows as &$row) {
		// Normaliza cada eje a rango [0,1] para ponderar sin sesgo de magnitud.
		$normHoras = ((float)$row['TotalHoras'] - $minHoras) / $denHoras;
		$normEventos = ((float)$row['TotalEventos'] - $minEventos) / $denEventos;
		// Score final: combinación lineal de horas y eventos.
		$row['Ponderacion'] = ($normHoras * $pesoHoras) + ($normEventos * $pesoEventos);
	}
	unset($row);

	// Orden descendente para entregar directamente top de criticidad.
	usort($rows, fn($a, $b) => $b['Ponderacion'] <=> $a['Ponderacion']);
	return $rows;
}

/* Helper principal de histogramas (similares: aplicarPonderacion para transformar listas en estructuras analíticas).
   Convierte una serie numérica en bins con frecuencia y densidades acumuladas. */
function calcularHistograma(array $valores): array {
	$n = count($valores);
	if ($n === 0) {
		// Contrato estable para frontend incluso sin observaciones.
		return [
			'bins' => [],
			'n' => 0,
			'k' => 0,
			'min' => null,
			'max' => null,
		];
	}

	$min = min($valores);
	$max = max($valores);

	// Regla de Sturges: k = 1 + log2(n)
	$k = (int)ceil(1 + log($n, 2));
	if ($k < 1) $k = 1;

	// Ancho de bin uniforme para simplificar lectura visual del histograma.
	$range = $max - $min;
	$width = $range > 0 ? $range / $k : 1.0;

	$bins = array_fill(0, $k, 0);

	foreach ($valores as $valor) {
		if ($range == 0) {
			// Si no hay variación, todo cae en el primer bin.
			$index = 0;
		} else {
			// Mapea cada valor al bin correspondiente por posición relativa.
			$index = (int)floor(($valor - $min) / $width);
			if ($index >= $k) $index = $k - 1;
		}
		$bins[$index]++;
	}

	$rows = [];
	$acum = 0.0;
	for ($i = 0; $i < $k; $i++) {
		// Intervalo de cada bin; el último cierra en el máximo real.
		$inicio = $min + ($i * $width);
		$fin = ($i === $k - 1) ? $max : $inicio + $width;
		$frecuencia = $bins[$i];
		// Densidad relativa para comparar bins entre datasets de tamaño distinto.
		$densidad = $n > 0 ? $frecuencia / $n : 0.0;
		$acum += $densidad;

		$rows[] = [
			'inicio' => $inicio,
			'fin' => $fin,
			'frecuencia' => $frecuencia,
			'densidad' => $densidad,
			'densidadAcumulada' => $acum,
		];
	}

	return [
		'bins' => $rows,
		'n' => $n,
		'k' => $k,
		'min' => $min,
		'max' => $max,
	];
}
?>
