import type { ReactNode } from 'react'

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <div className="spinner" />
      {label}
    </div>
  )
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null
  return <div className="error">{error instanceof Error ? error.message : String(error)}</div>
}

export function Stat({ label, value, sub, hero }: { label: string; value: ReactNode; sub?: ReactNode; hero?: boolean }) {
  return (
    <div className={`card stat${hero ? ' hero' : ''}`}>
      <span className="label">{label}</span>
      <span className="value">{value}</span>
      {sub && <span className="sub">{sub}</span>}
    </div>
  )
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="no-print">{actions}</div>}
    </div>
  )
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <span className="info" tabIndex={0} role="note" aria-label="More info">
      ?<span className="tip">{children}</span>
    </span>
  )
}

export function StepBanner({ step, title, children, next }: { step: number; title: string; children: ReactNode; next?: { href: string; label: string } }) {
  return (
    <div className="stepbanner no-print">
      <span className="stepnum">{step}</span>
      <div style={{ flex: 1 }}>
        <strong>{title}</strong>
        <p>{children}</p>
      </div>
      {next && (
        <a className="btn" href={next.href}>
          {next.label} →
        </a>
      )}
    </div>
  )
}
