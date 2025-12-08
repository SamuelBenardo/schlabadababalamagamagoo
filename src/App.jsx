import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const DATASET_ID = 'mmzv-x632'
const BASE = 'https://data.montgomerycountymd.gov'
const META_URL = `${BASE}/api/views/${DATASET_ID}.json`
const DATA_URL = `${BASE}/resource/${DATASET_ID}.json`

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status} ${res.statusText}`)
  }
  return res.json()
}

function filterCandidateColumns(columns) {
  return columns
    .filter(c => !c.hidden)
    .filter(c => !Array.isArray(c.flags) || (!c.flags.includes('primary_key') && !c.flags.includes('private')))
    .filter(c => !['shape', 'location', 'url', 'point', 'photo', 'binary', 'line', 'polygon'].includes(c.dataTypeName))
    .filter(c => !['report', 'report_number', 'objectid', 'row_id', 'globalid'].some(k => c.fieldName?.toLowerCase().includes(k)))
    .filter(c => ['text', 'checkbox', 'number', 'calendar_date', 'floating_timestamp'].includes(c.dataTypeName))
}

function chooseDefaultField(columns) {
  const priorityContains = ['injury', 'age', 'sex', 'gender', 'ejection', 'safety', 'belt', 'restraint', 'alcohol', 'drug', 'distract', 'speed', 'vehicle', 'body', 'type']
  for (const col of columns) {
    const name = `${col.name} ${col.fieldName}`.toLowerCase()
    if (priorityContains.some(k => name.includes(k)) && ['text', 'checkbox'].includes(col.dataTypeName)) {
      return col
    }
  }
  return columns.find(c => ['text', 'checkbox'].includes(c.dataTypeName)) || columns[0]
}

function buildGroupQuery(field, dataTypeName, limit, excludeBlanks) {
  const fieldExpr = field === 'count' ? '"count"' : field
  const sel = `${fieldExpr}, count(1) as count`
  const whereParts = []
  whereParts.push(`${fieldExpr} is not null`)
  // Only apply TRIM for text columns; it errors for numeric/boolean/datetime in SoQL
  if (excludeBlanks && dataTypeName === 'text') {
    whereParts.push(`trim(${fieldExpr}) <> ''`)
  }
  const where = whereParts.length ? `&$where=${encodeURIComponent(whereParts.join(' AND '))}` : ''
  const url = `${DATA_URL}?$select=${encodeURIComponent(sel)}&$group=${encodeURIComponent(fieldExpr)}&$order=${encodeURIComponent('count DESC')}&$limit=${limit}${where}`
  return url
}

function useDatasetMetadata() {
  const [state, setState] = useState({ loading: true, error: null, columns: [] })
  useEffect(() => {
    let active = true
    fetchJson(META_URL)
      .then(meta => {
        if (!active) return
        const usable = filterCandidateColumns(meta?.columns || [])
        setState({ loading: false, error: null, columns: usable })
      })
      .catch(err => {
        if (!active) return
        setState({ loading: false, error: err.message, columns: [] })
      })
    return () => { active = false }
  }, [])
  return state
}

function formatNumber(n) {
  return new Intl.NumberFormat().format(n)
}

function App() {
  const { loading, error, columns } = useDatasetMetadata()
  const defaultField = useMemo(() => (columns.length ? chooseDefaultField(columns) : null), [columns])
  const [selectedField, setSelectedField] = useState(null)
  const [chartType, setChartType] = useState('bar') // 'bar' | 'treemap'
  const [topN, setTopN] = useState(20)
  const [excludeBlanks, setExcludeBlanks] = useState(true)
  const [isFetching, setIsFetching] = useState(false)
  const [dataPoints, setDataPoints] = useState([])
  const [fetchError, setFetchError] = useState(null)
  const chartRef = useRef(null)
  const canvasRef = useRef(null)

  useEffect(() => {
    if (defaultField && !selectedField) {
      setSelectedField(defaultField)
    }
  }, [defaultField, selectedField])

  useEffect(() => {
    if (!selectedField) return
    let active = true
    async function run() {
      setIsFetching(true)
      setFetchError(null)
      try {
        const url = buildGroupQuery(selectedField.fieldName, selectedField.dataTypeName, topN, excludeBlanks)
        const rows = await fetchJson(url)
        const labelKey = selectedField.fieldName
        const normalized = rows
          .map(r => ({
            label: String(r[labelKey] ?? '').trim() || '(blank)',
            count: Number(r.count ?? 0)
          }))
          .filter(d => d.count > 0)
        if (!active) return
        setDataPoints(normalized)
      } catch (e) {
        if (!active) return
        setFetchError(e.message)
        setDataPoints([])
      } finally {
        if (!active) return
        setIsFetching(false)
      }
    }
    run()
    return () => { active = false }
  }, [selectedField, topN, excludeBlanks])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const ChartGlobal = window.Chart
    if (!ChartGlobal) return
    if (chartRef.current) {
      try { chartRef.current.destroy() } catch {}
      chartRef.current = null
    }
    if (!dataPoints.length) return

    const labels = dataPoints.map(d => d.label)
    const counts = dataPoints.map(d => d.count)

    const palette = (n) => {
      const colors = []
      const start = [57, 97, 230]
      const end = [158, 84, 255]
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1)
        const r = Math.round(start[0] + (end[0] - start[0]) * t)
        const g = Math.round(start[1] + (end[1] - start[1]) * t)
        const b = Math.round(start[2] + (end[2] - start[2]) * t)
        colors.push(`rgba(${r}, ${g}, ${b}, 0.85)`)
      }
      return colors
    }

    const optionsBase = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${formatNumber(ctx.raw)} crashes`
          }
        },
        title: {
          display: true,
          text: `Top ${dataPoints.length} values of "${selectedField?.name || selectedField?.fieldName}"`
        }
      },
      layout: { padding: 8 }
    }

    const canTreemap = !!ChartGlobal?.registry?.getController && !!ChartGlobal.registry.getController('treemap')
    const type = chartType === 'treemap' && canTreemap ? 'treemap' : 'bar'

    try {
      if (type === 'bar') {
        chartRef.current = new ChartGlobal(el, {
          type: 'bar',
          data: {
            labels,
            datasets: [{
              label: 'Crashes',
              data: counts,
              backgroundColor: palette(dataPoints.length),
              borderColor: 'rgba(255,255,255,0.06)',
              borderWidth: 1,
            }]
          },
          options: {
            ...optionsBase,
            scales: {
              x: {
                ticks: { color: '#cbd5e1', maxRotation: 65, minRotation: 0, autoSkip: false },
                grid: { display: false }
              },
              y: {
                ticks: { color: '#cbd5e1' },
                grid: { color: 'rgba(255,255,255,0.06)' }
              }
            }
          }
        })
      } else {
        const tree = dataPoints.map(d => ({ category: d.label, value: d.count }))
        chartRef.current = new ChartGlobal(el, {
          type: 'treemap',
          data: {
            datasets: [{
              label: 'Crashes',
              tree,
              groups: ['category'],
              key: 'value',
              borderColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              spacing: 1,
              backgroundColor: (ctx) => {
                const value = ctx.raw?._data?.value ?? 0
                const max = Math.max(...counts)
                const t = max ? value / max : 0
                const r = Math.round(57 + (158 - 57) * t)
                const g = Math.round(97 + (84 - 97) * t)
                const b = Math.round(230 + (255 - 230) * t)
                return `rgba(${r}, ${g}, ${b}, 0.85)`
              },
              labels: {
                display: true,
                formatter: (ctx) => {
                  const v = ctx.raw?._data?.value ?? 0
                  const k = ctx.raw?._data?.category ?? ''
                  return `${k}\n${formatNumber(v)}`
                },
                color: '#e5e7eb',
                hoverColor: '#ffffff',
                align: 'center',
                position: 'center',
                font: { size: 12, weight: '600' },
                clipText: true
              }
            }]
          },
          options: optionsBase
        })
      }
    } catch (err) {
      setFetchError(`Chart error: ${err?.message || String(err)}`)
    }
  }, [dataPoints, chartType, selectedField])

  const totalCount = useMemo(() => dataPoints.reduce((sum, d) => sum + d.count, 0), [dataPoints])
  const rawApiLink = useMemo(() => {
    if (!selectedField) return DATA_URL
    return buildGroupQuery(selectedField.fieldName, selectedField.dataTypeName, topN, excludeBlanks)
  }, [selectedField, topN, excludeBlanks])

  function handleDownloadPng() {
    const el = canvasRef.current
    if (!el) return
    const url = el.toDataURL('image/png', 1.0)
    const a = document.createElement('a')
    const fieldName = selectedField?.name || selectedField?.fieldName || 'chart'
    a.download = `drivers-${fieldName}-${chartType}.png`
    a.href = url
    a.click()
  }

  return (
    <div>
      <div className="app-header">
        <div className="title">Montgomery County Crash Drivers Explorer</div>
        <div className="kpi">
          <span className="muted">Dataset</span>
          <strong>{DATASET_ID}</strong>
        </div>
      </div>
      <p className="subtitle">
        Explore drivers involved in reported traffic collisions on county and local roadways.
        Choose a field and visualize the most frequent values. Data updates weekly.
      </p>

      <div className="panel controls">
        <div className="control sm-6">
          <label htmlFor="field">Field</label>
          <select
            id="field"
            value={selectedField?.fieldName || ''}
            disabled={loading || !!error}
            onChange={e => setSelectedField(columns.find(c => c.fieldName === e.target.value))}
          >
            {loading && <option>Loading fields…</option>}
            {error && <option>Failed to load fields</option>}
            {!loading && !error && columns.map(col => (
              <option key={col.fieldName} value={col.fieldName}>
                {col.name} ({col.dataTypeName})
              </option>
            ))}
          </select>
        </div>

        <div className="control sm-3">
          <label htmlFor="chart">Chart type</label>
          <select id="chart" value={chartType} onChange={e => setChartType(e.target.value)}>
            <option value="bar">Bar</option>
            <option value="treemap">Treemap</option>
          </select>
        </div>

        <div className="control sm-3">
          <label htmlFor="topn">Top {topN}</label>
          <input
            id="topn"
            type="range"
            min={5}
            max={50}
            step={1}
            value={topN}
            onChange={e => setTopN(Number(e.target.value))}
          />
        </div>

        <div className="control sm-6 row">
          <label style={{ margin: 0 }}>
            <input
              type="checkbox"
              checked={excludeBlanks}
              onChange={e => setExcludeBlanks(e.target.checked)}
              style={{ marginRight: '0.5rem' }}
            />
            Exclude blanks/unknown
          </label>
          <div className="spacer" />
          <button onClick={handleDownloadPng}>Download PNG</button>
        </div>
      </div>

      <div className="panel chart-card">
        <div className="row" style={{ marginBottom: '0.5rem' }}>
          <div className="muted">
            {isFetching ? 'Loading…' : fetchError ? `Error: ${fetchError}` : `Showing ${dataPoints.length} categories • ${formatNumber(totalCount)} total crashes`}
          </div>
          <div className="spacer" />
          <a href={rawApiLink} target="_blank" rel="noreferrer" className="muted">Open raw API</a>
        </div>
        <div className="canvas-wrap">
          <canvas ref={canvasRef} />
        </div>
      </div>

      <div className="footer">
        Source:
        {' '}
        <a href="https://catalog.data.gov/dataset/crash-reporting-drivers-data" target="_blank" rel="noreferrer">
          Crash Reporting – Drivers Data (Data.gov)
        </a>
        {' · '}
        <a href={`https://data.montgomerycountymd.gov/d/${DATASET_ID}`} target="_blank" rel="noreferrer">
          Montgomery County Open Data
        </a>
      </div>
    </div>
  )
}

export default App
