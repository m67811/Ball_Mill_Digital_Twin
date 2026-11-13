import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import signalGuide from '../../docs/signal-designations.md?raw'
import connectionGuide from '../../docs/net-to-plcsim.md?raw'
import plcGuide from '../../docs/plc-connection.md?raw'

type ReferenceTab = 'signals' | 'connection' | 'plc'

const documents: Record<ReferenceTab, string> = {
  signals: signalGuide,
  connection: connectionGuide,
  plc: plcGuide,
}

export function ReferencePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<ReferenceTab>('signals')
  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (contentRef.current) contentRef.current.scrollTop = 0 }, [tab])
  useEffect(() => { if (open) contentRef.current?.focus() }, [open])
  function close() {
    onClose()
    document.getElementById('reference-toggle')?.focus()
  }

  return <aside id="reference-panel" className="assembly-tools reference-panel" aria-label="Справка" hidden={!open}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }}>
    <header className="signal-panel-head"><div><span className="panel-kicker">ДОКУМЕНТАЦИЯ ПРОЕКТА</span><h2>Справка</h2></div>
      <button type="button" className="signal-close" aria-label="Закрыть справку" onClick={close}>×</button></header>
    <nav className="reference-tabs" aria-label="Разделы справки">
      <button type="button" aria-pressed={tab === 'signals'} onClick={() => setTab('signals')}>Обозначения</button>
      <button type="button" aria-pressed={tab === 'connection'} onClick={() => setTab('connection')}>Подключение ПЛК</button>
      <button type="button" aria-pressed={tab === 'plc'} onClick={() => setTab('plc')}>Обмен с ПЛК</button>
    </nav>
    <div className="panel-content reference-content" ref={contentRef} tabIndex={0}>
      <Markdown remarkPlugins={[remarkGfm]} components={{
        table: ({ children }) => <div className="reference-table"><table>{children}</table></div>,
        a: ({ href, children }) => href === 'net-to-plcsim.md'
          ? <button type="button" className="reference-link" onClick={() => setTab('connection')}>{children}</button>
          : href?.startsWith('https://') || href?.startsWith('http://')
            ? <a href={href} target="_blank" rel="noreferrer">{children}</a>
            : <span className="reference-file">{children}</span>,
      }}>{documents[tab]}</Markdown>
    </div>
  </aside>
}
