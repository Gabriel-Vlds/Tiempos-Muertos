
function dashboard() {
    return {
        // Estado drill down
        paso: 1,
        
        // Filtros globales
        filtros: {
            fechaIni: '2025-01-01',
            fechaFin: '2025-06-30',
            pesoHoras: 0.5,
            pesoEventos: 0.5,
        },
        seleccion: {
            planta: null,
            mini: null,
            equipo: null,
            codigo: null,
            descripcion: null,
        },
        // Datos de cada paso
        datosRiesgo: [],
        datosEstadisticas: {downtime: null, uptime: null},
        
        // Referencias a los Chart.js instanciados
        charts: {},

        init() {
            this.cargarPonderacion();
        },

        async cargarPonderacion() {
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                pesoHoras: this.filtros.pesoHoras,
                pesoEventos: this.filtros.pesoEventos,
            });
            try {
                const res = await fetch(`api/ponderacion.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                this.dibujarPonderacion(data);
            } catch (err) {
                console.error('Error cargando ponderación:', err);
                alert('Error al cargar datos. Revisa la consola.');
            }
        },

        dibujarPonderacion(datos) {
            if (this.charts.ponderacion) this.charts.ponderacion.destroy();

            const ctx = document.getElementById('chart-ponderacion');
            this.charts.ponderacion = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: datos.map(d => `${d.Planta} - ${d.Mini} - ${d.Equipo}`),
                    datasets: [{
                        label: 'Ponderación',
                        data: datos.map(d => d.Ponderacion),
                        backgroundColor: '#f08080',
                    }],
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    onClick: (event, elements) => {
                        if (elements.length === 0) return;
                        const idx = elements[0].index;
                        const equipo = datos[idx];
                        this.seleccion.planta = equipo.Planta;
                        this.seleccion.mini = equipo.Mini;
                        this.seleccion.equipo = equipo.Equipo;
                        this.irPaso(2);
                    },
                },
            });
        },

        async irPaso(nuevoPaso) {
            this.paso = nuevoPaso;

            if (nuevoPaso === 2) {
                await this.cargarRiesgo();
            } else if (nuevoPaso === 3) {
                await this.cargarTendencia();
            } else if (nuevoPaso === 4) {
                await this.cargarEstadisticas();
            }
        },

        volverA(paso) {
            this.paso = paso;
            if (paso < 3) {
                this.seleccion.codigo = null;
                this.seleccion.descripcion = null;
            }
        },

        async cargarRiesgo() {
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                planta: this.seleccion.planta,
                mini: this.seleccion.mini,
                equipo: this.seleccion.equipo,
            });
            try {
                const res = await fetch(`api/riesgo.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                this.datosRiesgo = data;
                this.dibujarRiesgo(data);
            } catch (err) {
                console.error('Error cargando riesgo:', err);
                alert('Error al cargar riesgo. Revisa la consola.');
            }
        },

        dibujarRiesgo(datos) {
            if (this.charts.riesgo) this.charts.riesgo.destroy();

            const ctx = document.getElementById('chart-riesgo');
            this.charts.riesgo = new Chart(ctx, {
                type: 'scatter',
                data: {
                    datasets: [{
                        label: 'Códigos de Falla',
                        data: datos.map(d => ({
                            x: parseFloat(d.TotalHoras),
                            y: parseInt(d.TotalEventos),
                            codigo: d.Codigo,
                            descripcion: d.Descripcion,
                        })),
                        backgroundColor: '#e74c3c',
                        pointRadius: 8,
                    }],
                },
                options: {
                    responsive: true,
                    scales: {
                        x: {
                            title: {display: true, text: 'Horas de Downtime'},
                        },
                        y: {
                            title: {display: true, text: 'Número de Eventos'},
                        },
                    },
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.raw.codigo}: ${ctx.raw.descripcion}`,
                            },
                        },
                    },
                    onClick: (event, elements) => {
                        if (elements.length === 0) return;
                        const punto = datos[elements[0].index];
                        this.seleccion.codigo = punto.Codigo;
                        this.seleccion.descripcion = punto.Descripcion;
                    },
                },
            });
        },

        async cargarTendencia() {
            const params = new URLSearchParams({
                planta: this.seleccion.planta,
                mini: this.seleccion.mini,
                equipo: this.seleccion.equipo,
                codigo: this.seleccion.codigo,
            });
            try {
                const res = await fetch(`api/tendencia.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                this.dibujarTendencia(data);
            } catch (err) {
                console.error('Error cargando tendencia:', err);
                alert('Error al cargar tendencia. Revisa la consola.');
            }
        },

        dibujarTendencia(datos) {
            if (this.charts.tendencia) this.charts.tendencia.destroy();

            const ctx = document.getElementById('chart-tendencia');
            this.charts.tendencia = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: datos.map(d => d.NombreMes),
                    datasets: [{
                        label: `Downtime - ${this.seleccion.codigo}`,
                        data: datos.map(d => d.TotalHoras),
                        backgroundColor: '#3498db',
                    }],
                },
                options: {
                    responsive: true,
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {display: true, text: 'Horas'},
                        },
                    },
                },
            });
        },

        async cargarEstadisticas() {
            const paramsDt = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fechaFin: this.filtros.fechaFin,
                planta: this.seleccion.planta,
                mini: this.seleccion.mini,
                equipo: this.seleccion.equipo,
                codigo: this.seleccion.codigo,
            });
            
            try {
                const resDt = await fetch(`api/estadisticas_downtime.php?${paramsDt}`);
                const resUt = await fetch(`api/estadisticas_uptime.php?${paramsDt}`);
                
                if (!resDt.ok || !resUt.ok) throw new Error('Error fetching data');
                
                const dataDt = await resDt.json();
                const dataUt = await resUt.json();
                
                this.datosEstadisticas = {downtime: dataDt, uptime: dataUt};
                this.dibujarEstadisticas(dataDt, dataUt);
            } catch (err) {
                console.error('Error cargando estadísticas:', err);
                alert('Error al cargar estadísticas. Revisa la consola.');
            }
        },

        dibujarEstadisticas(dataDt, dataUt) {
            // Histograma Downtime
            if (this.charts.histDt) this.charts.histDt.destroy();

            const ctxDt = document.getElementById('chart-hist-downtime');
            const binsDt = dataDt.bins;
            this.charts.histDt = new Chart(ctxDt, {
                type: 'bar',
                data: {
                    labels: binsDt.map(b => `${b.inicio.toFixed(2)} - ${b.fin.toFixed(2)}`),
                    datasets: [{
                        label: 'Downtime (Horas)',
                        data: binsDt.map(b => b.frecuencia),
                        backgroundColor: '#e74c3c',
                    }],
                },
                options: {
                    responsive: true,
                    scales: {
                        y: {beginAtZero: true},
                    },
                },
            });

            // Histograma Uptime
            if (this.charts.histUt) this.charts.histUt.destroy();

            const ctxUt = document.getElementById('chart-hist-uptime');
            const binsUt = dataUt.bins;
            this.charts.histUt = new Chart(ctxUt, {
                type: 'bar',
                data: {
                    labels: binsUt.map(b => `${b.inicio.toFixed(2)} - ${b.fin.toFixed(2)}`),
                    datasets: [{
                        label: 'Uptime (Horas)',
                        data: binsUt.map(b => b.frecuencia),
                        backgroundColor: '#2ecc71',
                    }],
                },
                options: {
                    responsive: true,
                    scales: {
                        y: {beginAtZero: true},
                    },
                },
            });
        },
    };
}
