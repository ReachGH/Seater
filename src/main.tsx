import { createRoot } from 'react-dom/client'
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react'
import '@fontsource-variable/manrope'
import { eventPath, events, money, stadiumEvent } from './catalog'
import { loadScene } from './loadScene'
import SiteHeader from './SiteHeader'
import './seater.css'

function Events() {
  return (
    <div className="seater">
      <SiteHeader />
      <main className="site-width events-page">
        <div className="events-heading">
          <h1>Find your seat.</h1>
          <p>Choose your seats and preview the view in 3D before you book.</p>
        </div>
        <section aria-label="Demo events" className="event-grid">
          {events.map((event) => (
            <article key={event.id} className="event-card">
              <div className="event-image">
                <img src={event.cover} alt="" width="640" height="400" />
              </div>
              <div className="event-details">
                <p className="event-category">{event.category}</p>
                <h2>{event.name}</h2>
                <p><CalendarDays aria-hidden="true" color="#3523bd"/> {event.date}, {event.time}</p>
                <p><MapPin aria-hidden="true" color="#3523bd" /> {event.place}, {event.city}</p>
                <div className="event-card-footer">
                  <div><small>From</small><strong>{money(event, event.from)}</strong></div>
                  <a className="seater-primary" href={eventPath(event)} aria-label={'Choose seats for ' + event.name}>
                    Choose seats <ArrowRight aria-hidden="true" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>
    </div>
  )
}

async function loadPage() {
  const path = location.pathname.replace(/\/$/, '')
  if (path === '/viewer') {
    const { default: StadiumViewer } = await import('./StadiumViewer')
    return <StadiumViewer />
  }
  if (!path) return <Events />
  const event = path === '/stadium' ? stadiumEvent : events.find((event) => eventPath(event) === path)
  if (event) {
    if (path === '/stadium') history.replaceState(null, '', eventPath(event) + location.search)
    const page = import('./EventPage')
    const scene = loadScene()
    const { default: EventPage } = await page
    return <EventPage event={event} scene={scene} />
  }
  return (
    <div className="seater">
      <SiteHeader />
      <main className="site-width events-page">
        <h1>Event unavailable</h1>
        <a className="seater-link" href="/">Browse events</a>
      </main>
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<div className="seater route-loading" role="status">Loading Seater…</div>)
loadPage().then(page => root.render(page), error => {
  console.error(error)
  root.render(<div className="seater route-loading" role="alert">
    <p>Couldn’t load this page. <a href={location.href}>Try again</a></p>
  </div>)
})
