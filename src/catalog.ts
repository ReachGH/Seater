export const stadiumEvent = {
  id: 'phnom-penh-derby',
  name: 'Phnom Penh Derby',
  category: 'Football',
  date: 'Sat 30 Jan 2027',
  time: '1:00 pm',
  venue: 'stadium',
  place: 'Morodok Techo National Stadium',
  city: 'Phnom Penh',
  currency: 'USD',
  from: 12,
  cover: '/stadium-pitch.webp',
  defaultSection: 'b1',
  seed: 3,
} as const

export const events = [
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
  stadiumEvent,
  {
    id: 'griffith-university-graduation',
    name: 'Griffith University Graduation',
    category: 'Graduation · Demo guest tickets',
    date: 'Tue 20 Jul 2027',
    time: '10:00 am',
    venue: 'gccec',
    place: 'Gold Coast Convention and Exhibition Centre',
    city: 'Broadbeach',
    currency: 'AUD',
    from: 25,
    cover: '/griffith-graduation.jpg',
    defaultSection: '23',
    seed: 11,
  },
] as const

export type SeaterEvent = (typeof events)[number]

export function isNightEvent({ time }: { time: string }) {
  const start = /^(\d{1,2}):[0-5]\d\s*(am|pm)$/i.exec(time)
  if (!start) return false
  const hour = Number(start[1]) % 12 + (start[2].toLowerCase() === 'pm' ? 12 : 0)
  return hour < 6 || hour >= 18
}

export function eventPath(event: SeaterEvent) {
  return '/events/' + event.id
}

export function money(event: SeaterEvent, amount: number) {
  return event.currency + ' $' + amount
}
