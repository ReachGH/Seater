import { Armchair } from 'lucide-react'

export default function SiteHeader() {
  return (
    <header className="seater-header">
      <div className="site-width masthead">
        <a className="wordmark" href="/"><span><Armchair aria-hidden="true" /></span>Seater</a>
        <span className="demo-label">Booking demo</span>
      </div>
    </header>
  )
}
