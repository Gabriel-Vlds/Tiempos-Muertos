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
function obtenerOpcionesEquipos($pdo): string {
    // Obtener las combinaciones disponibles desde la tabla tm_uptime
    $sql = "SELECT DISTINCT Planta, Mini, Equipo FROM tm_uptime ORDER BY Planta, Mini, Equipo";
    $stmt = $pdo->query($sql);
    $opciones = "";
    while ($fila = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $planta = $fila['Planta'] ?? '';
        $mini = $fila['Mini'] ?? '';
        $equipo = $fila['Equipo'] ?? '';
        $value = $planta . '|' . $mini . '|' . $equipo;
        $label = trim("$planta - $mini - $equipo");
        $opciones .= '<option value="' . htmlspecialchars($value, ENT_QUOTES, 'UTF-8') . '">' . htmlspecialchars($label) . '</option>';
    }
    return $opciones;
}
?>