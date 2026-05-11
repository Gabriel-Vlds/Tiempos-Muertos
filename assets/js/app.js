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
        datosEstadisticas: {
            downtime: {bins: []},
            uptime: {bins: []},
        },
        
        // Referencias a los Chart.js instanciados
        charts: {},

        async init() {
            await this.esperarRender();
            await new Promise(resolve => setTimeout(resolve, 250));
            this.cargarPonderacion();
        },

        async esperarRender() {
            await this.$nextTick();
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
        },

        async esperarCanvasListo(id) {
            for (let intento = 0; intento < 30; intento++) {
                const canvas = document.getElementById(id);
                const rect = canvas ? canvas.getBoundingClientRect() : null;
                if (canvas && rect && rect.width > 0 && rect.height > 0) {
                    return canvas;
                }
                await new Promise(requestAnimationFrame);
            }
            return document.getElementById(id);
        },

        getCanvasContext(id) {
            const canvas = document.getElementById(id);
            return canvas ? canvas.getContext('2d') : null;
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
                await this.dibujarPonderacion(data);
            } catch (err) {
                console.error('Error cargando ponderación:', err);
                alert('Error al cargar datos. Revisa la consola.');
            }
        },

        async dibujarPonderacion(datos) {
            if (this.charts.ponderacion) this.charts.ponderacion.destroy();

            await this.esperarCanvasListo('chart-ponderacion');
            const ctx = this.getCanvasContext('chart-ponderacion');
            if (!ctx) return;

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
                    animation: false,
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
            await this.esperarRender();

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
                await this.dibujarRiesgo(data);
            } catch (err) {
                console.error('Error cargando riesgo:', err);
                alert('Error al cargar riesgo. Revisa la consola.');
            }
        },

        async dibujarRiesgo(datos) {
            if (this.charts.riesgo) this.charts.riesgo.destroy();

            await this.esperarCanvasListo('chart-riesgo');
            const ctx = this.getCanvasContext('chart-riesgo');
            if (!ctx) return;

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
                    animation: false,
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
                await this.dibujarTendencia(data);
                await this.cargarUptimeVsDowntime();
            } catch (err) {
                console.error('Error cargando tendencia:', err);
                alert('Error al cargar tendencia. Revisa la consola.');
            }
        },

        async dibujarTendencia(datos) {
            if (this.charts.tendencia) this.charts.tendencia.destroy();

            await this.esperarCanvasListo('chart-tendencia');
            const ctx = this.getCanvasContext('chart-tendencia');
            if (!ctx) return;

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
                    animation: false,
                    scales: {
                        y: {
                            beginAtZero: true,
                            title: {display: true, text: 'Horas'},
                        },
                    },
                },
            });
        },

        async cargarUptimeVsDowntime() {
            const params = new URLSearchParams({
                planta: this.seleccion.planta,
                mini: this.seleccion.mini,
                equipo: this.seleccion.equipo,
            });

            try {
                const res = await fetch(`api/uptime_vs_downtime.php?${params}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const rows = await res.json();
                await this.dibujarUptimeVsDowntime(rows);
            } catch (err) {
                console.error('Error cargando uptime vs downtime:', err);
            }
        },

        async dibujarUptimeVsDowntime(rows) {
            if (this.charts.uptimeVsDowntime) this.charts.uptimeVsDowntime.destroy();

            await this.esperarCanvasListo('chart-uptime');
            const ctx = this.getCanvasContext('chart-uptime');
            if (!ctx) return;

            const mesesOrden = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
            const meses = [...new Set(rows.map(row => row.NombreMes))].sort((a, b) => mesesOrden.indexOf(a) - mesesOrden.indexOf(b));
            const codigos = [...new Set(rows.map(row => row.Codigo))].sort().reverse();

            const diasPorMes = {
                Ene: 31, Feb: 28, Mar: 31, Abr: 30, May: 31, Jun: 30,
                Jul: 31, Ago: 31, Sep: 30, Oct: 31, Nov: 30, Dic: 31,
            };

            // Crear paleta de colores consistente por código (rojos y naranjas para downtime)
            const colorMap = {};
            const coloresDowntime = [
                '#c0392b', '#e74c3c', '#ec7063', '#f1948a', '#f5b7b1',
                '#fdedec', '#d7bde2', '#c39bd3', '#af7ac5', '#9b59b6',
                '#884ea0', '#76448a', '#6c3483', '#5b2c6f', '#4a235a',
            ];
            codigos.forEach((codigo, idx) => {
                colorMap[codigo] = coloresDowntime[idx % coloresDowntime.length];
            });

            // Calcular totales por mes
            const totalHorasPorMes = Object.fromEntries(meses.map(mes => [mes, 0]));
            for (const row of rows) {
                totalHorasPorMes[row.NombreMes] = (totalHorasPorMes[row.NombreMes] || 0) + Number(row.TotalHoras || 0);
            }

            // Crear dataset por cada código (en orden)
            const datasets = codigos.map(codigo => ({
                label: codigo,
                data: meses.map(mes => {
                    const row = rows.find(item => item.NombreMes === mes && item.Codigo === codigo);
                    return row ? Number(row.TotalHoras || 0) : 0;
                }),
                backgroundColor: colorMap[codigo],
                borderColor: '#000',
                borderWidth: 0.5,
                stack: 'tiempo',
            }));

            // Agregar uptime como último dataset
            datasets.push({
                label: 'Uptime',
                data: meses.map(mes => {
                    const horasMes = totalHorasPorMes[mes] || 0;
                    const horasDisponibles = (diasPorMes[mes] || 30) * 24;
                    return Math.max(horasDisponibles - horasMes, 0);
                }),
                backgroundColor: '#2ecc71',
                borderColor: '#27ae60',
                borderWidth: 0.5,
                stack: 'tiempo',
            });

            this.charts.uptimeVsDowntime = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: meses,
                    datasets,
                },
                options: {
                    responsive: true,
                    animation: false,
                    indexAxis: undefined,
                    scales: {
                        x: { stacked: true },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            ticks: { beginAtZero: true },
                        },
                    },
                    plugins: {
                        legend: {
                            position: 'right',
                            labels: {
                                padding: 15,
                                font: { size: 11 },
                            },
                        },
                        tooltip: {
                            mode: 'index',
                            intersect: false,
                            callbacks: {
                                label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}h`,
                            },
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
                await this.dibujarEstadisticas(dataDt, dataUt);
            } catch (err) {
                console.error('Error cargando estadísticas:', err);
                alert('Error al cargar estadísticas. Revisa la consola.');
            }
        },

        async dibujarEstadisticas(dataDt, dataUt) {
            // Histograma Downtime
            if (this.charts.histDt) this.charts.histDt.destroy();

            await this.esperarCanvasListo('chart-hist-downtime');
            const ctxDt = this.getCanvasContext('chart-hist-downtime');
            const binsDt = dataDt.bins;
            if (ctxDt) {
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
                        animation: false,
                        scales: {
                            y: {beginAtZero: true},
                        },
                    },
                });
            }

            // Histograma Uptime
            if (this.charts.histUt) this.charts.histUt.destroy();

            await this.esperarCanvasListo('chart-hist-uptime');
            const ctxUt = this.getCanvasContext('chart-hist-uptime');
            const binsUt = dataUt.bins;
            if (ctxUt) {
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
                        animation: false,
                        scales: {
                            y: {beginAtZero: true},
                        },
                    },
                });
            }
        },
    };
}
