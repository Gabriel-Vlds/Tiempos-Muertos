<?php
require_once __DIR__ . '/../includes/tcpdf/tcpdf.php';

$pdf = new TCPDF();
$pdf->SetCreator(PDF_CREATOR);
$pdf->SetAuthor('Sistema Tiempos Muertos');
$pdf->SetTitle('Reporte de Producción');

$pdf->AddPage();
$pdf->WriteHTML('<h1>Reporte PDF funcionando con versión clásica</h1>');
$pdf->Output('reporte.pdf', 'D');
