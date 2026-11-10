import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: { ignored: ['**/*'] } }, appType: 'custom' })
const { ChartTrigger, TelemetryChart } = await vite.ssrLoadModule('/src/TelemetryCharts.tsx')
test.after(async () => { await vite.close() })

test('chart trigger becomes an accessible button only when charts are enabled', () => {
  const props = { metric: 'rpm', onOpen() {}, onClose() {}, children: '12 об/мин' }
  const hidden = renderToStaticMarkup(React.createElement(ChartTrigger, { ...props, enabled: false }))
  const enabled = renderToStaticMarkup(React.createElement(ChartTrigger, { ...props, enabled: true, activeMetric: 'rpm' }))
  assert.match(hidden, /^<span/)
  assert.match(enabled, /^<button/)
  assert.match(enabled, /aria-label="Скорость барабана: показать график"/)
  assert.match(enabled, /aria-describedby="telemetry-chart"/)
})

test('speed chart distinguishes actual speed from the drive command and signals stale data', () => {
  const selection = { metric: 'rpm', left: 10, top: 10, width: 290 }
  const samples = [0, 200].map((timeMs, index) => ({ timeMs, values: { rpm: index * 5, commandRpm: index * 6 } }))
  const current = renderToStaticMarkup(React.createElement(TelemetryChart, { selection, samples, available: true }))
  assert.match(current, /role="tooltip"/)
  assert.match(current, /5 об\/мин/)
  assert.match(current, /class="chart-line"/)
  assert.match(current, /class="chart-reference"/)
  assert.match(current, /class="chart-area"/)
  assert.match(current, /Обновляется/)
  assert.match(current, /Задание привода/)
  const stale = renderToStaticMarkup(React.createElement(TelemetryChart, { selection, samples, available: false }))
  assert.match(stale, /Нет актуальной телеметрии/)
  assert.match(stale, /последняя точка/)
})

test('sidebar chart renders inline with its selected metric and no tooltip position', () => {
  const samples = [0, 200].map((timeMs, index) => ({ timeMs, values: { motorCurrentA: 40 + index * 5 } }))
  const chart = renderToStaticMarkup(React.createElement(TelemetryChart, {
    inline: true, selection: { metric: 'motorCurrentA' }, samples, available: true,
  }))
  assert.match(chart, /telemetry-chart-inline/)
  assert.match(chart, /role="figure"/)
  assert.match(chart, /Ток двигателя/)
  assert.match(chart, /45 А/)
  assert.doesNotMatch(chart, /role="tooltip"|id="telemetry-chart"|left:/)
})
