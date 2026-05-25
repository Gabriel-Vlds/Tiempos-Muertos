# Guía de Inicio Rápido

## Prerrequisitos

- PHP 8.0 o superior
- MySQL 8.0 o superior
- Navegador web moderno
- Base de datos con la tabla `tm_uptime` y datos cargados

## Paso 1: Clonar el Repositorio

```bash
git clone https://github.com/Gabriel-Vlds/tiempos_muertos.git
cd tiempos_muertos
```

## Paso 2: Configurar la Base de Datos

1. Copiar el archivo de ejemplo:
```bash
cp includes/config.example.php includes/config.php
```

2. Editar `includes/config.php` con tus credenciales:
```php
<?php
return [
    'host' => '127.0.0.1',      // Host del servidor MySQL
    'port' => 3306,             // Puerto MySQL
    'dbname' => 'tm',           // Nombre de la base de datos
    'user' => 'root',           // Usuario de MySQL
    'password' => 'tu_password',// Contraseña
    'charset' => 'utf8mb4',     // Charset
];
?>
```

## Paso 3: Iniciar el Servidor

### Opción A: Servidor PHP integrado (Desarrollo)
```bash
php -S localhost:8001
```

Luego abrir en el navegador: `http://localhost:8001`

### Opción B: Apache con VirtualHost (Producción)
Configurar un VirtualHost que apunte a la carpeta del proyecto:
```apache
<VirtualHost *:80>
    ServerName tiempos-muertos.local
    DocumentRoot /ruta/al/proyecto
    <Directory /ruta/al/proyecto>
        AllowOverride All
    </Directory>
</VirtualHost>
```

## Paso 4: Verificar que Todo Funciona

1. Abrir la aplicación en el navegador
2. Debería mostrarse un gráfico de ponderación con equipos
3. Si no hay datos, revisar:
   - Credenciales de BD en `includes/config.php`
   - Que la base de datos `tm` existe
   - Que la tabla `tm_uptime` tiene registros
   - Los logs de PHP para errores

## Estructura de la Base de Datos

Campos esperados en `tm_uptime`:

```sql
CREATE TABLE tm_uptime (
    ID INT AUTO_INCREMENT PRIMARY KEY,
    Fecha DATE NOT NULL,
    Planta VARCHAR(50) NOT NULL,
    Mini VARCHAR(50) NOT NULL,
    Equipo VARCHAR(50) NOT NULL,
    Codigo VARCHAR(20) NOT NULL,
    Descripcion TEXT,
    Horas FLOAT NOT NULL,
    Uptime FLOAT DEFAULT 0,
    Programado VARCHAR(50),
    INDEX idx_fecha (Fecha),
    INDEX idx_planta_mini_equipo (Planta, Mini, Equipo),
    INDEX idx_codigo (Codigo)
);
```

## Uso de la Aplicación

### Paso 1: Seleccionar Equipos
1. Ajusta el rango de fechas con los inputs de "Fecha inicio" y "Fecha fin"
2. Modifica los pesos para horas y eventos según necesites
3. Presiona "Aplicar" para recalcular el ranking
4. Haz clic en una barra del gráfico para seleccionar un equipo

### Paso 2: Analizar Códigos de Falla
1. Se muestra un gráfico de dispersión de códigos
2. El eje X representa horas de inactividad
3. El eje Y representa cantidad de eventos
4. Haz clic en un punto para seleccionar un código

### Paso 3: Ver Tendencias
1. Se muestran dos gráficos:
   - Tendencia mensual del código seleccionado
   - Comparación apilada de uptime vs downtime
2. Útil para identificar si el problema está mejorando o empeorando

### Paso 4: Estadísticas Detalladas
1. Se muestran histogramas de distribución
2. Tablas con densidad de probabilidad
3. Útil para análisis estadístico y predicción

### Exportar datos y descargar distribuciones

- Abrir el modal de exportación desde la vista que desees (por ejemplo, en Estadísticas o Riesgo).
- En las secciones `riesgo` y `estadisticas` puedes seleccionar uno o varios códigos; los códigos seleccionados aparecen como "chips" en la columna derecha del modal.
- Los pesos (`pesoHoras` y `pesoEventos`) están en los filtros comunes del modal y se normalizan automáticamente para sumar 1.
- Al exportar, el backend genera una sección separada en el CSV por cada código seleccionado. El CSV usa `;` como separador para facilitar la apertura en Excel.
 - Al exportar, el backend genera una sección separada en el CSV por cada código seleccionado. El CSV usa `;` como separador para facilitar la apertura en Excel.
 - Notas y ajustes sobre el CSV:
     - El exportador escribe un BOM UTF-8 al inicio para mejorar la detección de caracteres por Excel (ver `api/exportar_excel.php` línea 17).
     - Para que Excel en configuración regional española interprete correctamente los números, el sistema formatea decimales usando coma. La función responsable es `formatearDecimalCsv()` en `api/exportar_excel.php` (línea 103).
     - Los campos `TotalHoras` y `Ponderacion` en la sección `Ponderacion`, y `TotalHoras` en la sección `Riesgo`, se formatean con esa función (ver `api/exportar_excel.php` alrededor de las líneas 209 y 253).
     - Si por alguna razón deseas exportar con punto decimal o sin formateo, edita `formatearDecimalCsv()` (línea 103) y prueba la descarga en tu Excel local.
- Para descargar la imagen del histograma de Uptime (si está disponible), usa el botón "Descargar Uptime" en la vista de Estadísticas. Si la descarga no funciona, verifica que el gráfico exista y que la instancia Chart.js esté registrada como `histUt`.

### Requisitos adicionales

- PHP 8.0+ para ejecutar correctamente los endpoints y la generación de CSV.


## Navegación

- Usa los botones de "Atrás" (breadcrumb superior) para volver a pasos anteriores
- Los filtros de fecha aplican a todos los análisis
- Al cambiar fechas, todos los gráficos se recalculan

## Solución de Problemas

### No aparecen datos en los gráficos
- Verifica que `includes/config.php` tiene credenciales correctas
- Ejecuta una consulta SQL directa para ver si hay datos:
  ```sql
  SELECT COUNT(*) FROM tm_uptime;
  ```

### Error de conexión a base de datos
- Revisa que MySQL está corriendo
- Verifica el host y puerto en `config.php`
- Confirma usuario y contraseña

### Error 404 en los endpoints
- Asegúrate que estás usando la ruta correcta: `http://localhost:8001/`
- Verifica que los archivos PHP están en la carpeta `api/`

### Los gráficos no se cargan correctamente
- Abre la consola de desarrollador (F12) para ver errores
- Verifica que Chart.js y Alpine.js se cargaron desde CDN
- Comprueba que JavaScript está habilitado en el navegador

## Desarrollo Local

Para desarrollo con live reload:
```bash
php -S localhost:8001 -t .
```

Luego edita archivos y recarga el navegador.

## Archivos Importantes

- `index.php`: Interfaz de usuario
- `assets/js/app.js`: Lógica del frontend
- `assets/css/styles.css`: Estilos
- `api/*.php`: Endpoints del backend
- `includes/config.php`: Configuración (no versionado)
- `includes/db.php`: Conexión a base de datos
- `includes/helpers.php`: Funciones auxiliares


