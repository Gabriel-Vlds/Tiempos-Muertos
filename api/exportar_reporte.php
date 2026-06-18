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

// Renderiza gráficas validadas con paginación 2 por hoja.
// Limita la carga para mantener estable la generación del PDF.
function renderizarGraficasPdf(CustomPDF $pdf, array $graficas): int {
    // Filtra solo las que tienen imagen válida
    $validas = [];
    foreach (array_slice($graficas, 0, RPT_MAX_GRAFICAS) as $g) {
        if (!is_array($g)) continue;
        $dec = decodificarImagenDataUrl(normalizarTexto($g['imagen'] ?? ''));
        if ($dec !== null) $validas[] = ['titulo' => normalizarTexto($g['titulo'] ?? ''), 'dec' => $dec];
    }

    $total = count($validas);
    if ($total === 0) return 0;

    // Agrupa de a 2 por página
    for ($i = 0; $i < $total; $i += 2) {
        $pdf->AddPage();
        $margenes = $pdf->getMargins();

        // Desplaza 17mm (~4rem) hacia abajo para separar del header
        $pdf->SetY($pdf->GetY() + 17);

        // Primera gráfica de la página
        escribirBloqueGrafica($pdf, $validas[$i]['titulo'], $validas[$i]['dec']);

        // Segunda gráfica si existe
        if (isset($validas[$i + 1])) {
            $pdf->Ln(RPT_GAP);
            escribirBloqueGrafica($pdf, $validas[$i + 1]['titulo'], $validas[$i + 1]['dec']);
        }
    }

    return $total;
}

// Renderiza tablas de estadísticas en una sola página dedicada.
// Acota filas para evitar desbordes visuales y de memoria.
function renderizarTablasPdf(CustomPDF $pdf, array $filasDowntime, array $filasUptime): bool {
    if (empty($filasDowntime) && empty($filasUptime)) return false;

    $filasDowntime = array_slice($filasDowntime, 0, RPT_MAX_FILAS_TABLA);
    $filasUptime = array_slice($filasUptime, 0, RPT_MAX_FILAS_TABLA);

    $pdf->AddPage();
    $margenes  = $pdf->getMargins();
    $anchoUtil = $pdf->getPageWidth() - $margenes['left'] - $margenes['right'];

    // Desplaza 17mm (~4rem) igual que las gráficas
    $pdf->SetY($pdf->GetY() + 17);

    foreach ([
        'Tabla de estadisticas - Downtime' => $filasDowntime,
        'Tabla de estadisticas - Uptime'   => $filasUptime,
    ] as $titulo => $filas) {
        if (empty($filas)) continue;

        $pdf->SetFont('helvetica', 'B', RPT_TITULO_PT);
        $pdf->SetX($margenes['left']);
        $pdf->MultiCell($anchoUtil, 5, $titulo, 0, 'C', false, 1);
        $pdf->Ln(2);

        // Ancho de tabla = 50% del área útil, centrada
        $anchoTabla = $anchoUtil * 0.5;
        $xTabla = $margenes['left'] + ($anchoUtil - $anchoTabla) / 2;

        $html = '
        <style>
            table { border-collapse: collapse; width: 100%; }
            th { background-color: #2c3e50; color: #fff; font-weight: bold; text-align: center; }
            td { text-align: center; }
        </style>
        <table border="1" cellpadding="4">
            <tr><th>#</th><th>Inicio</th><th>Fin</th><th>Frecuencia</th></tr>';

        foreach ($filas as $fila) {
            if (!is_array($fila)) continue;
            $html .= '<tr>'
                . '<td>' . (int)($fila['indice']    ?? 0) . '</td>'
                . '<td>' . number_format((float)($fila['inicio'] ?? 0), 2, '.', '') . '</td>'
                . '<td>' . number_format((float)($fila['fin']    ?? 0), 2, '.', '') . '</td>'
                . '<td>' . (int)($fila['frecuencia'] ?? 0) . '</td>'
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

// Punto de entrada del endpoint de exportación PDF.
// Valida CSRF y construye salida segura aun sin datos.
try {
    tmValidarPostConCsrf();

    $payload = obtenerPayloadEntrada();

    $seccionesPdf  = is_array($payload['seccionesPdf'] ?? null) ? $payload['seccionesPdf'] : [];
    $graficas      = is_array($seccionesPdf['graficas'] ?? null) ? $seccionesPdf['graficas'] : [];
    $tablasEstad   = is_array($seccionesPdf['tablas']['estadisticas'] ?? null) ? $seccionesPdf['tablas']['estadisticas'] : [];
    $filasDowntime = is_array($tablasEstad['downtime']['filas'] ?? null) ? $tablasEstad['downtime']['filas'] : [];
    $filasUptime   = is_array($tablasEstad['uptime']['filas']   ?? null) ? $tablasEstad['uptime']['filas']   : [];

    $pdf = new CustomPDF();
    $pdf->SetCreator(PDF_CREATOR);
    $pdf->SetAuthor('Dashboard TM');
    $pdf->SetTitle('Reporte de tiempos muertos');

    renderizarGraficasPdf($pdf, $graficas);
    renderizarTablasPdf($pdf, $filasDowntime, $filasUptime);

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
