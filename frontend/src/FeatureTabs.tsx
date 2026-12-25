import type { ReactNode } from 'react'
import './FeatureTabs.css'

const iconPaths: Record<string, string> = {
  products: 'M3 4h2l2 11h12l2-8H6M9 20h.01M18 20h.01',
  outputs: 'M3 21V8l6 3V6l6 4V3h4l2 18ZM7 17h1m3 0h1m3 0h1',
  documents: 'M5 3h10l4 4v14H5ZM14 3v5h5M8 12h8m-8 4h8',
  inventory: 'M3 7 12 3l9 4v10l-9 4-9-4Zm0 0 9 4 9-4m-9 4v10',
  catalog: 'M3 5h7l2 2h9v13H3Z',
  create: 'M4 6h16v15H4ZM8 3v5m8-5v5M4 10h16m-8 3v5m-2-3h4',
  orders: 'M8 5H5v16h14V5h-3M9 3h6v4H9Zm-1 9h8m-8 4h8',
  publication: 'M4 20h16M12 16V3m-5 5 5-5 5 5',
  pending: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  complete: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
  revenue: 'M3 3v18h18M7 16v-4m5 4V9m5 7V5',
  deposits: 'M3 6h18v12H3Zm12 6h3M6 9h3m-3 6h3',
  list: 'M10 6h11m-11 6h11m-11 6h11M4 6h1m-1 6h1m-1 6h1',
  departments: 'M9 3h6v5H9Zm-6 13h6v5H3Zm12 0h6v5h-6Zm-3-8v4m-6 4v-4h12v4',
  'job-titles': 'M8 8V4h8v4M3 8h18v12H3Zm0 6h18m-11 0v2h4v-2',
  types: 'M3 4h8v7H3Zm10 0h8v7h-8ZM3 13h8v7H3Zm10 0h8v7h-8Z',
  floors: 'm3 8 9-5 9 5-9 5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  rooms: 'M3 19V7m18 12v-5H3m3 0V9h5v5m0-2h7a3 3 0 0 1 3 3',
  groups: 'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5v2',
}

function TabIcon({ name }: { name: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name] ?? iconPaths.catalog}/></svg>
}

export default function FeatureTabs<T extends string>({ label, tabs, current, onChange, disabled, extra }: {
  label: string
  tabs: readonly (readonly [T, string])[]
  current: NoInfer<T>
  onChange: (value: T) => void
  disabled?: boolean
  extra?: ReactNode
}) {
  return <nav className="feature-tabs" aria-label={label}>
    <div className="feature-tabs-items">
      {tabs.map(([id, name]) => <button key={id} type="button" aria-current={current === id ? 'page' : undefined}
        disabled={disabled} onClick={() => onChange(id)}><TabIcon name={id}/>{name}</button>)}
    </div>
    {extra && <div className="feature-tabs-extra"><TabIcon name="catalog"/>{extra}</div>}
  </nav>
}
