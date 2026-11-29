/** A made-up Timeline export for the guest demo, in the Google Takeout "Semantic Location History" shape. */

const year = new Date().getFullYear()
const pad = (n: number) => String(n).padStart(2, '0')
const dayFromToday = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

interface Stop {
  name: string
  address: string
  lat: number
  lng: number
  type?: string
}

function visit(day: string, from: string, to: string, tz: string, s: Stop) {
  return {
    placeVisit: {
      location: {
        latitudeE7: Math.round(s.lat * 1e7),
        longitudeE7: Math.round(s.lng * 1e7),
        name: s.name,
        address: s.address,
        semanticType: s.type,
      },
      duration: { startTimestamp: `${day}T${from}:00${tz}`, endTimestamp: `${day}T${to}:00${tz}` },
    },
  }
}

export function sampleTimeline() {
  const home: Stop = { name: 'Home', address: '1200 Example Ave, Seattle, WA 98101, USA', lat: 47.6145, lng: -122.3205, type: 'TYPE_HOME' }
  const work: Stop = { name: 'Work', address: '400 Sample St, Seattle, WA 98104, USA', lat: 47.6036, lng: -122.3331, type: 'TYPE_WORK' }
  const grocer: Stop = { name: 'Corner Grocery', address: '1300 Example Ave, Seattle, WA 98101, USA', lat: 47.6152, lng: -122.3188 }
  const objs: unknown[] = []

  // Everyday life at home for the last ~2 years, so "trips we spotted" has something to compare against.
  const away = (day: string) => (day >= `${year - 1}-05-07` && day <= `${year - 1}-05-19`) || (day >= dayFromToday(-45) && day <= dayFromToday(-41))
  for (let d = -720; d <= -1; d += 3) {
    const day = dayFromToday(d)
    if (away(day)) continue
    const tz = '-08:00'
    objs.push(visit(day, '00:00', '08:10', tz, home))
    if (d % 2) objs.push(visit(day, '09:00', '17:30', tz, work))
    else objs.push(visit(day, '11:00', '11:40', tz, grocer))
    objs.push(visit(day, '18:30', '23:59', tz, home))
  }

  // Lisbon and Porto (the demo's past trip): some places already on it, some new.
  const pt = '+01:00'
  const lisbon = (street: string) => `${street}, Lisboa, Portugal`
  const porto = (street: string) => `${street}, Porto, Portugal`
  const trip1: [number, string, string, Stop][] = [
    [8, '15:00', '23:59', { name: 'Alfama Rooftop Flat', address: lisbon('Rua Exemplo 12'), lat: 38.7118, lng: -9.1302 }],
    [9, '10:00', '11:30', { name: 'Belém Tower', address: lisbon('Avenida Exemplo'), lat: 38.6916, lng: -9.216 }],
    [9, '12:00', '12:45', { name: 'Corner Pastry Bar', address: lisbon('Rua de Amostra 84'), lat: 38.6975, lng: -9.2033 }],
    [9, '19:30', '21:30', { name: 'Riverside Fish Grill', address: lisbon('Cais Exemplo 3'), lat: 38.7067, lng: -9.1455 }],
    [10, '09:30', '10:10', { name: 'Corner Pastry Bar', address: lisbon('Rua de Amostra 84'), lat: 38.6975, lng: -9.2033 }],
    [10, '11:00', '13:00', { name: 'Castle Hill Lookout', address: lisbon('Largo Exemplo'), lat: 38.7139, lng: -9.1334 }],
    [11, '14:00', '16:30', { name: 'Tile Museum', address: lisbon('Rua Modelo 4'), lat: 38.7247, lng: -9.1135 }],
    [12, '10:00', '10:25', { name: 'Station Café', address: lisbon('Estação Exemplo'), lat: 38.7139, lng: -9.1225 }],
    [14, '16:00', '23:59', { name: 'Ribeira Guesthouse', address: porto('Rua da Amostra 7'), lat: 41.1408, lng: -8.6131 }],
    [15, '09:00', '10:30', { name: 'Livraria Lello', address: porto('Rua Exemplo 144'), lat: 41.1468, lng: -8.6148 }],
    [15, '15:00', '17:00', { name: 'Port Cellar Tasting', address: 'Avenida Exemplo 10, Vila Nova de Gaia, Portugal', lat: 41.1373, lng: -8.6144 }],
    [16, '13:00', '14:15', { name: 'Tasca do Rio', address: porto('Cais Modelo 2'), lat: 41.1405, lng: -8.6129 }],
  ]
  for (const [d, a, b, s] of trip1) objs.push(visit(`${year - 1}-05-${pad(d)}`, a, b, pt, s))

  // A trip that isn't in Journeys yet: a desert weekend about six weeks ago.
  const nm = '-07:00'
  const sf = (street: string) => `${street}, Santa Fe, NM 87501, USA`
  const trip2: [number, string, string, Stop][] = [
    [0, '16:00', '23:59', { name: 'Adobe Courtyard Inn', address: sf('100 Sample Rd'), lat: 35.6852, lng: -105.9378 }],
    [0, '19:00', '20:45', { name: 'Green Chile Kitchen', address: sf('22 Example St'), lat: 35.6869, lng: -105.9392 }],
    [1, '09:00', '09:30', { name: 'Plaza Coffee Cart', address: sf('1 Plaza Way'), lat: 35.6873, lng: -105.9384 }],
    [1, '10:00', '12:30', { name: 'Canyon Road galleries', address: sf('Canyon Rd'), lat: 35.6815, lng: -105.9268 }],
    [1, '14:00', '17:00', { name: 'Hillside Hot Springs', address: 'Sample Hwy, Ojo Caliente, NM 87549, USA', lat: 36.3049, lng: -106.0533 }],
    [2, '07:30', '11:00', { name: 'Mesa Rim Trail', address: 'Trailhead Rd, Santa Fe, NM 87505, USA', lat: 35.7928, lng: -105.8045 }],
    [2, '12:30', '12:50', { name: 'Gas & Go', address: sf('900 Example Hwy'), lat: 35.6648, lng: -105.9644 }],
    [2, '18:30', '20:30', { name: 'Turquoise Taqueria', address: sf('48 Sample Ave'), lat: 35.6889, lng: -105.9457 }],
  ]
  for (const [d, a, b, s] of trip2) objs.push(visit(dayFromToday(-44 + d), a, b, nm, s))

  return { timelineObjects: objs }
}
