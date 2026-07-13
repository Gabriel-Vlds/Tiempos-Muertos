<?php
require_once __DIR__ . '/env.php';
tmCargarEntorno(dirname(__DIR__) . '/.env');

/* == Respuestas HTTP y parámetros ==
   Centraliza respuestas, lectura de inputs y validación de fechas. */
function jsonResponse($data, int $status = 200): void {
    // Helper base de salida HTTP (similares: jsonError como envoltorio de error).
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
    // Helper de entrada simple (similares: requireParams y obtenerRangoFechasRequerido).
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
            jsonError("Falta el parámetro: $n");
        }
        $valores[$n] = $v;
    }
    return $valores;
}

function obtenerRangoFechasRequerido(): array {
    // Helper principal de rango (similares: agregarFiltroFecha para aplicar el rango en SQL).
    $params = requireParams(['fechaIni', 'fechaFin']);

    if (!validarFecha($params['fechaIni']) || !validarFecha($params['fechaFin'])) {
        jsonError('Formato de fecha inválido. Usa YYYY-MM-DD');
    }

    return [$params['fechaIni'], $params['fechaFin']];
}

function agregarFiltroFecha(array &$condiciones, array &$valores, string $fechaIni, string $fechaFin): void {
    $condiciones[] = 'Fecha BETWEEN :fechaIni AND :fechaFin';
    $valores[':fechaIni'] = $fechaIni;
    $valores[':fechaFin'] = $fechaFin;
}

/* Inicia sesión segura para utilidades de estado.
   Se usa para CSRF y evita sesión duplicada o sin flags básicas. */
function tmIniciarSesion(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    session_start([
        'cookie_httponly' => true,
        'cookie_samesite' => 'Lax',
    ]);
}

/* Entrega un token CSRF estable por sesión.
    Protege formularios POST y reduce riesgo de envío cruzado. */
function tmObtenerCsrfToken(): string {
    tmIniciarSesion();
    if (empty($_SESSION['tm_csrf_token']) || !is_string($_SESSION['tm_csrf_token'])) {
        $_SESSION['tm_csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['tm_csrf_token'];
}

/* Valida que la petición sea POST y que el token coincida.
    Corta la ejecución con 403/405 para bloquear CSRF en endpoints sensibles. */
function tmValidarPostConCsrf(string $campo = 'csrf_token'): void {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        jsonError('Método no permitido. Usa POST.', 405);
    }

    tmIniciarSesion();
    $tokenSesion = $_SESSION['tm_csrf_token'] ?? '';
    $tokenRequest = isset($_POST[$campo]) ? trim((string)$_POST[$campo]) : '';

    if (!is_string($tokenSesion) || $tokenSesion === '' || $tokenRequest === '' || !hash_equals($tokenSesion, $tokenRequest)) {
        jsonError('Token CSRF inválido o ausente.', 403);
    }
}

/* Detecta entorno de desarrollo por APP_ENV o loopback.
    Se usa para exponer utilidades de prueba sin abrir producción. */
function tmEsEntornoDesarrollo(): bool {
    $appEnv = strtolower(trim((string)getenv('APP_ENV')));
    if (in_array($appEnv, ['dev', 'development', 'local'], true)) {
        return true;
    }

    $remoteAddr = $_SERVER['REMOTE_ADDR'] ?? '';
    return in_array($remoteAddr, ['127.0.0.1', '::1'], true);
}

/* Restringe un endpoint a entorno de desarrollo.
    Evita ejecución accidental en servidores productivos. */
function tmRestringirSoloDesarrollo(string $mensaje = 'Endpoint disponible solo en desarrollo.'): void {
    if (tmEsEntornoDesarrollo()) {
        return;
    }

    jsonError($mensaje, 403);
}

/* Normaliza texto escalar o lista a string limpio.
    Unifica entradas para filtros y reduce diferencias de formato. */
function tmNormalizarTexto($valor): string {
    // Helper principal de saneado textual (similares: tmNormalizarLista, tmLimpiarCodigo).
    if (is_array($valor)) {
        $valor = implode(',', array_map(static fn($item): string => trim((string)$item), $valor));
    }
    return trim((string)$valor);
}

/* Convierte entrada CSV/array a lista depurada.
    Permite construir filtros IN sin valores vacíos o ruido. */
function tmNormalizarLista($valor): array {
    // Normaliza CSV/array reutilizando tmNormalizarTexto en cada elemento.
    if (is_array($valor)) {
        $items = $valor;
    } else {
        $texto = tmNormalizarTexto($valor);
        if ($texto === '') {
            return [];
        }
        $items = strpos($texto, ',') !== false ? explode(',', $texto) : [$texto];
    }

    return array_values(array_filter(array_map('tmNormalizarTexto', $items), static fn(string $item): bool => $item !== ''));
}

/* Limpia el código TM removiendo sufijo descriptivo "|...".
    Asegura comparación correcta contra la columna Codigo. */
function tmLimpiarCodigo($codigo): string {
    // Extrae solo el código base cuando llega como "CODIGO|Descripcion".
    $codigoLimpio = tmNormalizarTexto($codigo);
    $posSeparador = strpos($codigoLimpio, '|');
    if ($posSeparador !== false) {
        $codigoLimpio = substr($codigoLimpio, 0, $posSeparador);
    }
    return tmNormalizarTexto($codigoLimpio);
}

/* Construye WHERE y parámetros PDO desde request estándar.
    Permite omitir filtro de código para comparativas globales. */
function tmConstruirFiltrosTmDesdeRequest(array $columnas = [], bool $incluirCodigo = true): array {
    // Helper principal de SQL dinámico (similares: agregarFiltroFecha y tmNormalizarLista).
    // Devuelve where + params para preparar consultas sin concatenar valores crudos.
    [$fechaIni, $fechaFin] = obtenerRangoFechasRequerido();

    $campoFecha = $columnas['fecha'] ?? 'Fecha';
    $campoPlanta = $columnas['planta'] ?? 'Planta';
    $campoMini = $columnas['mini'] ?? 'Mini';
    $campoEquipo = $columnas['equipo'] ?? 'Equipo';
    $campoProgramado = $columnas['programado'] ?? 'Programado';
    $campoAsignacion = $columnas['asignacion'] ?? 'Asignacion';
    $campoCodigo = $columnas['codigo'] ?? 'Codigo';

    $condiciones = [];
    $params = [];
    $condiciones[] = $campoFecha . ' BETWEEN :fechaIni AND :fechaFin';
    $params[':fechaIni'] = $fechaIni;
    $params[':fechaFin'] = $fechaFin;

    $planta = tmNormalizarTexto(getParam('planta', ''));
    $mini = tmNormalizarTexto(getParam('mini', ''));
    $equipo = tmNormalizarTexto(getParam('equipo', ''));
    $programado = tmNormalizarTexto(getParam('programado', ''));
    $asignacion = tmNormalizarTexto(getParam('asignacion', ''));
    $codigo = tmNormalizarTexto(getParam('codigo', ''));

    if ($planta !== '') {
        $condiciones[] = $campoPlanta . ' = :planta';
        $params[':planta'] = $planta;
    }

    if ($mini !== '') {
        $condiciones[] = $campoMini . ' = :mini';
        $params[':mini'] = $mini;
    }

    if ($equipo !== '') {
        $condiciones[] = $campoEquipo . ' = :equipo';
        $params[':equipo'] = $equipo;
    }

    if ($programado !== '') {
        $condiciones[] = $campoProgramado . ' = :programado';
        $params[':programado'] = $programado;
    }

    if ($asignacion !== '') {
        $condiciones[] = $campoAsignacion . ' = :asignacion';
        $params[':asignacion'] = $asignacion;
    }

    if ($incluirCodigo && $codigo !== '') {
        $codigos = array_values(array_filter(
            array_map('tmLimpiarCodigo', tmNormalizarLista($codigo)),
            static fn(string $item): bool => $item !== ''
        ));

        if (count($codigos) > 1) {
            $placeholders = [];
            foreach ($codigos as $indice => $codigoItem) {
                $placeholder = ':codigo_' . $indice;
                $placeholders[] = $placeholder;
                $params[$placeholder] = $codigoItem;
            }
            $condiciones[] = $campoCodigo . ' IN (' . implode(',', $placeholders) . ')';
        } elseif (count($codigos) === 1) {
            $condiciones[] = $campoCodigo . ' = :codigo';
            $params[':codigo'] = $codigos[0];
        }
    }

    return [
        'where' => implode(' AND ', $condiciones),
        'params' => $params,
    ];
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

/* Obtiene API key desde X-API-Key o Authorization Bearer.
   Permite integración backend-backend con portal principal. */
function tmObtenerApiKeyRequest(): string {
    $apiKey = trim((string)($_SERVER['HTTP_X_API_KEY'] ?? ''));
    if ($apiKey !== '') {
        return $apiKey;
    }

    $auth = trim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? ''));
    if ($auth !== '' && stripos($auth, 'Bearer ') === 0) {
        return trim(substr($auth, 7));
    }

    return '';
}

/* Carga llaves válidas desde variables de entorno.
   Soporta rotación: llave actual + llave anterior. */
function tmObtenerApiKeysValidas(): array {
    $raw = trim((string)getenv('TM_INTEGRATION_API_KEYS'));
    if ($raw === '') {
        $single = trim((string)getenv('TM_INTEGRATION_API_KEY'));
        return $single !== '' ? [$single] : [];
    }

    $partes = array_map(
        static fn(string $v): string => trim($v),
        explode(',', $raw)
    );

    return array_values(array_filter($partes, static fn(string $v): bool => $v !== ''));
}

/* Compara API key de request contra lista válida con hash_equals.
   Evita comparaciones inseguras y timing leaks triviales. */
function tmValidarApiKeyRequest(): bool {
    $apiKeyRequest = tmObtenerApiKeyRequest();
    if ($apiKeyRequest === '') {
        return false;
    }

    $validas = tmObtenerApiKeysValidas();
    if (empty($validas)) {
        return false;
    }

    foreach ($validas as $apiKeyValida) {
        if (hash_equals($apiKeyValida, $apiKeyRequest)) {
            return true;
        }
    }

    return false;
}

/* Verifica si request GET viene desde el mismo origen del dashboard.
   Mantiene compatibilidad del frontend actual sin exponer API key en JS. */
function tmEsMismoOrigenNavegador(): bool {
    $hostActual = strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? '')));
    if ($hostActual === '') {
        return false;
    }

    $origin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    $referer = trim((string)($_SERVER['HTTP_REFERER'] ?? ''));
    $url = $origin !== '' ? $origin : $referer;

    if ($url === '') {
        return false;
    }

    $hostOrigen = strtolower((string)(parse_url($url, PHP_URL_HOST) ?? ''));
    $puertoOrigen = (string)(parse_url($url, PHP_URL_PORT) ?? '');
    $hostNormalizado = $hostOrigen;

    if ($puertoOrigen !== '') {
        $hostNormalizado .= ':' . $puertoOrigen;
    }

    return $hostNormalizado !== '' && $hostNormalizado === $hostActual;
}

/* Política unificada de acceso:
   1) API key válida => acceso
   2) POST interno => CSRF
   3) GET mismo origen => acceso
   4) resto => 401 */
function tmValidarAccesoApi(): void {
    if (tmValidarApiKeyRequest()) {
        return;
    }

    $metodo = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));

    if ($metodo === 'POST') {
        tmValidarPostConCsrf();
        return;
    }

    if ($metodo === 'GET' && tmEsMismoOrigenNavegador()) {
        return;
    }

    jsonError('No autorizado. Proporciona API key válida.', 401);
}