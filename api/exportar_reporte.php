<?php
require __DIR__ . '/../includes/helpers.php';
require_once __DIR__ . '/../includes/tcpdf/tcpdf.php';


define('RPT_LOGO_FILE',  __DIR__ . '/../assets/imagenes/logo_empresa.png');
define('RPT_LOGO_W',     15);    
define('RPT_LOGO_H',      0);    
define('RPT_LOGO_TOP',    4);    
define('RPT_LOGO_ALTO_EST', 8); 
define('RPT_IMG_W',     204);    
define('RPT_IMG_H',     102);    
define('RPT_GAP',         20);    
define('RPT_ESCALA_GRAFICA_ESTADISTICAS', 1.19);
define('RPT_TITULO_PT',   9);   
define('RPT_MAX_PAYLOAD_BYTES', 16 * 1024 * 1024);
define('RPT_MAX_GRAFICAS', 8);
define('RPT_MAX_BASE64_IMG_BYTES', 6 * 1024 * 1024);
define('RPT_MAX_IMG_BIN_BYTES', 4 * 1024 * 1024);
define('RPT_MAX_FILAS_TABLA', 300);
define('RPT_MAX_FILAS_TABLA_PAREADA', 12);


/* Implementa cabecera y pie institucional del reporte.
    Estandariza identidad visual y paginación en todas las hojas. */
class CustomPDF extends TCPDF {
    public string $headerTitle = 'Reporte de tiempos muertos';
    public string $headerSubtitle = '';

     /* Dibuja logo y título en cada página.
         Aporta contexto visual sin depender del contenido renderizado. */
    public function Header() {
        $ml = $this->getMargins()['left'];
        $mr = $this->getMargins()['right'];
        $pw = $this->getPageWidth();

        // Logo en esquina derecha
        if (file_exists(RPT_LOGO_FILE)) {
            $logoX = $pw - $mr - RPT_LOGO_W;
            $this->Image(RPT_LOGO_FILE, $logoX, RPT_LOGO_TOP, RPT_LOGO_W, RPT_LOGO_H, 'PNG');
        }

        // Título y subtítulo centrados respecto al logo, usando todo el ancho útil.
        $anchoUtil = $pw - $ml - $mr;
        $this->SetFont('helvetica', 'B', 12);
        $this->SetXY($ml, RPT_LOGO_TOP);
        $this->MultiCell($anchoUtil, 5.2, $this->headerTitle !== '' ? $this->headerTitle : 'Reporte de tiempos muertos', 0, 'C', false, 1);

        if ($this->headerSubtitle !== '') {
            $this->SetFont('helvetica', '', 9);
            $this->SetX($ml);
            $this->MultiCell($anchoUtil, 4.5, $this->headerSubtitle, 0, 'C', false, 1);
        }
    }

     /* Muestra numeración total en pie de página.
         Facilita lectura y control al imprimir reportes extensos. */
    public function Footer() {
        $this->SetY(-13);
        $this->SetFont('helvetica', 'I', 8);
        $this->Cell(0, 10, 'Página ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages(), 0, false, 'C');
    }
}


/* Normaliza valores de entrada a texto simple.
    Evita inconsistencias al leer payload y títulos de secciones. */
function normalizarTexto($valor): string {
    // Helper base de saneado (similares: normalizarTexto en exportar_excel.php y tmNormalizarTexto en includes/helpers.php).
    if (is_array($valor)) {
        $valor = implode(',', array_map(static fn($item): string => trim((string)$item), $valor));
    }
    return trim((string)$valor);
}

/* Extrae filtros de una sección por clave.
    Permite mantener contrato flexible del payload sin romper el render. */
function obtenerSeccionFiltros(array $payload, string $clave): array {
    // Busca sección por clave sin depender del orden del arreglo.
    foreach ($payload['secciones'] ?? [] as $seccion) {
        if (is_array($seccion) && ($seccion['clave'] ?? '') === $clave) {
            return is_array($seccion['filtros'] ?? null) ? $seccion['filtros'] : [];
        }
    }
    return [];
}

/* Convierte fecha YYYY-MM-DD a dd/mm/YYYY para títulos del reporte.
   Mantiene el encabezado compacto y consistente con el formato solicitado. */
function formatearFechaReporte(string $fecha): string {
    $fecha = trim($fecha);
    if ($fecha === '') return '';

    $dt = DateTime::createFromFormat('Y-m-d', $fecha);
    if (!$dt) return $fecha;

    return $dt->format('d/m/Y');
}

/* Resuelve el contexto visible del encabezado a partir del payload.
   Prioriza la primera sección con planta/equipo para no duplicar fuentes de verdad. */
function construirEncabezadoReporte(array $payload): array {
    $comunes = is_array($payload['comunes'] ?? null) ? $payload['comunes'] : [];
    $fechaIni = formatearFechaReporte(normalizarTexto($comunes['fechaIni'] ?? ''));
    $fechaFin = formatearFechaReporte(normalizarTexto($comunes['fechaFin'] ?? ''));

    $rango = '';
    if ($fechaIni !== '' && $fechaFin !== '') {
        $rango = $fechaIni . ' a ' . $fechaFin;
    } elseif ($fechaIni !== '') {
        $rango = $fechaIni;
    } elseif ($fechaFin !== '') {
        $rango = $fechaFin;
    }

    $titulo = 'Reporte de tiempos muertos';
    if ($rango !== '') {
        $titulo .= ' ' . $rango;
    }

    $clavesPrioridad = ['tendencia', 'estadisticas', 'riesgo', 'ponderacion'];
    $planta = '';
    $equipo = '';

    foreach ($clavesPrioridad as $clave) {
        $filtros = obtenerSeccionFiltros($payload, $clave);
        $planta = normalizarTexto($filtros['planta'] ?? '');
        $equipo = normalizarTexto($filtros['equipo'] ?? '');
        if ($planta !== '' || $equipo !== '') {
            break;
        }
    }

    $subtitlePartes = array_values(array_filter([$planta, $equipo], static fn(string $valor): bool => $valor !== ''));
    return [
        'titulo' => $titulo,
        'subtitulo' => implode(' ', $subtitlePartes),
    ];
}

/* Lee y valida el payload de entrada.
    Aplica límite de tamaño para prevenir consumo excesivo de memoria. */
function obtenerPayloadEntrada(): array {
    // Lee payload crudo desde request y valida tamaño antes de parsear JSON.
    $json = normalizarTexto(getParam('payload', ''));
    if ($json === '') return [];

    if (strlen($json) > RPT_MAX_PAYLOAD_BYTES) {
        jsonError('El payload de exportación excede el tamaño permitido.', 413);
    }

    $dec = json_decode($json, true);
    if (!is_array($dec)) jsonError('No se pudo interpretar el payload de exportación.');
    return $dec;
}

/* Decodifica data URL a imagen binaria válida para TCPDF.
    Rechaza imágenes grandes para evitar saturar el proceso PHP. */
function decodificarImagenDataUrl(string $dataUrl): ?array {
    // Pipeline de validación: formato data URL -> tamaño base64 -> tamaño binario.
    if ($dataUrl === '' || strpos($dataUrl, 'data:image/') !== 0) return null;
    $partes = explode(',', $dataUrl, 2);
    if (count($partes) !== 2) return null;
    if (strlen($partes[1]) > RPT_MAX_BASE64_IMG_BYTES) return null;
    $binario = base64_decode($partes[1], true);
    if ($binario === false) return null;
    if (strlen($binario) > RPT_MAX_IMG_BIN_BYTES) return null;
    $ext = (stripos($partes[0], 'image/jpeg') !== false || stripos($partes[0], 'image/jpg') !== false) ? 'JPG' : 'PNG';
    return ['data' => $binario, 'extension' => $ext];
}

// Escribe bloque título+imagen y retorna la nueva coordenada Y.
// Permite apilar gráficas con separación consistente en la página.
function escribirBloqueGrafica(CustomPDF $pdf, string $titulo, array $decodificada): float {
    // Helper principal de pintura de gráficas (similares: renderizarGraficasPdf como orquestador de páginas).
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $imgX      = $margenes['left'] + (($anchoUtil - RPT_IMG_W) / 2);

    // Título
    $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5, $titulo !== '' ? $titulo : 'Gráfica', 0, 'L', false, 1);
    $pdf->Ln(2);

    // Imagen a tamaño fijo
    $yImg = $pdf->GetY();
    $pdf->Image('@' . $decodificada['data'], $imgX, $yImg, RPT_IMG_W, RPT_IMG_H, $decodificada['extension']);

    // Avanza el cursor al final de la imagen
    $pdf->SetY($yImg + RPT_IMG_H);
    return $pdf->GetY();
}

/* Dibuja el encabezado repetible del índice de riesgo en cada página.
   Repite el título y los nombres de columnas cuando la tabla se extiende. */
function dibujarEncabezadoIndiceRiesgoPagina(CustomPDF $pdf, string $titulo, float $anchoUtil, float $anchoTabla, float $xTabla): void {
    // Encabezado reutilizable para cortes de página en tabla extensa.
    $anchos = [0.07, 0.14, 0.41, 0.18, 0.20];
    $labels = ['#', 'Código', 'Descripción', 'Eventos', 'Horas downtime'];

    $margenes = $pdf->getMargins();
    $pdf->SetFont('helvetica', 'B', 9.5);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5.2, $titulo !== '' ? $titulo : 'Índice de códigos TM (Riesgo)', 0, 'L', false, 1);
    $pdf->Ln(1.4);

    $pdf->SetFont('helvetica', 'B', 8.3);
    $pdf->SetFillColor(44, 62, 80);
    $pdf->SetTextColor(255, 255, 255);

    $x = $xTabla;
    $y = $pdf->GetY();
    $alto = 6.2;
    foreach ($labels as $indice => $label) {
        $ancho = $anchoTabla * $anchos[$indice];
        $alineacion = in_array($indice, [0, 3, 4], true) ? 'C' : 'L';
        $pdf->MultiCell($ancho, $alto, $label, 1, $alineacion, true, 0, $x, $y, true, 0, false, true, $alto, 'M');
        $x += $ancho;
    }
    $pdf->SetTextColor(0, 0, 0);
    $pdf->SetY($y + $alto);
}

// Renderiza el indice de Riesgo en pagina(s) independiente(s), con dos registros por fila.
// Optimiza el uso del ancho para reducir cantidad de paginas.
function renderizarIndiceRiesgoPdf(CustomPDF $pdf, array $filasIndiceRiesgo, string $titulo = 'Índice de códigos TM (Riesgo)'): void {
    // Render tabular paginado (similar: renderizarTablaTendenciaPdf para detalle de tendencia).
    if (empty($filasIndiceRiesgo)) return;

    $filas = array_values(array_filter($filasIndiceRiesgo, 'is_array'));
    $filas = array_slice($filas, 0, RPT_MAX_FILAS_TABLA);

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $anchoTabla = $anchoUtil * 0.98;
    $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;
    $anchos = [0.07, 0.14, 0.41, 0.18, 0.20];
    $pageHeight = $pdf->getPageHeight() - $pdf->getBreakMargin();

    $pdf->SetY($pdf->GetY() + 17);
    dibujarEncabezadoIndiceRiesgoPagina($pdf, $titulo, $anchoUtil, $anchoTabla, $xTabla);

    foreach ($filas as $fila) {
        $indice = (int)($fila['indice'] ?? 0);
        $codigo = normalizarTexto($fila['codigo'] ?? '');
        $descripcion = normalizarTexto($fila['descripcion'] ?? '');
        $eventos = (string)((int)($fila['totalEventos'] ?? 0));
        $horas = number_format((float)($fila['totalHoras'] ?? 0), 2, '.', '');

        $celdas = [$indice, $codigo, $descripcion, $eventos, $horas];
        $alineaciones = ['C', 'L', 'L', 'C', 'C'];

        $pdf->SetFont('helvetica', '', 8.3);
        $altoFila = 0.0;
        foreach ($celdas as $posicion => $textoCelda) {
            $anchoCelda = $anchoTabla * $anchos[$posicion];
            $altoTexto = $pdf->getStringHeight($anchoCelda, (string)$textoCelda, false, true, '', 1);
            $altoFila = max($altoFila, $altoTexto + 1.4);
        }
        $altoFila = max($altoFila, 5.6);

        if (($pdf->GetY() + $altoFila) > $pageHeight) {
            $pdf->AddPage();
            $pdf->SetY($pdf->GetY() + 17);
            dibujarEncabezadoIndiceRiesgoPagina($pdf, $titulo, $anchoUtil, $anchoTabla, $xTabla);
        }

        $x = $xTabla;
        $y = $pdf->GetY();
        foreach ($celdas as $posicion => $textoCelda) {
            $anchoCelda = $anchoTabla * $anchos[$posicion];
            $pdf->MultiCell($anchoCelda, $altoFila, (string)$textoCelda, 1, $alineaciones[$posicion], false, 0, $x, $y, true, 0, false, true, $altoFila, 'M');
            $x += $anchoCelda;
        }
        $pdf->SetY($y + $altoFila);
    }
}

// Renderiza gráficas validadas con paginación 2 por hoja.
// Limita la carga para mantener estable la generación del PDF.
function renderizarGraficasPdf(CustomPDF $pdf, array $graficas, array $filasIndiceRiesgo = [], string $tituloIndiceRiesgo = ''): int {
    // Orquestador de bloques gráficos (similares: renderizarGraficaYTablaEstadisticaPdf para layout mixto).
    // Filtra solo las que tienen imagen válida
    $validas = [];
    foreach (array_slice($graficas, 0, RPT_MAX_GRAFICAS) as $g) {
        if (!is_array($g)) continue;
        $dec = decodificarImagenDataUrl(normalizarTexto($g['imagen'] ?? ''));
        if ($dec !== null) {
            $validas[] = [
                'clave' => normalizarTexto($g['clave'] ?? ''),
                'titulo' => normalizarTexto($g['titulo'] ?? ''),
                'dec' => $dec, 
            ];
        }
    }

    // Fuerza Ponderación + Riesgo al inicio para que compartan la primera página.
    $ordenInicial = ['ponderacion', 'riesgo'];
    $prioritarias = [];
    $resto = [];

    foreach ($ordenInicial as $clavePrioritaria) {
        foreach ($validas as $item) {
            if (($item['clave'] ?? '') === $clavePrioritaria) {
                $prioritarias[] = $item;
                break;
            }
        }
    }
    foreach ($validas as $item) {
        if (!in_array($item, $prioritarias, true)) {
            $resto[] = $item;
        }
    }
    $validas = array_merge($prioritarias, $resto);

    $total = count($validas);
    if ($total === 0) return 0;

    $indiceRenderizado = false;

    // Agrupa de a 2 por página.
    for ($i = 0; $i < $total;) {
        $pdf->AddPage();

        // Desplaza 17mm (~4rem) hacia abajo para separar del header
        $pdf->SetY($pdf->GetY() + 17);

        // Primera gráfica de la página
        $actual = $validas[$i];
        escribirBloqueGrafica($pdf, $actual['titulo'], $actual['dec']);
        $clavesPagina = [$actual['clave'] ?? ''];
        $i++;

        // Segunda gráfica si existe
        if (isset($validas[$i])) {
            $pdf->Ln(RPT_GAP);
            escribirBloqueGrafica($pdf, $validas[$i]['titulo'], $validas[$i]['dec']);
            $clavesPagina[] = $validas[$i]['clave'] ?? '';
            $i++;
        }

        // La pagina siguiente a Ponderacion+Riesgo contiene el indice de equivalencias.
        if (
            !$indiceRenderizado
            && in_array('ponderacion', $clavesPagina, true)
            && in_array('riesgo', $clavesPagina, true)
        ) {
            renderizarIndiceRiesgoPdf($pdf, $filasIndiceRiesgo, $tituloIndiceRiesgo);
            $indiceRenderizado = true;
        }
    }

    // Si por algun motivo no hubo pagina combinada, renderiza el indice al final de graficas.
    if (!$indiceRenderizado && !empty($filasIndiceRiesgo)) {
        renderizarIndiceRiesgoPdf($pdf, $filasIndiceRiesgo, $tituloIndiceRiesgo);
    }

    return $total;
}


// Renderiza grafica y tabla de estadistica en la misma pagina.
// Mantiene pares visuales: uptime con uptime y downtime con downtime.
function renderizarGraficaYTablaEstadisticaPdf(CustomPDF $pdf, ?array $grafica, array $tabla, string $tipo = 'uptime'): bool {
    // Layout acoplado gráfico+tabla en misma hoja (similares: renderizarGraficasPdf + renderizarTablaTendenciaPdf por separado).
    $filas = is_array($tabla['filas'] ?? null) ? $tabla['filas'] : [];
    $filas = array_slice($filas, 0, RPT_MAX_FILAS_TABLA_PAREADA);

    $dec = null;
    $tituloGrafica = '';
    if (is_array($grafica)) {
        // Decodifica imagen exportada desde frontend para incrustarla en PDF.
        $tituloGrafica = normalizarTexto($grafica['titulo'] ?? '');
        $dec = decodificarImagenDataUrl(normalizarTexto($grafica['imagen'] ?? ''));
    }

    if (empty($filas) && $dec === null) {
        return false;
    }

    $esUptime = $tipo === 'uptime';
    $tituloTabla = normalizarTexto($tabla['titulo'] ?? '');
    if ($tituloTabla === '') {
        $tituloTabla = $esUptime ? 'Tabla de intervalos (Uptime)' : 'Tabla de intervalos (Downtime)';
    }

    $totalFrecuencia = (float)($tabla['totalFrecuencia'] ?? 0);
    if ($totalFrecuencia <= 0) {
        $totalFrecuencia = array_reduce($filas, static fn($s, $f) => $s + (float)($f['frecuencia'] ?? 0), 0.0);
    }

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $pdf->SetY($pdf->GetY() + 17);

    if ($dec !== null) {
        // Escala exclusiva de estadísticas para ajustar espacio sin alterar otras gráficas.
        $baseW = min(RPT_IMG_W, $anchoUtil * 0.9);
        $baseH = min(RPT_IMG_H, 74.0);
        $imgW = $baseW * RPT_ESCALA_GRAFICA_ESTADISTICAS;
        $imgH = $baseH * RPT_ESCALA_GRAFICA_ESTADISTICAS;
        $imgX = $margenes['left'] + (($anchoUtil - $imgW) / 2);

        $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
        $pdf->SetX($margenes['left']);
        $pdf->MultiCell($anchoUtil, 5, $tituloGrafica !== '' ? $tituloGrafica : 'Gráfica', 0, 'L', false, 1);
        $pdf->Ln(1.5);

        $yImg = $pdf->GetY();
        $pdf->Image('@' . $dec['data'], $imgX, $yImg, $imgW, $imgH, $dec['extension']);
        $pdf->SetY($yImg + $imgH + 3);
    }

    if (empty($filas)) {
        return true;
    }

    $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5, $tituloTabla, 0, 'L', false, 1);
    $pdf->Ln(1.5);

    $anchoTabla = $anchoUtil * 0.94;
    $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;

    $html = '
    <style>
        table { border-collapse: collapse; width: 100%; font-size: 8.3pt; }
        th { background-color: #f5f5f5; color: #333; font-weight: bold; text-align: center; }
        td { text-align: center; color: #333; }
    </style>
    <table border="1" cellpadding="4">
        <tr>
            <th style="width:24%;">Intervalo</th>
            <th style="width:12%;">Inicio</th>
            <th style="width:12%;">Fin</th>
            <th style="width:12%;">Frecuencia</th>
            <th style="width:20%;">Densidad</th>
            <th style="width:20%;">Densidad acumulada</th>
        </tr>';

    $densidadAcumulada = 0.0;
    foreach ($filas as $fila) {
        if (!is_array($fila)) continue;
        $inicio = (float)($fila['inicio'] ?? 0);
        $fin = (float)($fila['fin'] ?? 0);
        $frecuencia = (float)($fila['frecuencia'] ?? 0);
        $densidad = isset($fila['densidad'])
            ? (float)$fila['densidad']
            : ($totalFrecuencia > 0 ? $frecuencia / $totalFrecuencia : 0.0);
        $densidadAcumulada = isset($fila['densidadAcumulada'])
            ? (float)$fila['densidadAcumulada']
            : ($densidadAcumulada + $densidad);

        $intervalo = number_format($inicio, 2, '.', '') . ' - ' . number_format($fin, 2, '.', '');
        $html .= '<tr>'
            . '<td>' . htmlspecialchars($intervalo, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</td>'
            . '<td>' . number_format($inicio, 2, '.', '') . '</td>'
            . '<td>' . number_format($fin, 2, '.', '') . '</td>'
            . '<td>' . (int)$frecuencia . '</td>'
            . '<td>' . number_format($densidad, 4, '.', '') . '</td>'
            . '<td>' . number_format($densidadAcumulada, 4, '.', '') . '</td>'
            . '</tr>';
    }

    $html .= '</table>';
    $pdf->SetX($xTabla);
    $pdf->writeHTMLCell($anchoTabla, 0, $xTabla, $pdf->GetY(), $html, 0, 1);

    return true;
}

// Renderiza tabla de detalle de tendencia en una pagina dedicada.
// Resume codigo, periodo, formato y duracion de TM por fila.
function renderizarTablaTendenciaPdf(CustomPDF $pdf, array $tablaTendencia): bool {
    // Tabla de detalle por formato/periodo (similar: renderizarIndiceRiesgoPdf para listado extenso).
    $filas = is_array($tablaTendencia['filas'] ?? null) ? $tablaTendencia['filas'] : [];
    if (empty($filas)) return false;

    $filas = array_slice($filas, 0, RPT_MAX_FILAS_TABLA);
    $titulo = normalizarTexto($tablaTendencia['titulo'] ?? '');
    if ($titulo === '') $titulo = 'Tabla de tendencia (detalle por formato)';

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $anchoTabla = $anchoUtil * 0.96;
    $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;
    $anchos = [0.05, 0.12, 0.19, 0.20, 0.14, 0.14, 0.16];
    $labels = ['#', 'Código', '% TM del formato', 'Formato de produccion', 'Inicio', 'Fin', 'Duracion TM (h)'];
    $alineaciones = ['C', 'C', 'C', 'L', 'C', 'C', 'C'];
    $pageHeight = $pdf->getPageHeight() - $pdf->getBreakMargin();

    $dibujarEncabezadoPagina = static function () use ($pdf, $titulo, $margenes, $anchoUtil, $xTabla, $anchoTabla, $labels, $anchos): void {
        $pdf->SetY($pdf->GetY() + 17);
        $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
        $pdf->SetX($margenes['left']);
        $pdf->MultiCell($anchoUtil, 5, $titulo, 0, 'L', false, 1);
        $pdf->Ln(1.5);

        $pdf->SetFont('helvetica', 'B', 8.3);
        $pdf->SetFillColor(245, 245, 245);
        $pdf->SetTextColor(51, 51, 51);

        $x = $xTabla;
        $y = $pdf->GetY();
        $altoHeader = 6.2;
        foreach ($labels as $indice => $label) {
            $ancho = $anchoTabla * $anchos[$indice];
            $pdf->MultiCell($ancho, $altoHeader, $label, 1, 'C', true, 0, $x, $y, true, 0, false, true, $altoHeader, 'M');
            $x += $ancho;
        }
        $pdf->SetTextColor(0, 0, 0);
        $pdf->SetY($y + $altoHeader);
    };

    $dibujarEncabezadoPagina();

    foreach ($filas as $fila) {
        if (!is_array($fila)) continue;

        $indice = (int)($fila['indice'] ?? 0);
        $codigo = normalizarTexto($fila['codigo'] ?? '');
        $porcentajeFormatoTm = number_format((float)($fila['porcentajeFormatoTm'] ?? 0), 2, '.', '') . '%';
        $formato = normalizarTexto($fila['formato'] ?? '');
        $fechaInicio = normalizarTexto($fila['fechaInicio'] ?? '');
        $fechaFin = normalizarTexto($fila['fechaFin'] ?? '');
        $duracion = number_format((float)($fila['duracionTmHoras'] ?? 0), 2, '.', '');

        $celdas = [
            (string)$indice,
            $codigo,
            $porcentajeFormatoTm,
            $formato,
            $fechaInicio,
            $fechaFin,
            $duracion,
        ];

        $pdf->SetFont('helvetica', '', 8.3);
        $altoFila = 0.0;
        foreach ($celdas as $posicion => $textoCelda) {
            $anchoCelda = $anchoTabla * $anchos[$posicion];
            $altoTexto = $pdf->getStringHeight($anchoCelda, (string)$textoCelda, false, true, '', 1);
            $altoFila = max($altoFila, $altoTexto + 1.4);
        }
        $altoFila = max($altoFila, 5.6);

        if (($pdf->GetY() + $altoFila) > $pageHeight) {
            $pdf->AddPage();
            $dibujarEncabezadoPagina();
        }

        $x = $xTabla;
        $y = $pdf->GetY();
        foreach ($celdas as $posicion => $textoCelda) {
            $anchoCelda = $anchoTabla * $anchos[$posicion];
            $pdf->MultiCell(
                $anchoCelda,
                $altoFila,
                (string)$textoCelda,
                1,
                $alineaciones[$posicion],
                false,
                0,
                $x,
                $y,
                true,
                0,
                false,
                true,
                $altoFila,
                'M'
            );
            $x += $anchoCelda;
        }
        $pdf->SetY($y + $altoFila);
    }

    return true;
}

// Punto de entrada del endpoint de exportación PDF.
// Valida CSRF y construye salida segura aun sin datos.
try {
    // Seguridad de entrada del endpoint.
    tmValidarAccesoApi();

    $payload = obtenerPayloadEntrada();

    // Extrae bloques del contrato seccionesPdf para mantener endpoint desacoplado del frontend.
    $seccionesPdf  = is_array($payload['seccionesPdf'] ?? null) ? $payload['seccionesPdf'] : [];
    $graficas      = is_array($seccionesPdf['graficas'] ?? null) ? $seccionesPdf['graficas'] : [];
    $tablasEstad   = is_array($seccionesPdf['tablas']['estadisticas'] ?? null) ? $seccionesPdf['tablas']['estadisticas'] : [];
    $tablasRiesgo  = is_array($seccionesPdf['tablas']['riesgo'] ?? null) ? $seccionesPdf['tablas']['riesgo'] : [];
    $tablasTendencia = is_array($seccionesPdf['tablas']['tendencia'] ?? null) ? $seccionesPdf['tablas']['tendencia'] : [];
    $tablaDowntime = is_array($tablasEstad['downtime'] ?? null) ? $tablasEstad['downtime'] : ['filas' => []];
    $tablaUptime   = is_array($tablasEstad['uptime'] ?? null) ? $tablasEstad['uptime'] : ['filas' => []];
    $tablaTendencia = is_array($tablasTendencia['detalle'] ?? null) ? $tablasTendencia['detalle'] : ['filas' => []];
    $filasIndiceRiesgo = is_array($tablasRiesgo['indices']['filas'] ?? null) ? $tablasRiesgo['indices']['filas'] : [];
    $tituloIndiceRiesgo = normalizarTexto($tablasRiesgo['indices']['titulo'] ?? '');
    if ($tituloIndiceRiesgo === '') {
        $tituloIndiceRiesgo = 'Índice de códigos TM (Riesgo)';
    }

    $encabezadoReporte = construirEncabezadoReporte($payload);

    $pdf = new CustomPDF();
    $pdf->SetCreator(PDF_CREATOR);
    $pdf->SetAuthor('Dashboard TM');
    $pdf->SetTitle($encabezadoReporte['titulo'] ?? 'Reporte de tiempos muertos');
    $pdf->headerTitle = normalizarTexto($encabezadoReporte['titulo'] ?? 'Reporte de tiempos muertos');
    $pdf->headerSubtitle = normalizarTexto($encabezadoReporte['subtitulo'] ?? '');

    // Segmenta gráficas en: antes de tabla tendencia y después de tabla tendencia.
    $graficasPreviasTablaTendencia = [];
    $graficasPosterioresTablaTendencia = [];
    $despuesDeTendenciaDia = false;

    foreach ($graficas as $grafica) {
        $claveGrafica = normalizarTexto($grafica['clave'] ?? '');

        if (strpos($claveGrafica, 'uptime_vs_downtime') === 0 || strpos($claveGrafica, 'estadisticas_') === 0) {
            $graficasPosterioresTablaTendencia[] = $grafica;
            continue;
        }

        if ($despuesDeTendenciaDia) {
            $graficasPosterioresTablaTendencia[] = $grafica;
            continue;
        }

        $graficasPreviasTablaTendencia[] = $grafica;
        if ($claveGrafica === 'tendencia_dia') {
            $despuesDeTendenciaDia = true;
        }
    }

    if (!$despuesDeTendenciaDia) {
        // Fallback defensivo cuando no viene tendencia_dia en el payload.
        $graficasPreviasTablaTendencia = array_values(array_filter(
            $graficas,
            static fn($grafica): bool => strpos(normalizarTexto($grafica['clave'] ?? ''), 'uptime_vs_downtime') !== 0
                && strpos(normalizarTexto($grafica['clave'] ?? ''), 'estadisticas_') !== 0
        ));

        $graficasPosterioresTablaTendencia = array_values(array_filter(
            $graficas,
            static fn($grafica): bool => strpos(normalizarTexto($grafica['clave'] ?? ''), 'uptime_vs_downtime') === 0
                || strpos(normalizarTexto($grafica['clave'] ?? ''), 'estadisticas_') === 0
        ));
    }

    // Separa gráficos estadísticos para renderizarlos junto a su tabla en la misma hoja.
    $graficaEstadisticasUptime = null;
    $graficaEstadisticasDowntime = null;
    $graficasPosterioresSinEstadisticas = [];

    foreach ($graficasPosterioresTablaTendencia as $graficaPosterior) {
        $clavePosterior = normalizarTexto($graficaPosterior['clave'] ?? '');
        if ($clavePosterior === 'estadisticas_uptime') {
            $graficaEstadisticasUptime = $graficaPosterior;
            continue;
        }
        if ($clavePosterior === 'estadisticas_downtime') {
            $graficaEstadisticasDowntime = $graficaPosterior;
            continue;
        }
        $graficasPosterioresSinEstadisticas[] = $graficaPosterior;
    }

    renderizarGraficasPdf($pdf, $graficasPreviasTablaTendencia, $filasIndiceRiesgo, $tituloIndiceRiesgo);
    renderizarTablaTendenciaPdf($pdf, $tablaTendencia);
    renderizarGraficasPdf($pdf, $graficasPosterioresSinEstadisticas);

    renderizarGraficaYTablaEstadisticaPdf($pdf, $graficaEstadisticasUptime, $tablaUptime, 'uptime');
    renderizarGraficaYTablaEstadisticaPdf($pdf, $graficaEstadisticasDowntime, $tablaDowntime, 'downtime');

    if ($pdf->getNumPages() === 0) {
        $pdf->AddPage();
        $margenes  = $pdf->getMargins();
        $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
        $pdf->SetFont('helvetica', '', 11);
        $pdf->MultiCell($anchoUtil, 8, 'No se recibieron gráficas ni tablas para este reporte.', 0, 'C', false, 1);
    }

    $pdf->Output('reporte_produccion.pdf', 'D');
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
