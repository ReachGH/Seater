import { useRef, useState } from 'react'
import { rowCount, rows, span } from './stadiumLayout'
import { venues } from './venues'
import { riverSections } from './riverSections'
import type { SeaterEvent } from './catalog'

function point(angle: number, depth: number) {
  return [-(91 + depth) * Math.cos(angle), -(45 + depth) * Math.sin(angle)]
}

export const tierNames = ['Lower', 'Middle', 'Upper']
const bands = [[0, 17], [18, 34], [35, 53]]

function stadiumBlock(index: number, tier: number) {
  const start = (index - 0.5) * span + 0.012
  const end = (index + 0.5) * span - 0.012
  const [inner, outer] = bands[tier]
  return `M${point(start, inner)} A${91 + inner} ${45 + inner} 0 0 1 ${point(end, inner)} L${point(end, outer)} A${91 + outer} ${45 + outer} 0 0 0 ${point(start, outer)}Z`
}

export default function SectionMap({ venue, section, tier, ticketSection, ticketTier, choose }: {
  venue: SeaterEvent['venue']
  section: string
  tier: number
  ticketSection: string | undefined
  ticketTier: number
  choose: (id: string, tier: number) => void
}) {
  const stadium = venue === 'stadium'
  const map = useRef<SVGSVGElement | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const sections = venues[venue].sections
  const blocks = sections.flatMap((item, index) => {
    const levels = stadium ? (rowCount(item.id) === rows.length ? [0, 1, 2] : [0, 1]) : [0]
    return levels.map((level) => ({ ...item, index, level, key: item.id + level }))
  })
  return (
    <svg className="section-map" ref={map} role="group" aria-label="Venue section map"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null) }}
      viewBox={stadium ? '-151 -103 302 206' : '0 0 260 155'}>
      {stadium ? (
        <g aria-hidden="true">
          <rect className="plan-track" x="-86" y="-40" width="172" height="80" rx="40" />
          <rect className="plan-field" x="-55" y="-29" width="110" height="58" rx="3" />
          <path className="pitch-lines" d="M0 -29V29 M-55 -13H-40V13H-55 M55 -13H40V13H55" />
          <circle className="pitch-lines" r="9" />
        </g>
      ) : (
        <g aria-hidden="true">
          <path className="plan-track" d="M67 4H193V22Q130 32 67 22Z" />
          <text x="130" y="19" className="plan-stage">Stage</text>
        </g>
      )}
      {blocks.map(({ id, label, index, level, key }) => {
        const [inner, outer] = bands[level]
        const bank = stadium ? level : riverSections[index].level
        const blockWidth = 68 + bank * 6
        const [x, y] = stadium ? point(index * span, (inner + outer) / 2)
          : [130 + (riverSections[index].column - 1) * (blockWidth + 5), 51 + bank * 40]
        const active = section === id && tier === level
        const hasTickets = ticketSection === id && ticketTier === level
        const name = 'Section ' + label + (level ? ', ' + tierNames[level].toLowerCase() + ' tier' : '')
        return (
          <g key={key} className="map-section" data-tier={bank} role="button"
            tabIndex={(focused ?? section + tier) === key ? 0 : -1} aria-label={name}
            data-has-tickets={hasTickets || undefined}
            aria-description={hasTickets ? 'Contains your selected seats' : undefined}
            aria-pressed={active} onFocus={() => setFocused(key)}
            onClick={() => choose(id, level)} onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                choose(id, level)
                return
              }
              const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
              const levelStep = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
              if (!step && !levelStep) return
              event.preventDefault()
              const peers = blocks.filter((block) => block.level === level)
              const current = peers.findIndex((block) => block.key === key)
              const destination = levelStep ? blocks.find((block) => block.id === id && block.level === level + levelStep)
                : peers[(current + step + peers.length) % peers.length]
              const target = stadium ? blocks.findIndex((block) => block.key === destination?.key)
                : (index + step - levelStep * 3 + blocks.length) % blocks.length
              map.current?.querySelectorAll<SVGGElement>('.map-section')[target]?.focus()
            }}>
            <title>{stadium ? label + ' · ' + tierNames[level] : name}{hasTickets && ' · Your seats'}</title>
            {stadium ? <path d={stadiumBlock(index, level)} /> :
              <rect x={x - blockWidth / 2} y={y - 17} width={blockWidth} height="34" rx="5" />}
            <text x={x} y={y} dy=".35em">{label}</text>
          </g>
        )
      })}
    </svg>
  )
}
