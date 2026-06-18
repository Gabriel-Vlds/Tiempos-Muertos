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


class CustomPDF extends TCPDF {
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

    public function Footer() {
        $this->SetY(-13);
        $this->SetFont('helvetica', 'I', 8);
        $this->Cell(0, 10, 'Pagina ' . $this->getAliasNumPage() . ' de ' . $this->getAliasNbPages(), 0, false, 'C');
    }
}


function normalizarTexto($valor): string {
    if (is_array($valor)) {
        $valor = implode(',', array_map(static fn($item): string => trim((string)$item), $valor));
    }
    return trim((string)$valor);
}

function obtenerSeccionFiltros(array $payload, string $clave): array {
    foreach ($payload['secciones'] ?? [] as $seccion) {
        if (is_array($seccion) && ($seccion['clave'] ?? '') === $clave) {
            return is_array($seccion['filtros'] ?? null) ? $seccion['filtros'] : [];
        }
    }
    return [];
}

function obtenerPayloadEntrada(): array {
    $json = normalizarTexto(getParam('payload', ''));
    if ($json === '') return [];
    $dec = json_decode($json, true);
    if (!is_array($dec)) jsonError('No se pudo interpretar el payload de exportacion.');
    return $dec;
}

function decodificarImagenDataUrl(string $dataUrl): ?array {
    if ($dataUrl === '' || strpos($dataUrl, 'data:image/') !== 0) return null;
    $partes = explode(',', $dataUrl, 2);
    if (count($partes) !== 2) return null;
    $binario = base64_decode($partes[1], true);
    if ($binario === false) return null;
    $ext = (stripos($partes[0], 'image/jpeg') !== false || stripos($partes[0], 'image/jpg') !== false) ? 'JPG' : 'PNG';
    return ['data' => $binario, 'extension' => $ext];
}

// Escribe el bloque título + imagen en la posición Y actual.
// Devuelve la nueva Y tras el bloque.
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

// ── Renderizado de gráficas: 2 por página 
function renderizarGraficasPdf(CustomPDF $pdf, array $graficas): int {
    // Filtra solo las que tienen imagen válida
    $validas = [];
    foreach ($graficas as $g) {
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

//  Renderizado de tablas: ambas en una sola página 
function renderizarTablasPdf(CustomPDF $pdf, array $filasDowntime, array $filasUptime): bool {
    if (empty($filasDowntime) && empty($filasUptime)) return false;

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

//  Main 
try {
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
