// Temporary concert seating, in metres. Keep the original three section IDs
// first so saved tickets retain their seat numbers and availability.
const banks = [
  { id: '', label: '', start: -8.1, rows: 9, middle: 16, wings: 14 },
  { id: 'lawn-', label: 'Lawn ', start: 2.3, rows: 10, middle: 20, wings: 18 },
  { id: 'rear-', label: 'Rear ', start: 13.1, rows: 10, middle: 22, wings: 22 },
]
export const spacing = 0.56
export const riverSections = banks.flatMap((bank, level) =>
  ['Left', 'Centre', 'Right'].map((name, column) => ({
    id: bank.id + name.toLowerCase(),
    label: bank.label + name,
    level,
    column,
    rows: bank.rows,
    width: column === 1 ? bank.middle : bank.wings,
    x: (column - 1) * ((bank.middle + bank.wings) * spacing / 2 + 1.6),
    z: bank.start,
  })),
)
export const sections = new Map(riverSections.map(section => [section.id, section]))
export const riverSeatCount = riverSections.reduce((sum, section) => sum + section.rows * section.width, 0)

export function riverRowWidth(stand: string) {
  return sections.get(stand)!.width
}
