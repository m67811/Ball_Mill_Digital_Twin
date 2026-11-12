import { useState } from 'react'
import { TelemetryChart } from './TelemetryCharts'
import { chartMetrics, chartSignalTags } from './chartMetrics'
import type { ChartMetric } from './TelemetryCharts'
import type { TelemetrySample } from './telemetryHistory'

export function ChartsPanel({ open, samples, available, plcMode, onClose }: {
  open: boolean; samples: TelemetrySample[]; available: boolean; plcMode: boolean; onClose: () => void
}) {
  const [metric, setMetric] = useState<ChartMetric>('rpm')
  const [seconds, setSeconds] = useState(60)
  const end = samples.at(-1)?.timeMs ?? 0
  const visible = samples.filter(sample => sample.timeMs >= end - seconds * 1000)
  function close() {
    onClose()
    document.getElementById('graphs-toggle')?.focus()
  }
  return <aside id="mill-charts-panel" className="assembly-tools graphs-panel" aria-label="Графики мельницы" hidden={!open}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }}>
    <header className="signal-panel-head"><div><span className="panel-kicker">ИСТОРИЯ ПОКАЗАНИЙ</span><h2>Графики</h2></div>
      <button className="signal-close" type="button" aria-label="Закрыть графики" onClick={close}>×</button></header>
    <div className="panel-content">
      <label className="graph-metric"><span>Показатель</span>
        <select value={metric} onChange={event => setMetric(event.target.value as ChartMetric)}>
          {(Object.keys(chartMetrics) as ChartMetric[]).map(key => <option value={key} key={key}>{chartSignalTags[key]} · {chartMetrics[key].title}</option>)}
        </select></label>
      <div className="graph-period" role="group" aria-label="Период графика">
        {[30, 60, 150].map(value => <button type="button" key={value} aria-pressed={seconds === value} onClick={() => setSeconds(value)}>{value} с</button>)}
      </div>
      <TelemetryChart inline selection={{ metric }} samples={visible} available={available} />
      <p className="plc-note">Источник: {plcMode ? 'фоновая модель с ПЛК' : 'локальная модель'}. История накапливается, пока открыта страница, и сбрасывается при смене загрузки или режима. При потере данных последняя кривая остаётся для просмотра.</p>
    </div>
  </aside>
}
