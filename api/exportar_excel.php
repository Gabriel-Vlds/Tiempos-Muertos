<?php
require __DIR__ . '/../includes/db.php';
require __DIR__ . '/../includes/helpers.php';
require __DIR__ . '/../includes/stats.php';

/* == Salida CSV y formato de archivo == */
function exportarCsvSecciones(array $secciones, string $nombreArchivo): void {
    // Emite encabezados de descarga directa para que navegador trate la respuesta como archivo.
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $nombreArchivo . '"');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');

    // Canal de escritura en streaming (evita construir todo el CSV en memoria).
    $salida = fopen('php://output', 'w');
    if ($salida === false) {
        jsonError('No se pudo abrir la salida de exportacion.', 500);
    }

    // BOM UTF-8 para compatibilidad con Excel en Windows.
    fwrite($salida, "\xEF\xBB\xBF");
    // Fuerza a Excel a interpretar el separador correcto del CSV.
    fwrite($salida, "sep=;\r\n");

    $primeraSeccion = true;
    foreach ($secciones as $seccion) {
        // Cada sección define título, cabeceras y filas de datos.
        $titulo = (string)($seccion['titulo'] ?? '');
        $headers = is_array($seccion['headers'] ?? null) ? $seccion['headers'] : [];
        $rows = is_array($seccion['rows'] ?? null) ? $seccion['rows'] : [];

        // Calcula ancho máximo para mantener filas homogéneas (similar: rellenarFilaCsv).
        $ancho = count($headers);
        foreach ($rows as $row) {
            if (is_array($row)) {
                $ancho = max($ancho, count($row));
            }
        }
        if ($ancho < 1){
            $ancho = 1;
        }

        if (!$primeraSeccion) {
            fputcsv($salida, array_fill(0, $ancho, ''), ';');
            fputcsv($salida, array_fill(0, $ancho, ''), ';');
        }
        $primeraSeccion = false;

        if ($titulo !== '') {
            fputcsv($salida, rellenarFilaCsv([$titulo], $ancho), ';');
        }

        if (!empty($headers)) {
            fputcsv($salida, rellenarFilaCsv($headers, $ancho), ';');
        }

        foreach ($rows as $row) {
            $fila = is_array($row) ? $row : [$row];
            fputcsv($salida, rellenarFilaCsv($fila, $ancho), ';');
        }
    }

    fclose($salida);
    exit;
}

/* Rellena o recorta una fila al ancho objetivo.
    Garantiza estructura tabular uniforme en cada sección del CSV. */
function rellenarFilaCsv(array $fila, int $ancho): array {
    $fila = array_map('normalizarCeldaCsv', array_values($fila));
    $faltan = $ancho - count($fila);
    if ($faltan > 0){
        $fila = array_merge($fila, array_fill(0, $faltan, ''));
    }
    return $fila;
}

/* Normaliza una celda para exportación segura.
    Corrige texto inválido y conserva números para Excel. */
function normalizarCeldaCsv($valor) {
    if (is_int($valor) || is_float($valor)) {
        return $valor;
    }

    if ($valor === null) {
        return '';
    }

    $texto = trim((string)$valor);
    if ($texto === '') {
        return '';
    }

    // Repara mojibake comun (ej: CÃ³digo) cuando una cadena UTF-8 se interpreta como ISO-8859-1.
    if (strpos($texto, 'Ã') !== false || strpos($texto, 'Â') !== false) {
        if (function_exists('mb_convert_encoding')) {
            $reparado = @mb_convert_encoding($texto, 'UTF-8', 'ISO-8859-1');
            if (is_string($reparado) && $reparado !== '') {
                $texto = $reparado;
            }
        } elseif (function_exists('iconv')) {
            $reparado = @iconv('ISO-8859-1', 'UTF-8//IGNORE', $texto);
            if (is_string($reparado) && $reparado !== '') {
                $texto = $reparado;
            }
        }
    }

    return $texto;
}

/* == Normalización de valores y listas == */
/* Convierte cualquier entrada a texto limpio.
    Evita variaciones de formato al construir filtros y títulos. */
function normalizarTexto($valor): string {
    // Helper base de texto (similares: normalizarCeldaCsv, normalizarListaValores).
    if (is_array($valor)) {
        $valor = implode(',', array_map(static fn($item): string => trim((string)$item), $valor));
    }
    return trim((string)$valor);
}

/* Convierte entrada simple/CSV/array a lista depurada.
    Se usa para filtros IN sin elementos vacíos ni ruido. */
function normalizarListaValores($valor): array {
    // Convierte cualquier forma de entrada en una lista de strings limpios.
    if (is_array($valor)) {
        $items = $valor;
    } else {
        $texto = normalizarTexto($valor);
        if ($texto === '') {
            return [];
        }
        $items = strpos($texto, ',') !== false ? explode(',', $texto) : [$texto];
    }

    return array_values(array_filter(array_map('normalizarTexto', $items), static fn(string $item): bool => $item !== ''));
}

/* Normaliza códigos desde campos codigo/codigos.
    Unifica contrato para exportación antigua y modal actual. */
function normalizarListaCodigosExportacion(array $filtros): array {
    // Prioriza lista explícita de codigos; si no existe, usa campo codigo como fallback.
    $codigos = normalizarListaValores($filtros['codigos'] ?? []);
    if (!empty($codigos)) {
        return $codigos;
    }

    $codigo = normalizarTexto($filtros['codigo'] ?? '');
    if ($codigo === '') {
        return [];
    }

    return strpos($codigo, ',') !== false ? normalizarListaValores($codigo) : [$codigo];
}

/* Formatea decimales para CSV sin perder lectura numérica.
    Mantiene alineación y cálculos correctos en Excel. */
function formatearDecimalCsv($valor): string {
    if (!is_numeric($valor)) {
        return normalizarTexto($valor);
    }

    // Mantiene tipo numerico para que Excel alinee columnas de forma consistente.
    return (string)round((float)$valor, 4);
}

/* Valida fecha obligatoria en formato esperado.
    Evita consultas ambiguas y errores de interpretación SQL. */
function validarFechaRequerida(string $fecha, string $nombreCampo): void {
    if ($fecha === '') {
        jsonError("Falta el parametro: {$nombreCampo}");
    }
    if (!validarFecha($fecha)) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD.');
    }
}

/* Obtiene filtros de una sección específica del payload.
    Permite exportar solo bloques solicitados por el usuario. */
function obtenerSeccion(array $payload, string $clave): array {
    // Busca la sección solicitada dentro del contrato unificado de exportación.
    $secciones = $payload['secciones'] ?? [];
    if (!is_array($secciones)) {
        return [];
    }

    foreach ($secciones as $seccion) {
        if (!is_array($seccion)) {
            continue;
        }
        if (($seccion['clave'] ?? '') === $clave) {
            return is_array($seccion['filtros'] ?? null) ? $seccion['filtros'] : [];
        }
    }

    return [];
}

/* Añade condición exacta campo = valor cuando existe dato.
    Reduce duplicación al componer WHERE dinámicos. */
function agregarCondicionIgual(array &$params, array $filtros, string $campoFiltro, string $campoSql, string $nombreParametro): string {
    // Helper de cláusula exacta (similares: agregarCondicionLista, construirFiltroBase).
    $valor = normalizarTexto($filtros[$campoFiltro] ?? '');
    if ($valor === '') {
        return '';
    }

    $params[$nombreParametro] = $valor;
    return " AND {$campoSql} = {$nombreParametro}";
}

/* Añade condición IN con parámetros enlazados.
    Protege contra inyección y soporta múltiples filtros. */
function agregarCondicionLista(array &$params, array $filtros, string $campoFiltro, string $campoSql, string $prefijoParametro): string {
    // Helper IN parametrizado para listas dinámicas.
    $valores = normalizarListaValores($filtros[$campoFiltro] ?? []);
    if (empty($valores)) {
        return '';
    }

    $placeholders = [];
    foreach ($valores as $indice => $valor) {
        $parametro = ':' . $prefijoParametro . '_' . $indice;
        $placeholders[] = $parametro;
        $params[$parametro] = $valor;
    }

    return ' AND ' . $campoSql . ' IN (' . implode(',', $placeholders) . ')';
}

/* == Construcción de filtros SQL ==
   Arma la base común de filtros para que todas las consultas partan igual. */
function construirFiltroBase(array $filtros, array &$params): string {
    // Helper principal de WHERE compartido (similares: tmConstruirFiltrosTmDesdeRequest en includes/helpers.php).
    $fechaIni = normalizarTexto($filtros['fechaIni'] ?? '');
    $fechaFin = normalizarTexto($filtros['fechaFin'] ?? '');

    validarFechaRequerida($fechaIni, 'fechaIni');
    validarFechaRequerida($fechaFin, 'fechaFin');

    $params[':fechaIni'] = $fechaIni;
    $params[':fechaFin'] = $fechaFin;

    $sql = ' WHERE Fecha BETWEEN :fechaIni AND :fechaFin';
    $sql .= agregarCondicionLista($params, $filtros, 'planta', 'Planta', 'planta');
    $sql .= agregarCondicionIgual($params, $filtros, 'equipo', 'Equipo', ':equipo');
    $sql .= agregarCondicionIgual($params, $filtros, 'programado', 'Programado', ':programado');

    return $sql;
}

/* == Consulta de ponderación == */
/* Consulta ranking ponderado de horas y eventos.
    Sirve para priorizar equipos en decisiones operativas. */
function consultarPonderacion(PDO $pdo, array $filtros): array {
    // Consulta de ranking + transformación (similar: aplicarPonderacion en includes/stats.php).
    $pesoHoras = (float)($filtros['pesoHoras'] ?? 0.5);
    $pesoEventos = (float)($filtros['pesoEventos'] ?? 0.5);

    if ($pesoHoras < 0 || $pesoHoras > 1 || $pesoEventos < 0 || $pesoEventos > 1) {
        jsonError('Los pesos deben estar entre 0 y 1.');
    }

    $params = [];
    $sql = "
        SELECT Planta, Mini, Equipo,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime";
    $sql .= construirFiltroBase($filtros, $params);
    $sql .= "
        GROUP BY Planta, Mini, Equipo
        ORDER BY TotalHoras DESC, TotalEventos DESC
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $rows = aplicarPonderacion($rows, $pesoHoras, $pesoEventos);

    return [
        'titulo' => 'Ponderacion',
        'headers' => ['Planta', 'Mini', 'Equipo', 'TotalHoras', 'TotalEventos', 'Ponderacion'],
        'rows' => array_map(static fn(array $row): array => [
            $row['Planta'] ?? '',
            $row['Mini'] ?? '',
            $row['Equipo'] ?? '',
            formatearDecimalCsv($row['TotalHoras'] ?? 0),
            (int)($row['TotalEventos'] ?? 0),
            formatearDecimalCsv($row['Ponderacion'] ?? 0),
        ], $rows),
    ];
}

/* == Consulta de riesgo == */
/* Consulta top de códigos TM por impacto.
    Resume severidad para monitoreo y acciones preventivas. */
function consultarRiesgo(PDO $pdo, array $filtros): array {
    // Consulta de severidad por código TM (similar conceptual: api/riesgo.php para vista online).
    $params = [];
    $sql = "
        SELECT Planta, Equipo, Codigo, Descripcion,
               SUM(Horas) AS TotalHoras,
               COUNT(*) AS TotalEventos
        FROM tm_uptime";
    $sql .= construirFiltroBase($filtros, $params);

    $codigos = normalizarListaCodigosExportacion($filtros);
    if (!empty($codigos)) {
        $placeholders = [];
        foreach ($codigos as $indice => $codigo) {
            $parametro = ':codigo_' . $indice;
            $placeholders[] = $parametro;
            $params[$parametro] = $codigo;
        }
        $sql .= ' AND Codigo IN (' . implode(',', $placeholders) . ')';
    }

    $sql .= "
        GROUP BY Planta, Equipo, Codigo, Descripcion
        ORDER BY TotalHoras DESC, TotalEventos DESC
        LIMIT 50
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

    return [
        'titulo' => 'Riesgo (Top 50)',
        'headers' => ['Planta', 'Equipo', 'Codigo', 'Descripcion', 'TotalHoras', 'TotalEventos'],
        'rows' => array_map(static fn(array $row): array => [
            $row['Planta'] ?? '',
            $row['Equipo'] ?? '',
            $row['Codigo'] ?? '',
            $row['Descripcion'] ?? '',
            formatearDecimalCsv($row['TotalHoras'] ?? 0),
            (int)($row['TotalEventos'] ?? 0),
        ], $rows),
    ];
}

/* == Consulta de histogramas == */
/* Construye bins de histograma para downtime/uptime.
    Estandariza salida estadística para CSV y reportes. */
function consultarSerieHistograma(PDO $pdo, array $filtros, string $tipo, string $columnaValor): array {
    // Pipeline histograma: extrae serie -> calcula bins -> adapta a layout CSV.
    $params = [];
    $sql = 'SELECT ' . $columnaValor . ' AS Valor FROM tm_uptime';
    $sql .= construirFiltroBase($filtros, $params);

    $rawCodigos = normalizarListaValores($filtros['codigos'] ?? []);
    $codigos = array_map(static function($c) {
        $p = strpos($c, '|');
        return ($p !== false) ? substr($c, 0, $p) : $c;
    }, $rawCodigos);

    if (!empty($codigos)) {
        $placeholders = [];
        foreach ($codigos as $indice => $codigo) {
            $parametro = ':codigo_' . $indice;
            $placeholders[] = $parametro;
            $params[$parametro] = $codigo;
        }
        $sql .= ' AND Codigo IN (' . implode(',', $placeholders) . ')';
    } else {
        $codigo = normalizarTexto($filtros['codigo'] ?? '');
        if ($codigo !== '') {
            $p = strpos($codigo, '|');
            $codigoLimpio = ($p !== false) ? substr($codigo, 0, $p) : $codigo;
            $params[':codigo'] = $codigoLimpio;
            $sql .= ' AND Codigo = :codigo';
        }
    }

    $sql .= ' ORDER BY ID';

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $valores = array_map(static fn(array $row): float => (float)$row['Valor'], $stmt->fetchAll(PDO::FETCH_ASSOC));
    $histograma = calcularHistograma($valores);

    return array_map(static function (array $row) use ($tipo): array {
        $inicio = formatearDecimalCsv($row['inicio'] ?? 0);
        $fin = formatearDecimalCsv($row['fin'] ?? 0);

        return [
            $tipo,
            $inicio . ' - ' . $fin,
            $inicio,
            $fin,
            (int)($row['frecuencia'] ?? 0),
            formatearDecimalCsv($row['densidad'] ?? 0),
            formatearDecimalCsv($row['densidadAcumulada'] ?? 0),
        ];
    }, $histograma['bins']);
}

/* == Consulta de estadísticas == */
/* Ensambla sección estadística consolidada.
    Combina downtime y uptime según tipo solicitado. */
function consultarEstadisticas(PDO $pdo, array $filtros): array {
    // Orquestador estadístico (similares: consultarSerieHistograma y consultarEstadisticasPorCodigo).
   $tipoEstadistica = strtolower(normalizarTexto($filtros['tipoEstadistica'] ?? 'ambos'));
   if (!in_array($tipoEstadistica, ['ambos', 'downtime', 'uptime'])){
    jsonError('Tipo de estadistica invalido. Usa Downtime, uptime o ambos (valor por defecto).');
   }

   $plantaLabel = normalizarTexto($filtros['planta'] ?? '') ?: 'Todas';
   $equipoLabel = normalizarTexto($filtros['equipo'] ?? '') ?: 'Todos';
   $codigo = normalizarTexto($filtros['codigo'] ?? '');

   $rows = [];
   if ($tipoEstadistica === 'ambos' || $tipoEstadistica === 'downtime') {
    $rows = array_merge($rows, consultarSerieHistograma($pdo, $filtros, 'Downtime', 'Horas'));
   }
   if ($tipoEstadistica === 'ambos' || $tipoEstadistica === 'uptime') {
    $rows = array_merge($rows, consultarSerieHistograma($pdo, $filtros, 'Uptime', 'Uptime'));
   }

   return [
    'titulo' => 'Estadisticas de TM' . ($codigo ? " - Codigo: $codigo" : ''),
    'headers' => ['Planta', 'Equipo', 'CodigoTM', 'Tipo', 'Inicio', 'Fin', 'Frecuencia', 'Densidad', 'DensidadAcumulada'],
    'rows' => array_map(static function (array $row) use ($plantaLabel, $equipoLabel, $codigo): array {
        return [
            $plantaLabel,
            $equipoLabel,
            $codigo,
            $row[0] ?? '', // Tipo
            $row[2] ?? '', // Inicio (Valor numérico)
            $row[3] ?? '', // Fin (Valor numérico)
            $row[4] ?? '', // Frecuencia
            $row[5] ?? '', // Densidad
            $row[6] ?? '', // DensidadAcumulada
        ];
    }, $rows),
];
}

/* == Consulta de estadísticas por código == */
/* Reutiliza la consulta estadística forzando un código.
    Permite exportación separada cuando se eligen múltiples TM. */
function consultarEstadisticasPorCodigo(PDO $pdo, array $filtros, string $codigo): array {
    // Wrapper especializado para iterar múltiples códigos sin duplicar lógica base.
    $filtrosCodigo = $filtros;
    $filtrosCodigo['codigo'] = $codigo;
    $filtrosCodigo['codigos'] = [];

    $seccion = consultarEstadisticas($pdo, $filtrosCodigo);

    return $seccion;
}

/* == Compatibilidad con exportación antigua == */
/* Construye payload fallback para flujo legacy drilldown.
    Mantiene compatibilidad con integraciones aún no migradas. */
function construirPayloadLegado(): array {
    // Compatibilidad backward: transforma querystring antigua al contrato moderno de secciones.
    $codigo = normalizarTexto($_GET['codigo'] ?? '');
    $descripcion = normalizarTexto($_GET['descripcion'] ?? '');
    $tipoEstadistica = normalizarTexto($_GET['tipoEstadistica'] ?? 'ambos');

    return [
        'secciones' => [
            [
                'clave' => 'ponderacion',
                'filtros' => [
                    'fechaIni' => $_GET['fechaIni'] ?? '',
                    'fechaFin' => $_GET['fechaFin'] ?? '',
                    'planta' => $_GET['planta'] ?? '',
                    'equipo' => $_GET['equipo'] ?? '',
                    'programado' => $_GET['programado'] ?? '',
                    'pesoHoras' => $_GET['pesoHoras'] ?? 0.5,
                    'pesoEventos' => $_GET['pesoEventos'] ?? 0.5,
                ],
            ],
            [
                'clave' => 'riesgo',
                'filtros' => [
                    'fechaIni' => $_GET['fechaIni'] ?? '',
                    'fechaFin' => $_GET['fechaFin'] ?? '',
                    'planta' => $_GET['planta'] ?? '',
                    'equipo' => $_GET['equipo'] ?? '',
                    'programado' => $_GET['programado'] ?? '',
                ],
            ],
            [
                'clave' => 'estadisticas',
                'filtros' => [
                    'fechaIni' => $_GET['fechaIni'] ?? '',
                    'fechaFin' => $_GET['fechaFin'] ?? '',
                    'planta' => $_GET['planta'] ?? '',
                    'equipo' => $_GET['equipo'] ?? '',
                    'programado' => $_GET['programado'] ?? '',
                    'codigo' => $codigo,
                    'descripcion' => $descripcion,
                    'tipoEstadistica' => $tipoEstadistica,
                ],
            ],
        ],
    ];
}

/* Ejecuta exportación unificada con validación CSRF.
    Genera secciones solicitadas y devuelve descarga CSV final. */
try {
    // Seguridad de entrada: solo POST con CSRF válido.
    tmValidarPostConCsrf();
    $payloadJson = normalizarTexto(getParam('payload', ''));
    if ($payloadJson !== '') {
        // Flujo principal: payload serializado desde modal de exportación.
        $payload = json_decode($payloadJson, true);
        if (!is_array($payload)) {
            jsonError('No se pudo interpretar el payload de exportacion.');
        }
    } else {
        // Fallback legacy: solo se permite para vista drilldown histórica.
        $vista = normalizarTexto(getParam('vista', ''));
        if ($vista !== 'drilldown') {
            jsonError('Falta el payload de exportacion.');
        }
        $payload = construirPayloadLegado();
    }

    $pdo = getDB();
    $secciones = [];

    $filtrosPonderacion = obtenerSeccion($payload, 'ponderacion');
    $filtrosRiesgo = obtenerSeccion($payload, 'riesgo');
    $filtrosEstadisticas = obtenerSeccion($payload, 'estadisticas');

    if (!empty($filtrosPonderacion)) {
        $secciones[] = consultarPonderacion($pdo, $filtrosPonderacion);
    }
    if (!empty($filtrosRiesgo)) {
        $secciones[] = consultarRiesgo($pdo, $filtrosRiesgo);
    }
    if (!empty($filtrosEstadisticas)) {
        // Si vienen varios códigos, exporta una sección por código para lectura separada.
        $codigosEstadisticas = normalizarListaCodigosExportacion($filtrosEstadisticas);
        if (!empty($codigosEstadisticas)) {
            foreach ($codigosEstadisticas as $codigoEstadistica) {
                $secciones[] = consultarEstadisticasPorCodigo($pdo, $filtrosEstadisticas, $codigoEstadistica);
            }
        } else {
            $secciones[] = consultarEstadisticas($pdo, $filtrosEstadisticas);
        }
    }

    if (empty($secciones)) {
        jsonError('No hay secciones validas para exportar.');
    }

    $nombreBase = 'export_drilldown_' . date('Ymd_His');
    exportarCsvSecciones($secciones, $nombreBase . '.csv');
} catch (PDOException $e) {
    jsonError('Error de BD: ' . $e->getMessage(), 500);
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
