let equityChartInstance = null;
let rChartInstance = null;

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function renderCharts(analytics) {
  if (!window.Chart || !analytics) return;
  const textColor = cssVar('--text-muted') || '#94a3b8';
  const gridColor = cssVar('--chart-grid') || 'rgba(255,255,255,0.08)';
  const accent = cssVar('--accent') || '#38bdf8';
  const success = cssVar('--success') || '#22c55e';
  const danger = cssVar('--danger') || '#ef4444';

  const eqCtx = document.getElementById('equityChart')?.getContext('2d');
  if (eqCtx) {
    if (equityChartInstance) equityChartInstance.destroy();
    const grad = eqCtx.createLinearGradient(0, 0, 0, 240);
    grad.addColorStop(0, `${accent}44`);
    grad.addColorStop(1, `${accent}00`);

    equityChartInstance = new window.Chart(eqCtx, {
      type: 'line',
      data: {
        labels: analytics.equity_series.map((p) => p.label),
        datasets: [{
          label: 'Account Equity (₹)',
          data: analytics.equity_series.map((p) => p.value),
          borderColor: accent,
          backgroundColor: grad,
          fill: true,
          tension: 0.25,
          borderWidth: 2.5,
          pointRadius: 3.5
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: textColor }, grid: { color: gridColor } },
          y: { ticks: { color: textColor }, grid: { color: gridColor } }
        }
      }
    });
  }

  const rCtx = document.getElementById('rChart')?.getContext('2d');
  if (rCtx) {
    if (rChartInstance) rChartInstance.destroy();
    const dist = analytics.r_distribution || [];
    rChartInstance = new window.Chart(rCtx, {
      type: 'bar',
      data: {
        labels: dist.map((d) => d.symbol),
        datasets: [{
          label: 'R-Multiple',
          data: dist.map((d) => d.r),
          backgroundColor: dist.map((d) => (d.r >= 0 ? success : danger)),
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: textColor }, grid: { display: false } },
          y: { ticks: { color: textColor }, grid: { color: gridColor } }
        }
      }
    });
  }
}
