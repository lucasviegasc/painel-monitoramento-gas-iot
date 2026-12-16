/* Gráfico de variação (Chart.js). */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  let grafico = null, metrica = 'peso';
  const hora = ts => new Date(ts).toLocaleTimeString('pt-BR');

  function criar(canvas) {
    if (!global.Chart) return;
    global.Chart.defaults.font.family = 'Manrope, system-ui, sans-serif';
    global.Chart.defaults.color = '#52687d';
    grafico = new global.Chart(canvas, {
      type: 'line',
      data: { labels: [], datasets: [{
        label: 'Peso equivalente (kg)', data: [], borderColor: '#0b8f9c', borderWidth: 2.5,
        backgroundColor: 'rgba(25,184,196,.16)', fill: true, tension: .25, pointRadius: 0, pointHitRadius: 12
      }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0 } },
          y: { min: 0, max: BS.CONFIG.PESO_MAXIMO_KG, grid: { color: '#e2eef5' }, title: { display: true, text: 'kg' } }
        }
      }
    });
  }

  function atualizar(pontos) {
    if (!grafico) return;
    const peso = metrica === 'peso';
    grafico.data.labels = pontos.map(p => hora(p.ts));
    grafico.data.datasets[0].data = pontos.map(p => peso ? p.peso : p.percentual);
    grafico.data.datasets[0].label = peso ? 'Peso equivalente (kg)' : 'Nível (%)';
    grafico.options.scales.y.max = peso ? BS.CONFIG.PESO_MAXIMO_KG : 100;
    grafico.options.scales.y.title.text = peso ? 'kg' : '%';
    grafico.update();
  }

  BS.graficos = {
    criar, atualizar,
    escolher(m) { metrica = m; },
    redimensionar() { if (grafico) grafico.resize(); },
    instancia: () => grafico
  };
})(window);

