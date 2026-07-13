<?php
/* Carga variables de entorno desde un archivo .env local.
   Permite centralizar credenciales sin hardcodearlas en archivos PHP. */
function &tmMapaEntorno(): array {
    static $entorno = [];
    return $entorno;
}

function tmCargarEntorno(string $envPath): void {
    static $cargados = [];

    $ruta = trim($envPath);
    if ($ruta === '') {
        return;
    }

    if (isset($cargados[$ruta])) {
        return;
    }
    $cargados[$ruta] = true;

    if (!is_file($ruta) || !is_readable($ruta)) {
        return;
    }

    $lineas = file($ruta, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lineas === false) {
        return;
    }

    foreach ($lineas as $linea) {
        $texto = trim((string)$linea);
        if ($texto === '' || str_starts_with($texto, '#')) {
            continue;
        }

        if (str_starts_with($texto, 'export ')) {
            $texto = trim(substr($texto, 7));
        }

        $pos = strpos($texto, '=');
        if ($pos === false) {
            continue;
        }

        $clave = trim(substr($texto, 0, $pos));
        $valor = trim(substr($texto, $pos + 1));

        if ($clave === '') {
            continue;
        }

        $comilla = $valor !== '' ? $valor[0] : '';
        if (($comilla === '"' || $comilla === "'") && substr($valor, -1) === $comilla && strlen($valor) >= 2) {
            $valor = substr($valor, 1, -1);
        }

        $valor = str_replace(['\\n', '\\r', '\\t'], ["\n", "\r", "\t"], $valor);

        $mapa = &tmMapaEntorno();
        $mapa[$clave] = $valor;
        putenv($clave . '=' . $valor);
        $_ENV[$clave] = $valor;
        $_SERVER[$clave] = $_SERVER[$clave] ?? $valor;
    }
}

function tmObtenerEntorno(string $clave, string $default = ''): string {
    $mapa = &tmMapaEntorno();
    if (array_key_exists($clave, $mapa)) {
        return (string)$mapa[$clave];
    }

    $valor = getenv($clave);
    if ($valor !== false && $valor !== '') {
        return (string)$valor;
    }

    if (isset($_ENV[$clave]) && $_ENV[$clave] !== '') {
        return (string)$_ENV[$clave];
    }

    if (isset($_SERVER[$clave]) && $_SERVER[$clave] !== '') {
        return (string)$_SERVER[$clave];
    }

    return $default;
}
