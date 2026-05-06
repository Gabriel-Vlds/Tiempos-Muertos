# Sistema de Análisis de Tiempos Muertos

## Descripción del Proyecto

Sistema web de análisis y visualización de **tiempos muertos** (downtime) en equipos industriales. Permite a los operadores identificar patrones de fallas, tendencias y estadísticas distribucionales de paradas no programadas en plantas manufactureras.

**Objetivo Principal**: Proporcionar un análisis progresivo mediante drill-down interactivo para identificar qué equipos fallan más, cuáles son los códigos de falla predominantes, y cómo evolucionan los tiempos muertos a lo largo del tiempo.

---

## Arquitectura Técnica

### Stack Tecnológico
- **Backend**: PHP 7.4+ con PDO (acceso a BD MySQL)
- **Frontend**: Alpine.js 3.13 + Chart.js 4.4 (para visualización interactiva)
- **Base de Datos**: MySQL (tabla `tm_uptime`)
- **Servidor Web**: Apache 2.4

---

## Flujo de la Aplicación: 4 Niveles de Drill-Down

### **Paso 1: Ponderación (Top 20 Equipos)**
**Propósito**: Mostrar los 20 equipos con mayor riesgo global.

**Entrada**: Rango de fechas, pesos de normalización (Horas y Eventos)



**Usuario**: Hace clic en un equipo → Avanza a Paso 2

**Endpoint**: `GET /api/ponderacion.php`
- Parámetros: `fechaIni`, `fechaFin`, `pesoHoras`, `pesoEventos`

---

### **Paso 2: Riesgo por Códigos de Falla**
**Propósito**: Para un equipo seleccionado, mostrar qué códigos de falla ocurren más y con mayor duración.

**Entrada**: Equipo seleccionado + rango de fechas

**Lógica**:
- Agrupa todos los eventos del equipo por `Codigo` (identificador de falla)
- Suma total de horas de downtime por código
- Cuenta total de eventos por código
- Se muestra como gráfico scatter (X = Eventos, Y = Horas)

**Usuario**: Hace clic en un código → Se activa panel de opciones:
- **Ver Tendencias** → Paso 3a
- **Ver Estadísticas** → Paso 4

**Endpoint**: `GET /api/riesgo.php`
- Parámetros: `initialDate`, `finalDate`, `planta`, `mini`, `equipo`
- Respuesta: Array de `{Codigo, Descripcion, TotalHoras, TotalEventos}`

---

### **Paso 3a: Tendencia Mensual (Evolución Temporal)**
**Propósito**: Visualizar cómo evolucionan los tiempos muertos de un código específico mes a mes en el año actual.

**Entrada**: Código de falla seleccionado

**Lógica**:
- Filtra solo registros del año actual
- Agrupa por mes el total de horas de downtime
- Genera línea temporal

**Visualización**: Gráfico de línea mostrando tendencia creciente/decreciente

**Endpoint**: `GET /api/tendencia.php`
- Parámetros: `planta`, `mini`, `equipo`, `codigo`, `descripcion`
- Respuesta: Array de `{Mes, NombreMes, TotalHoras}`

---

### **Paso 3b: Uptime vs Downtime por Código**
**Propósito**: Comparar visualmente uptime (disponibilidad) vs downtime para todos los códigos de falla en el equipo, destacando el código seleccionado.

**Entrada**: Equipo seleccionado

**Lógica**:
1. Obtiene todos los códigos de falla y sus horas totales por mes
2. Calcula: `Uptime_mes = (Días_mes × 24) - SUM(Downtime_todos_códigos_mes)`
3. Genera barras apiladas por mes, con colores diferentes por código
4. El código seleccionado aparece con **saturación máxima** para destacarlo

**Visualización**: Gráfico de barras 100% apiladas (downtime códigos + uptime)

**Endpoint**: `GET /api/uptime_vs_downtime.php`
- Parámetros: `planta`, `mini`, `equipo`
- Respuesta: Array de `{Mes, NombreMes, Codigo, TotalHoras}`

---

### **Paso 4: Estadísticas Distribucionales**
**Propósito**: Análisis estadístico exhaustivo de downtime/uptime usando histogramas con regla de Sturges.

**Entrada**: Código + rango de fechas

**Procesamiento** (Downtime y Uptime):
1. **Extrae** todos los valores individuales de horas por evento
2. **Calcula** número de clases: `k = 1 + 3.322 × log₁₀(n)`
3. **Genera** `k` intervalos equiprobables en rango [min, max]
4. **Cuenta** frecuencias en cada intervalo
5. **Calcula**: 
   - Densidad: `frecuencia / n`
   - Densidad acumulada: suma acumulativa de densidades

**Visualización**:
- Histograma de frecuencias absolutas
- Tabla con intervalos, frecuencias, densidades y densidades acumuladas

**Endpoints**:
- `GET /api/estadisticas_downtime.php`
  - Parámetros: `initialDate`, `finalDate`, `planta`, `mini`, `equipo`, `codigo`, `descripcion`
  - Respuesta: Array de `{Downtime}` (valores crudos)
  
- `GET /api/estadisticas_uptime.php`
  - Parámetros: `initialDate`, `finalDate`, `planta`, `mini`, `equipo`, `codigo`, `descripcion`
  - Respuesta: Array de `{Uptime}` (valores crudos)

---

## Estado Actual del Desarrollo

###  Completado

#### Backend (APIs)
- [x] **ponderacion.php**: Cálculo y ranking de equipos con ponderación normalizada
- [x] **riesgo.php**: Agregación de códigos por equipo con filtro de fechas
- [x] **tendencia.php**: Series temporales mensuales por código
- [x] **uptime_vs_downtime.php**: Datos para gráfico de comparación
- [x] **estadisticas_downtime.php**: Query de datos crudos para downtime
- [x] **estadisticas_uptime.php**: Query de datos crudos para uptime
- [x] **helpers.php**: Validación de fechas, manejo de parámetros, respuestas JSON
- [x] **db.php**: Conexión PDO con manejo de errores
- [x] **stats.php**: Función `aplicarPonderacion()` y `calcularHistograma()` (Sturges)

#### Frontend (HTML/JS)
- [x] **index.html**: Estructura base con breadcrumbs de navegación
- [x] **app.js**: Lógica Alpine.js con métodos para cada paso

###  En Progreso / Próximas Fases

#### Fase 2: Tablas Estadísticas
- [ ] Implementar generación de tablas con Sturges (downtime y uptime)
- [ ] Cálculos de intervalos, densidades y acumuladas en frontend
- [ ] Filtros de fechas en Paso 4

#### Fase 3: Optimizaciones
- [ ] Caché de queries para mejorar performance
- [ ] Validación de permisos (si aplica multiusuario)
- [ ] Mejora visual de gráficos y responsividad mobile

#### Fase 4: Features Adicionales
- [ ] Exportación a PDF/Excel
- [ ] Alertas automáticas por umbrales
- [ ] Comparativa entre periodos

---

## Base de Datos

### Tabla: `tm_uptime`

| Campo | Tipo | Descripción |
|-------|------|-------------|
| ID | INT PK | Identificador único |
| Fecha | DATE | Fecha del evento |
| Planta | VARCHAR | Nombre de planta |
| Mini | VARCHAR | Subsistema/mini-planta |
| Equipo | VARCHAR | Nombre equipo |
| Codigo | VARCHAR | Código de falla |
| Descripcion | VARCHAR | Descripción del error |
| Horas | FLOAT | Duración downtime en horas |
| Uptime | FLOAT | Disponibilidad (24h - downtime) |
| Programado | VARCHAR | Sí/No (distingue paradas planificadas) |

**Índices recomendados**:
```sql
CREATE INDEX idx_fecha ON tm_uptime(Fecha);
CREATE INDEX idx_planta_mini_equipo ON tm_uptime(Planta, Mini, Equipo);
CREATE INDEX idx_codigo ON tm_uptime(Codigo);
```

---

## Guía de Uso para Desarrolladores

### Ejecutar localmente
1. Asegurar MySQL corriendo con BD y tabla `tm_uptime`
2. Configurar credenciales en `includes/config.php`
3. Abrir `http://localhost/tiempos_muertos` en navegador

### Agregar un nuevo endpoint
1. Crear archivo en `/api/nuevo_endpoint.php`
2. Incluir `db.php` y `helpers.php`
3. Validar parámetros con `requireParams()`
4. Ejecutar query preparada con PDO
5. Responder con `jsonResponse()` o `jsonError()`

### Depuración
- Abrir consola del navegador (F12) para ver errores en frontend
- Revisar logs del servidor Apache en caso de error 500
- Verificar credenciales BD si hay fallos de conexión

---

## Notas Técnicas Importantes

1. **Validación de fechas**: Formato obligatorio YYYY-MM-DD
2. **Prepared statements**: Todos los queries usan parametrizados `:param` contra SQL injection
3. **Normalización**: Maneja casos de rango 0 (evita divisiones por cero)
4. **Sturges**: Fórmula estándar para histogramas: `k = ceil(1 + 3.322 × log₁₀(n))`

