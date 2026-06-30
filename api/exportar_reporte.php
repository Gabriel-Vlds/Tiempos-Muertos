<?php
require __DIR__ . '/../includes/helpers.php';
require_once __DIR__ . '/../includes/tcpdf/tcpdf.php';


define('RPT_LOGO_FILE',  __DIR__ . '/../assets/imagenes/logo_empresa.png');
define('RPT_LOGO_W',     15);    
define('RPT_LOGO_H',      0);    
define('RPT_LOGO_TOP',    4);    
define('RPT_LOGO_ALTO_EST', 8); 
define('RPT_IMG_W',     170);    
define('RPT_IMG_H',      85);    
define('RPT_GAP',         20);    
define('RPT_TITULO_PT',   9);   
define('RPT_MAX_PAYLOAD_BYTES', 8 * 1024 * 1024);
define('RPT_MAX_GRAFICAS', 8);
define('RPT_MAX_BASE64_IMG_BYTES', 3 * 1024 * 1024);
define('RPT_MAX_IMG_BIN_BYTES', 2 * 1024 * 1024);
define('RPT_MAX_FILAS_TABLA', 300);


/* Implementa cabecera y pie institucional del reporte.
    Estandariza identidad visual y paginación en todas las hojas. */
class CustomPDF extends TCPDF {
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

        // Título centrado verticalmente respecto al logo, usando todo el ancho útil
        $anchoUtil = $pw - $ml - $mr;
        $altoCelda = RPT_LOGO_ALTO_EST;
        $this->SetFont('helvetica', 'B', 13);
        $this->SetXY($ml, RPT_LOGO_TOP);
        $this->Cell($anchoUtil, $altoCelda, 'Reporte de tiempos muertos', 0, 1, 'C', false, '', 0, false, 'M', 'M');
    }

     /* Muestra numeración total en pie de página.
         Facilita lectura y control al imprimir reportes extensos. */
    public function Footer() {
        $this->SetY(-13);
        $this->SetFont('helvetica', 'I', 8);
        $this->Cell(0, 10, 'Pagina ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages(), 0, false, 'C');
    }
}


/* Normaliza valores de entrada a texto simple.
    Evita inconsistencias al leer payload y títulos de secciones. */
function normalizarTexto($valor): string {
    if (is_array($valor)) {
        $valor = implode(',', array_map(static fn($item): string => trim((string)$item), $valor));
    }
    return trim((string)$valor);
}

/* Extrae filtros de una sección por clave.
    Permite mantener contrato flexible del payload sin romper el render. */
function obtenerSeccionFiltros(array $payload, string $clave): array {
    foreach ($payload['secciones'] ?? [] as $seccion) {
        if (is_array($seccion) && ($seccion['clave'] ?? '') === $clave) {
            return is_array($seccion['filtros'] ?? null) ? $seccion['filtros'] : [];
        }
    }
    return [];
}

/* Lee y valida el payload de entrada.
    Aplica límite de tamaño para prevenir consumo excesivo de memoria. */
function obtenerPayloadEntrada(): array {
    $json = normalizarTexto(getParam('payload', ''));
    if ($json === '') return [];

    if (strlen($json) > RPT_MAX_PAYLOAD_BYTES) {
        jsonError('El payload de exportacion excede el tamano permitido.', 413);
    }

    $dec = json_decode($json, true);
    if (!is_array($dec)) jsonError('No se pudo interpretar el payload de exportacion.');
    return $dec;
}

/* Decodifica data URL a imagen binaria válida para TCPDF.
    Rechaza imágenes grandes para evitar saturar el proceso PHP. */
function decodificarImagenDataUrl(string $dataUrl): ?array {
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
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $imgX      = $margenes['left'] + (($anchoUtil - RPT_IMG_W) / 2);

    // Título
    $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5, $titulo !== '' ? $titulo : 'Grafica', 0, 'L', false, 1);
    $pdf->Ln(2);

    // Imagen a tamaño fijo
    $yImg = $pdf->GetY();
    $pdf->Image('@' . $decodificada['data'], $imgX, $yImg, RPT_IMG_W, RPT_IMG_H, $decodificada['extension']);

    // Avanza el cursor al final de la imagen
    $pdf->SetY($yImg + RPT_IMG_H);
    return $pdf->GetY();
}

// Renderiza el indice de Riesgo en pagina(s) independiente(s), con dos registros por fila.
// Optimiza el uso del ancho para reducir cantidad de paginas.
function renderizarIndiceRiesgoPdf(CustomPDF $pdf, array $filasIndiceRiesgo, string $titulo = 'Indice de codigos TM (Riesgo)'): void {
    if (empty($filasIndiceRiesgo)) return;

    $filas = array_values(array_filter($filasIndiceRiesgo, 'is_array'));
    $filas = array_slice($filas, 0, RPT_MAX_FILAS_TABLA);

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $pdf->SetY($pdf->GetY() + 17);

    $pdf->SetFont('helvetica', 'B', 9.5);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5.2, $titulo !== '' ? $titulo : 'Indice de codigos TM (Riesgo)', 0, 'C', false, 1);
    $pdf->Ln(1.4);

    $anchoTabla = $anchoUtil * 0.98;
    $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;

    $html = '
    <style>
        table { border-collapse: collapse; width: 100%; font-size: 8.3pt; }
        th { background-color: #2c3e50; color: #fff; font-weight: bold; text-align: center; }
        td { text-align: left; }
    </style>
    <table border="1" cellpadding="1">
        <tr>
            <th style="width:7%; text-align:center;">#</th>
            <th style="width:14%;">Codigo</th>
            <th style="width:41%;">Descripcion</th>
            <th style="width:18%; text-align:center;">Eventos</th>
            <th style="width:20%; text-align:center;">Horas downtime</th>
        </tr>';

    $total = count($filas);
    for ($i = 0; $i < $total; $i++) {
        $fila = $filas[$i];
        $indice = (int)($fila['indice'] ?? 0);
        $codigo = htmlspecialchars(normalizarTexto($fila['codigo'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $descripcion = htmlspecialchars(normalizarTexto($fila['descripcion'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $eventos = (int)($fila['totalEventos'] ?? 0);
        $horas = number_format((float)($fila['totalHoras'] ?? 0), 2, '.', '');

        $html .= '<tr>'
            . '<td style="text-align:center;">' . $indice . '</td>'
            . '<td>' . $codigo . '</td>'
            . '<td>' . $descripcion . '</td>'
            . '<td style="text-align:center;">' . $eventos . '</td>'
            . '<td style="text-align:center;">' . $horas . '</td>'
            . '</tr>';
    }

    $html .= '</table>';
    $pdf->SetX($xTabla);
    $pdf->writeHTMLCell($anchoTabla, 0, $xTabla, $pdf->GetY(), $html, 0, 1);
}

// Renderiza gráficas validadas con paginación 2 por hoja.
// Limita la carga para mantener estable la generación del PDF.
function renderizarGraficasPdf(CustomPDF $pdf, array $graficas, array $filasIndiceRiesgo = [], string $tituloIndiceRiesgo = ''): int {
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

    // Fuerza Ponderacion + Riesgo al inicio para que compartan la primera pagina.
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

// Renderiza tablas de estadísticas en una sola página dedicada.
// Acota filas para evitar desbordes visuales y de memoria.
function renderizarTablasPdf(CustomPDF $pdf, array $tablaDowntime, array $tablaUptime): bool {
    $filasDowntime = is_array($tablaDowntime['filas'] ?? null) ? $tablaDowntime['filas'] : [];
    $filasUptime = is_array($tablaUptime['filas'] ?? null) ? $tablaUptime['filas'] : [];
    if (empty($filasDowntime) && empty($filasUptime)) return false;

    $filasDowntime = array_slice($filasDowntime, 0, RPT_MAX_FILAS_TABLA);
    $filasUptime = array_slice($filasUptime, 0, RPT_MAX_FILAS_TABLA);

    $tituloDowntime = normalizarTexto($tablaDowntime['titulo'] ?? '');
    $tituloUptime = normalizarTexto($tablaUptime['titulo'] ?? '');
    if ($tituloDowntime === '') $tituloDowntime = 'Tabla de intervalos (Downtime)';
    if ($tituloUptime === '') $tituloUptime = 'Tabla de intervalos (Uptime)';

    $totalDowntime = (float)($tablaDowntime['totalFrecuencia'] ?? 0);
    $totalUptime = (float)($tablaUptime['totalFrecuencia'] ?? 0);
    if ($totalDowntime <= 0) {
        $totalDowntime = array_reduce($filasDowntime, static fn($s, $f) => $s + (float)($f['frecuencia'] ?? 0), 0.0);
    }
    if ($totalUptime <= 0) {
        $totalUptime = array_reduce($filasUptime, static fn($s, $f) => $s + (float)($f['frecuencia'] ?? 0), 0.0);
    }

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];

    // Desplaza 17mm (~4rem) igual que las gráficas
    $pdf->SetY($pdf->GetY() + 17);

    foreach ([
        ['titulo' => $tituloDowntime, 'filas' => $filasDowntime, 'total' => $totalDowntime],
        ['titulo' => $tituloUptime, 'filas' => $filasUptime, 'total' => $totalUptime],
    ] as $bloque) {
        $titulo = $bloque['titulo'];
        $filas = $bloque['filas'];
        $totalFrecuencia = (float)$bloque['total'];
        if (empty($filas)) continue;

        $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
        $pdf->SetX($margenes['left']);
        $pdf->MultiCell($anchoUtil, 5, $titulo, 0, 'C', false, 1);
        $pdf->Ln(2);

        // Acercar apariencia a la tabla web: tabla amplia, centrada y encabezado claro.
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
        // writeHTML centrada usando SetX antes de escribir
        $pdf->SetX($xTabla);
        $pdf->writeHTMLCell($anchoTabla, 0, $xTabla, $pdf->GetY(), $html, 0, 1);
        $pdf->Ln(RPT_GAP);
    }

    return true;
}

// Renderiza tabla de detalle de tendencia en una pagina dedicada.
// Resume codigo, periodo, formato y duracion de TM por fila.
function renderizarTablaTendenciaPdf(CustomPDF $pdf, array $tablaTendencia): bool {
    $filas = is_array($tablaTendencia['filas'] ?? null) ? $tablaTendencia['filas'] : [];
    if (empty($filas)) return false;

    $filas = array_slice($filas, 0, RPT_MAX_FILAS_TABLA);
    $titulo = normalizarTexto($tablaTendencia['titulo'] ?? '');
    if ($titulo === '') $titulo = 'Tabla de tendencia (detalle por formato)';

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
    $pdf->SetY($pdf->GetY() + 17);

    $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
    $pdf->SetX($margenes['left']);
    $pdf->MultiCell($anchoUtil, 5, $titulo, 0, 'C', false, 1);
    $pdf->Ln(2);

    $anchoTabla = $anchoUtil * 0.96;
    $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;

    $html = '
    <style>
        table { border-collapse: collapse; width: 100%; font-size: 8.3pt; }
        th { background-color: #f5f5f5; color: #333; font-weight: bold; text-align: center; }
        td { text-align: center; color: #333; }
    </style>
    <table border="1" cellpadding="4">
        <tr>
            <th style="width:5%;">#</th>
            <th style="width:12%;">Codigo</th>
            <th style="width:19%;">% TM del formato</th>
            <th style="width:20%;">Formato de produccion</th>
            <th style="width:14%;">Inicio</th>
            <th style="width:14%;">Fin</th>
            <th style="width:16%;">Duracion TM (h)</th>
        </tr>';

    foreach ($filas as $fila) {
        if (!is_array($fila)) continue;

        $indice = (int)($fila['indice'] ?? 0);
        $codigo = htmlspecialchars(normalizarTexto($fila['codigo'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $porcentajeFormatoTm = number_format((float)($fila['porcentajeFormatoTm'] ?? 0), 2, '.', '') . '%';
        $formato = htmlspecialchars(normalizarTexto($fila['formato'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $fechaInicio = htmlspecialchars(normalizarTexto($fila['fechaInicio'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $fechaFin = htmlspecialchars(normalizarTexto($fila['fechaFin'] ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $duracion = number_format((float)($fila['duracionTmHoras'] ?? 0), 2, '.', '');

        $html .= '<tr>'
            . '<td>' . $indice . '</td>'
            . '<td>' . $codigo . '</td>'
            . '<td>' . $porcentajeFormatoTm . '</td>'
            . '<td>' . $formato . '</td>'
            . '<td>' . $fechaInicio . '</td>'
            . '<td>' . $fechaFin . '</td>'
            . '<td>' . $duracion . '</td>'
            . '</tr>';
    }

    $html .= '</table>';

    $pdf->SetX($xTabla);
    $pdf->writeHTMLCell($anchoTabla, 0, $xTabla, $pdf->GetY(), $html, 0, 1);

    return true;
}

// Punto de entrada del endpoint de exportación PDF.
// Valida CSRF y construye salida segura aun sin datos.
try {
    tmValidarPostConCsrf();

    $payload = obtenerPayloadEntrada();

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
        $tituloIndiceRiesgo = 'Indice de codigos TM (Riesgo)';
    }

    $pdf = new CustomPDF();
    $pdf->SetCreator(PDF_CREATOR);
    $pdf->SetAuthor('Dashboard TM');
    $pdf->SetTitle('Reporte de tiempos muertos');

    renderizarGraficasPdf($pdf, $graficas, $filasIndiceRiesgo, $tituloIndiceRiesgo);
    renderizarTablaTendenciaPdf($pdf, $tablaTendencia);
    renderizarTablasPdf($pdf, $tablaDowntime, $tablaUptime);

    if ($pdf->getNumPages() === 0) {
        $pdf->AddPage();
        $margenes  = $pdf->getMargins();
        $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];
        $pdf->SetFont('helvetica', '', 11);
        $pdf->MultiCell($anchoUtil, 8, 'No se recibieron graficas ni tablas para este reporte.', 0, 'C', false, 1);
    }

    $pdf->Output('reporte_produccion.pdf', 'D');
} catch (Throwable $e) {
    jsonError('Error: ' . $e->getMessage(), 500);
}
