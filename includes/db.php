<?php
require_once __DIR__ . '/env.php';
tmCargarEntorno(dirname(__DIR__) . '/.env');

/* Helper principal de conexión PDO (similares: getParam/jsonResponse en helpers.php para capa HTTP).
   Mantiene una sola conexión por request para reducir overhead y asegurar configuración consistente. */
function getDB() : PDO {
    static $pdo = null;
    // Reusa conexión existente si ya fue creada en este request.
    if ($pdo !== null) return $pdo;

    // Carga credenciales desde variables de entorno para no hardcodear secretos.
    $config = [
        'host' => trim(tmObtenerEntorno('TM_DB_HOST', '127.0.0.1')),
        'port' => trim(tmObtenerEntorno('TM_DB_PORT', '3306')),
        'dbname' => trim(tmObtenerEntorno('TM_DB_NAME', '')),
        'user' => trim(tmObtenerEntorno('TM_DB_USER', '')),
        'password' => tmObtenerEntorno('TM_DB_PASSWORD', ''),
        'charset' => trim(tmObtenerEntorno('TM_DB_CHARSET', 'utf8mb4')),
    ];

    if ($config['host'] === '' || $config['dbname'] === '' || $config['user'] === '' || $config['charset'] === '') {
        throw new RuntimeException('Configuracion de base de datos incompleta. Define TM_DB_HOST, TM_DB_NAME, TM_DB_USER y TM_DB_CHARSET en .env.');
    }

    $puerto = is_numeric($config['port']) ? (int)$config['port'] : 3306;

    // DSN explícito para MySQL con charset fijo y puerto configurable.
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $config['host'],
        $puerto,
        $config['dbname'],
        $config['charset']
    );

    // ERRMODE_EXCEPTION + prepares reales = errores visibles y menor riesgo SQL injection.
    $pdo = new PDO($dsn, $config['user'], $config['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}
?>