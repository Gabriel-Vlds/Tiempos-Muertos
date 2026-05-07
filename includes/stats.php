<?php
function aplicarPonderacion(array $rows, float $pesoHoras, float $pesoEventos): array {
	if (empty($rows)) return [];

	$horas = array_map(fn($r) => (float)$r['TotalHoras'], $rows);
	$eventos = array_map(fn($r) => (float)$r['TotalEventos'], $rows);

	$minHoras = min($horas);
	$maxHoras = max($horas);
	$minEventos = min($eventos);
	$maxEventos = max($eventos);

	$denHoras = ($maxHoras - $minHoras) ?: 1.0;
	$denEventos = ($maxEventos - $minEventos) ?: 1.0;

	foreach ($rows as &$row) {
		$normHoras = ((float)$row['TotalHoras'] - $minHoras) / $denHoras;
		$normEventos = ((float)$row['TotalEventos'] - $minEventos) / $denEventos;
		$row['Ponderacion'] = ($normHoras * $pesoHoras) + ($normEventos * $pesoEventos);
	}
	unset($row);

	usort($rows, fn($a, $b) => $b['Ponderacion'] <=> $a['Ponderacion']);
	return $rows;
}

function calcularHistograma(array $valores): array {
	$n = count($valores);
	if ($n === 0) {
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

	$range = $max - $min;
	$width = $range > 0 ? $range / $k : 1.0;

	$bins = array_fill(0, $k, 0);

	foreach ($valores as $valor) {
		if ($range == 0) {
			$index = 0;
		} else {
			$index = (int)floor(($valor - $min) / $width);
			if ($index >= $k) $index = $k - 1;
		}
		$bins[$index]++;
	}

	$rows = [];
	$acum = 0.0;
	for ($i = 0; $i < $k; $i++) {
		$inicio = $min + ($i * $width);
		$fin = ($i === $k - 1) ? $max : $inicio + $width;
		$frecuencia = $bins[$i];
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
