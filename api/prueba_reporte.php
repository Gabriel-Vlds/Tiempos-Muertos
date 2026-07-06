<?php
require __DIR__ . '/../includes/helpers.php';
require_once __DIR__ . '/../includes/tcpdf/tcpdf.php';

/* Endpoint de prueba de render PDF.
	Se mantiene para validación técnica durante desarrollo local. */
// Endpoint temporal en desarrollo: bloquear fuera de entorno local/dev.
// Helper de seguridad (similar: tmValidarPostConCsrf en exportar_reporte.php para endpoint productivo).
tmRestringirSoloDesarrollo('Este endpoint de prueba solo esta disponible en desarrollo.');

// Genera un PDF mínimo para confirmar integración de TCPDF.
// Flujo mínimo (similar estructural: exportar_reporte.php, pero sin payload ni tablas).
$pdf = new TCPDF();
$pdf->SetCreator(PDF_CREATOR);
$pdf->SetAuthor('Sistema Tiempos Muertos');
$pdf->SetTitle('Reporte de Producción');

$pdf->AddPage();
$pdf->WriteHTML('<h1>Reporte PDF funcionando con versión clásica</h1>');
$pdf->Output('reporte.pdf', 'D');
