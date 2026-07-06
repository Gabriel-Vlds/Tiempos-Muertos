<?php
/* Helper principal de conexión PDO (similares: getParam/jsonResponse en helpers.php para capa HTTP).
   Mantiene una sola conexión por request para reducir overhead y asegurar configuración consistente. */
function getDB() : PDO {
    static $pdo = null;
    // Reusa conexión existente si ya fue creada en este request.
    if ($pdo !== null) return $pdo;

    // Carga credenciales centralizadas para no hardcodear datos sensibles.
    $config = require __DIR__ . '/config.php';

    // DSN explícito para MySQL con charset fijo y puerto configurable.
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $config['host'],
        $config['port'],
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