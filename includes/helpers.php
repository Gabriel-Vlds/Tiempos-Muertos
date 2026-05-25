<?php
function jsonResponse($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400): void {
    jsonResponse(['error' => $message],$status);
}

function getParam(string $name, $default = null) {
    return $_GET[$name] ?? $_POST[$name] ?? $default;
}

function validarFecha(string $fecha):bool {
    $d = DateTime::createFromFormat('Y-m-d', $fecha);
    return $d && $d->format('Y-m-d') === $fecha;
}

function requireParams(array $nombres): array {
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
    return '<option value="">Todos</option><option value="Programado">Programado</option><option value="No Programado">No Programado</option>';
}
?>