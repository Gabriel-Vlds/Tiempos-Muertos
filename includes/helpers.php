<?php

/* == Respuestas HTTP y parámetros ==
   Centraliza respuestas, lectura de inputs y validación de fechas. */
function jsonResponse($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400): void {
    // Devuelve un error JSON y corta la ejecución.
    jsonResponse(['error' => $message],$status);
}

function getParam(string $name, $default = null) {
    // Lee un parámetro desde GET o POST sin repetir lógica.
    return $_GET[$name] ?? $_POST[$name] ?? $default;
}

function validarFecha(string $fecha):bool {
    // Comprueba que la fecha respete el formato YYYY-MM-DD.
    $d = DateTime::createFromFormat('Y-m-d', $fecha);
    return $d && $d->format('Y-m-d') === $fecha;
}

function requireParams(array $nombres): array {
    // Obliga a que los parámetros requeridos estén presentes.
    $valores = [];
    foreach ($nombres as $n) {
        $v = getParam($n);
        if ($v === null || $v === '') {
            jsonError("Falta el parametro: $n");
        }
        $valores[$n] = $v;
    }
    return $valores;
}

function obtenerRangoFechasRequerido(): array {
    $params = requireParams(['fechaIni', 'fechaFin']);

    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha invalido. Usa YYYY-MM-DD');
    }

    return [$params['fechaIni'], $params['fechaFin']];
}

function agregarFiltroFecha(array &$condiciones, array &$valores, string $fechaIni, string $fechaFin): void {
    $condiciones[] = 'Fecha BETWEEN :fechaIni AND :fechaFin';
    $valores[':fechaIni'] = $fechaIni;
    $valores[':fechaFin'] = $fechaFin;
}

/* == Opciones HTML para filtros ==
   Genera los select del panel sin mezclar esa lógica con los endpoints. */
function obtenerOpcionesPlantas($pdo): string {
    $stmt = $pdo->query("SELECT DISTINCT Planta FROM tm_uptime ORDER BY Planta");
    $opciones = '<option value="">Todas</option>';
    while ($fila = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $planta = $fila['Planta'] ?? '';
        $opciones .= '<option value="' . htmlspecialchars($planta, ENT_QUOTES, 'UTF-8') . '">' . htmlspecialchars($planta, ENT_QUOTES, 'UTF-8') . '</option>';
    }
    return $opciones;
}

function obtenerOpcionesProgramado(): string {
    // Filtro fijo: sus opciones no dependen de la base de datos.
    return '<option value="">Todos</option><option value="Programado">Programado</option><option value="No Programado">No Programado</option>';
}
?>