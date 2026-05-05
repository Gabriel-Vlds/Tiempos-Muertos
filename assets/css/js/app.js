function dashboard() {
    return {
        //Estado drill down
        paso: 1,

        //Filtros globales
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
        //Datos de cada paso
        estadisticas: {downtime: [], uptime: []},

        //Referencia a los Chart.js Instanciados para destruir antes de recrear
        charts: {},

        init(){
            this.cargarPonderacion();
        },
        async cargarPonderacion() {
            const params = new URLSearchParams({
                fechaIni: this.filtros.fechaIni,
                fehcaFin: this.filtros-fechaFin,
                pesoHoras: this.filtros.pesoHoras,
                pesoEventos: this.filtros.pesoEventos,
            });
            try{
                const rest = await fetch(`api/ponderacion.php?${params}`);
                const data = await rest.json();
                this.dibujarPonderacion(data);
            } catch (err){
                console.error('Error cargando ponderacion: ', err);
                alert('Error al cargar datos. Revisa la consola.');
            }
        },

        dibujarPonderacion(datos){
            if (this.charts.ponderacion) this.charts.ponderacion.destroy();

            const ctx = document.getElementById('chart-ponderacion');
            this.charts.ponderacion = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: datos.map(d => `${d.Planta} - ${d.Mini} - ${d.Equipo}`),
                    datasets: [{
                        label: 'Ponderacion',
                        data: datos.map(d => d.Ponderacion),
                        backgroundColor: '#f08080',
                    }],
                },
                options: {
                    indexAxis: 'y', // Barras horizontales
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

        async irPaso(nuevoPaso){
            this.paso = nuevoPas;

            if (nuevoPaso === 2){
                await this.cargarRiesgo();
            } else if (nuevoPaso === 3) {
                await this.cargarTendencia();
            }else if (nuevoPaso === 4){
                await this.cargarEstadisticas();
            }
        },
        volverA(paso){
            this.paso =paso;
            //limpia selecciones de pasos anteriors
            if (paso <3) {
                this.seleccion.codigo = null;
                this.seleccion.descripcion = null;
            }
        },
        async cargarRiesgo() {
            //Implementar en en Fase 2
            console.log('Cargar riesgo:', this.seleccion);
        },
        async cargarTendencia(){
            //implementar en fase 2
            console.log('Cargar tendenca para: ', this.seleccion);
        },
        async cargarEstadisticas() {
            //Implementar en fase 2 con BD
            console.log('Cargar estadisticas para.',this.seleccion);
        },
    };  
}