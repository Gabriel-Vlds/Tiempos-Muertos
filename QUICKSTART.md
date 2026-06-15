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

### Flujo de Trabajo (Drill-down)

La aplicación está diseñada para profundizar en los datos de lo general a lo particular:

1. **Nivel Planta/Equipo:** En la vista de **Ponderación**, identifica qué máquinas fallan más. Al hacer clic en una barra, el sistema bloquea los filtros de esa Planta/Equipo y te lleva al siguiente nivel.
2. **Nivel Código de Falla:** En la vista de **Riesgo**, verás todos los tipos de problemas de ese equipo. Al hacer clic en un punto de la gráfica, seleccionas ese código específico de Tiempo Muerto (TM).
3. **Nivel Analítico:** Con un código seleccionado, las vistas de **Tendencia** y **Estadísticas** se activan para mostrar el comportamiento histórico y estadístico de ese problema puntual.

### Peticiones y Manejo de Datos

- **Carga de Datos:** Todas las gráficas se alimentan de peticiones `GET` asíncronas. Puedes ver estas peticiones en la pestaña "Network" (Red) de las herramientas de desarrollo del navegador.
- **Normalización de Pesos:** El sistema utiliza un mecanismo de espejo para los pesos. Si aumentas el Peso de Horas, el Peso de Eventos disminuye automáticamente para que la suma siempre sea exactamente 1.0. Esto garantiza que el ranking de ponderación sea matemáticamente consistente.
- **Exportación de Reportes:** El botón "Exportar CSV" abre un modal que permite configurar qué secciones incluir en el reporte final. El sistema enviará un objeto JSON (Payload) al servidor, el cual procesará todas las consultas en una sola pasada para generar el archivo descargable.

### Notas sobre el Formato de Exportación

Para garantizar la compatibilidad con Microsoft Excel en español:
- Los números decimales usan la **coma** como separador.
- El archivo incluye un **BOM UTF-8**, lo que evita que los acentos y nombres de plantas se visualicen con caracteres extraños.
- El delimitador de columnas es el punto y coma (`;`).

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
