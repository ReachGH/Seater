export const firstEventId = 'cambodia-thailand'

export const events = [
  {
    id: firstEventId,
    name: 'Cambodia vs Thailand',
    category: 'Football',
    date: 'Sat 16 Jan 2027',
    time: '7:00 pm',
    venue: 'stadium',
    place: 'Morodok Techo National Stadium',
    city: 'Phnom Penh',
    currency: 'USD',
    from: 12,
    cover: '/stadium-exterior.webp',
    defaultSection: 'b1',
    seed: 0,
  },
  {
    id: 'late-night-live',
    name: 'Late Night Live',
    category: 'Live music',
    date: 'Sat 6 Feb 2027',
    time: '8:00 pm',
    venue: 'riverstage',
    place: 'Riverstage',
    city: 'Brisbane',
    currency: 'AUD',
    from: 38,
    cover: '/riverstage.webp',
    defaultSection: 'centre',
    seed: 5,
  },
  {
    id: 'phnom-penh-derby',
    name: 'Phnom Penh Derby',
    category: 'Football',
    date: 'Sat 30 Jan 2027',
    time: '7:00 pm',
    venue: 'stadium',
    place: 'Morodok Techo National Stadium',
    city: 'Phnom Penh',
    currency: 'USD',
    from: 12,
    cover: '/stadium-pitch.webp',
    defaultSection: 'b1',
    seed: 3,
  },
] as const

export type SeaterEvent = (typeof events)[number]

export function eventPath(event: SeaterEvent) {
  return '/events/' + event.id
}

export function money(event: SeaterEvent, amount: number) {
  return event.currency + ' $' + amount
}
