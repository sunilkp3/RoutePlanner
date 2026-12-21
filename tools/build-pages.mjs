// Builds the static guide, line, route and policy pages from the station,
// adjacency and timetable data in script.js, so the pages always agree with
// the route finder. Run: node tools/build-pages.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'script.js'), 'utf8');

// Pull a top-level `const NAME = ...;` or `function name(...) {...}` out of
// script.js by brace matching; the rest of the file needs a browser.
function extract(name) {
  const start = source.search(new RegExp(`^(const ${name} =|function ${name}\\()`, 'm'));
  if (start < 0) throw new Error(`${name} not found in script.js`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`${name} is not closed`);
}

const names = ['STATIONS', 'ADJACENCY', 'STATION_ALIASES', 'BMRC_TIMETABLES', 'DIRECTION_ORIGIN_TERMINALS', 'getDistanceInKm', 'getLineForSegment', 'getPlatformDetails', 'findShortestPath', 'getDayDepartures'];
const { STATIONS, ADJACENCY, STATION_ALIASES, BMRC_TIMETABLES, DIRECTION_ORIGIN_TERMINALS, getDistanceInKm, getLineForSegment, getPlatformDetails, findShortestPath, getDayDepartures } =
  new Function(`${names.map(extract).join('\n')}\nreturn { ${names.join(', ')} };`)();

const SITE = 'https://blrmetro.com';
const BUILT = '2026-10-24';
const PUB = 'ca-pub-8297989248391546';
const MAJESTIC = 'Nadaprabhu Kempegowda (Majestic)';
const RV_ROAD = 'Rashtreeya Vidyalaya Road';

const LINES = {
  'Purple Line': { slug: 'purple-line', from: 'Challaghatta', to: 'Whitefield (Kadugodi)', keys: ['toWhitefield', 'toChallaghatta'], cls: 'purple' },
  'Green Line': { slug: 'green-line', from: 'Madavara', to: 'Silk Institute', keys: ['toSilkInstitute', 'toMadavara'], cls: 'green' },
  'Yellow Line': { slug: 'yellow-line', from: RV_ROAD, to: 'Delta electronics Bommasandra', keys: ['toBommasandra', 'toRvRoad'], cls: 'yellow' }
};
const DAYS = [['monday', 'Monday'], ['weekday', 'Tuesday to Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday']];
// BMRCL distance slabs from the February 2025 fare revision.
const FARE_SLABS = [[2, 10], [4, 20], [6, 30], [8, 40], [10, 50], [15, 60], [20, 70], [25, 80], [Infinity, 90]];

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clock = mins => {
  const m = Math.round(mins) % 1440;
  const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  return `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
};
const lineOf = (a, b) => getPlatformDetails(a, b).line;
const fareFor = km => FARE_SLABS.find(([max]) => km <= max)[1];
const pathKm = path => path.slice(1).reduce((km, s, i) => km + getDistanceInKm(STATIONS[path[i]].lat, STATIONS[path[i]].lng, STATIONS[s].lat, STATIONS[s].lng), 0);
const lineStations = line => findShortestPath(LINES[line].from, LINES[line].to);
const UNDERGROUND = new Set(JSON.parse(source.match(/const UNDERGROUND_STATIONS = new Set\((\[[\s\S]*?\])\)/)[1]));
const STATION_UPDATED = '2026-12-05';
const stationSlug = name => `${name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-metro-station.html`;
const stationLink = name => `<a href="${stationSlug(name)}">${esc(name)}</a>`;
// Lines that stop at a station, from the lines of its track links.
const linesAt = name => [...new Set((ADJACENCY[name] || []).map(n => getLineForSegment(name, n)))].sort();
const LINE_PAGE = { 'Purple Line': 'purple-line.html', 'Green Line': 'green-line.html', 'Yellow Line': 'yellow-line.html', 'Pink Line': 'pink-line.html' };
const LINE_CLS = { 'Purple Line': 'purple', 'Green Line': 'green', 'Yellow Line': 'yellow', 'Pink Line': 'pink' };

// Split a station path into legs that each stay on one line.
function legs(path) {
  const out = [];
  for (let i = 0; i < path.length - 1; i++) {
    const line = lineOf(path[i], path[i + 1]);
    const last = out[out.length - 1];
    if (last && last.line === line) last.stations.push(path[i + 1]);
    else out.push({ line, board: getPlatformDetails(path[i], path[i + 1]), stations: [path[i], path[i + 1]] });
  }
  return out;
}

function serviceSummary(line, key, day) {
  const bands = BMRC_TIMETABLES[line][day][key];
  return {
    first: bands[0][0],
    last: bands[bands.length - 1][1],
    best: Math.min(...bands.map(b => b[2])),
    worst: Math.max(...bands.map(b => b[2])),
    bands
  };
}

const NAV = [['index.html', 'Route Finder'], ['namma-metro-stations.html', 'Stations'], ['guides.html', 'Guides'], ['namma-metro-timings.html', 'Timings'], ['namma-metro-fares-tickets.html', 'Fares & Tickets'], ['about.html', 'About']];

function page({ file, title, description, h1, lede, body, type = 'article', schema = [], updated = BUILT, robots = 'index, follow' }) {
  const url = `${SITE}/${file === 'index.html' ? '' : file}`;
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: h1, item: url }] };
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@graph': [crumbs, ...schema] });
  return `<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="${robots}" />
  <meta name="google-adsense-account" content="${PUB}" />
  <link rel="canonical" href="${url}" />
  <meta property="og:type" content="${type}" />
  <meta property="og:site_name" content="Namma Metro Navigator" />
  <meta property="og:url" content="${url}" />
  <meta property="og:title" content="${esc(h1)}" />
  <meta property="og:description" content="${esc(description)}" />
  <link rel="icon" href="favicon.png" type="image/png" />
  <link rel="manifest" href="manifest.json" />
  <link rel="apple-touch-icon" href="icon-192.png" />
  <meta name="theme-color" content="#05070b" />
  <link rel="stylesheet" href="content.css" />
  <script type="application/ld+json">${ld}</script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-EG4V1NRZXD"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-EG4V1NRZXD');gtag('config','G-P87TF8NWY2');</script>
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${PUB}" crossorigin="anonymous"></script>
</head>
<body>
<header class="site-header">
  <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true">M</span>Namma Metro Navigator</a>
  <nav aria-label="Main">${NAV.map(([href, label]) => `<a href="${href}"${href === file ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
</header>
<main>
  <article>
    <h1>${esc(h1)}</h1>
    ${lede ? `<p class="lede">${lede}</p>` : ''}
    <p class="updated">Updated ${updated} · Independent guide, not an official BMRCL page</p>
${body}
  </article>
</main>
<footer class="site-footer">
  <nav aria-label="Site information"><a href="about.html">About</a><a href="contact.html">Contact</a><a href="privacy.html">Privacy Policy</a><a href="terms.html">Terms &amp; Disclaimer</a><a href="guides.html">All guides</a></nav>
  <p>Timetables, fares and platforms are estimates for planning. For official information visit <a href="https://www.bmrc.co.in/" target="_blank" rel="noopener noreferrer">bmrc.co.in</a>.</p>
  <p>&copy; 2026 Namma Metro Navigator</p>
</footer>
<script>if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));</script>
</body>
</html>
`;
}

const lineBadge = line => `<span class="badge ${LINES[line].cls}">${line}</span>`;
const stationList = stations => `<ol class="stops">${stations.map(s => `<li>${stationLink(s)}${linesAt(s).length > 1 ? ' <span class="tag">Interchange</span>' : ''}</li>`).join('')}</ol>`;
const faq = items => ({ '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a.replace(/<[^>]+>/g, '') } })) });
const faqHtml = items => `<section><h2>Frequently asked questions</h2>${items.map(([q, a]) => `<h3>${esc(q)}</h3><p>${a}</p>`).join('')}</section>`;

// ---------- Data tables shared by the line, route, timings and fares pages ----------
// Station times are the BMRCL end-of-line timetable plus 2 minutes a stop, as in the route finder.
const lineKeys = line => Object.keys(BMRC_TIMETABLES[line].weekday);
const destOf = (line, key) => DIRECTION_ORIGIN_TERMINALS[lineKeys(line).find(k => k !== key)];
const lineOrder = line => findShortestPath(DIRECTION_ORIGIN_TERMINALS[lineKeys(line)[0]], destOf(line, lineKeys(line)[0]));
const keyForDirection = (line, direction) => lineKeys(line).find(k => direction.includes(destOf(line, k)));
function stationDeps(name, line, key, day) {
  const travel = (findShortestPath(DIRECTION_ORIGIN_TERMINALS[key], name).length - 1) * 2;
  const deps = getDayDepartures(BMRC_TIMETABLES[line][day][key], travel);
  return { first: Math.min(...deps), last: Math.max(...deps), count: deps.length };
}
const shortStation = s => s === MAJESTIC ? 'Majestic' : s === RV_ROAD ? 'RV Road' : s;

// Every station on a line with the first and last train in both directions on one day.
function stationTimesTable(line, day = 'weekday') {
  const order = lineOrder(line);
  const keys = lineKeys(line);
  const cell = (s, k) => s === destOf(line, k) ? '<td>—</td>' : (({ first, last }) => `<td>${clock(first)} – ${clock(last)}</td>`)(stationDeps(s, line, k, day));
  return `<div class="table-wrap"><table><thead><tr><th>Station</th>${keys.map(k => `<th>Towards ${esc(shortStation(destOf(line, k)))}</th>`).join('')}</tr></thead><tbody>${order.map(s => `<tr><td>${stationLink(s)}</td>${keys.map(k => cell(s, k)).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// Stops, distance and fare from each end of a line to every station on it.
function lineFareTable(line) {
  const order = lineOrder(line);
  const a = order[0], b = order[order.length - 1];
  const row = s => {
    const pa = findShortestPath(a, s), pb = findShortestPath(b, s);
    return `<tr><td>${stationLink(s)}</td><td>${pa.length - 1}</td><td>${s === a ? '—' : `₹${fareFor(pathKm(pa))}`}</td><td>${pb.length - 1}</td><td>${s === b ? '—' : `₹${fareFor(pathKm(pb))}`}</td></tr>`;
  };
  return `<div class="table-wrap"><table><thead><tr><th>Station</th><th>Stops from ${esc(shortStation(a))}</th><th>Fare</th><th>Stops from ${esc(shortStation(b))}</th><th>Fare</th></tr></thead><tbody>${order.map(row).join('')}</tbody></table></div>`;
}

// Every frequency band for every day, both directions.
function allBands(line) {
  return lineKeys(line).map(key => `<h3>Towards ${esc(destOf(line, key))}</h3><div class="table-wrap"><table><thead><tr><th>Day</th><th>From the end of the line</th></tr></thead><tbody>${DAYS.map(([day, label]) => `<tr><td>${label}</td><td>${BMRC_TIMETABLES[line][day][key].map(([s, e, f]) => `${clock(s)}–${clock(e)}: every ${f} min`).join('<br>')}</td></tr>`).join('')}</tbody></table></div>`).join('');
}

// How many trains leave the end of each line on each day.
function trainCounts(line) {
  return `<div class="table-wrap"><table><thead><tr><th>Day</th>${lineKeys(line).map(k => `<th>Trains towards ${esc(shortStation(destOf(line, k)))}</th>`).join('')}</tr></thead><tbody>${DAYS.map(([day, label]) => `<tr><td>${label}</td>${lineKeys(line).map(k => `<td>${getDayDepartures(BMRC_TIMETABLES[line][day][k], 0).length}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// Fare grid between busy stations.
const FARE_HUBS = [MAJESTIC, 'MG Road', 'Indiranagar', 'Whitefield (Kadugodi)', 'Yeshwanthpur', 'Jayanagar', 'Silk Institute', 'Central Silk Board', 'Electronic City', 'Kengeri'];
function fareGrid() {
  return `<div class="table-wrap"><table><thead><tr><th>From \\ To</th>${FARE_HUBS.map(h => `<th>${esc(shortStation(h))}</th>`).join('')}</tr></thead><tbody>${FARE_HUBS.map(a => `<tr><td>${stationLink(a)}</td>${FARE_HUBS.map(b => `<td>${a === b ? '—' : `₹${fareFor(pathKm(findShortestPath(a, b)))}`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// Data sections for a line page, with prose worked out from the same numbers.
function lineDataSections(line) {
  const order = lineOrder(line);
  const keys = lineKeys(line);
  const a = order[0], b = order[order.length - 1];
  const tt = BMRC_TIMETABLES[line];
  const firstOf = day => Math.min(...keys.map(k => tt[day][k][0][0]));
  const lastOf = day => Math.max(...keys.map(k => tt[day][k][tt[day][k].length - 1][1]));
  const peak = keys.map(k => { const bands = tt.weekday[k]; const best = Math.min(...bands.map(x => x[2])); const band = bands.filter(x => x[2] === best); return { k, best, from: band[0][0], to: band[band.length - 1][1] }; });
  const counts = keys.map(k => getDayDepartures(tt.weekday[k], 0).length);
  const endFare = fareFor(pathKm(order));
  const mid = order[Math.floor(order.length / 2)];
  const midDeps = keys.map(k => stationDeps(mid, line, k, 'weekday'));
  return `
    <section><h2>First and last train at every ${line} station (Tuesday to Friday)</h2><p>Trains leave ${esc(a)} and ${esc(b)} on the timetable above and take about two minutes from one station to the next, so a station further along the line sees its first and last train later. For example, at ${stationLink(mid)}, roughly halfway along, the first weekday train ${keys.map((k, i) => `towards ${esc(shortStation(destOf(line, k)))} comes at about ${clock(midDeps[i].first)}`).join(' and the first ')}. Each cell shows the first and the last train of the day from that station. A dash means the line ends there in that direction.</p>${stationTimesTable(line)}</section>
    <section><h2>First and last train at every ${line} station (Sunday)</h2><p>On Sundays service starts later: the first train leaves the end of the line at ${clock(firstOf('sunday'))}, against ${clock(firstOf('weekday'))} on Tuesday to Friday${firstOf('monday') !== firstOf('weekday') ? ` and ${clock(firstOf('monday'))} on Mondays` : ''}. Plan early Sunday trips, such as to a railway station or the airport bus, around these later times.</p>${stationTimesTable(line, 'sunday')}</section>
    <section><h2>How often trains run, hour by hour</h2><p>BMRCL publishes the ${line} timetable as bands: a start time, an end time and the gap between trains in that band. On Tuesday to Friday the shortest gap is ${peak.map(p => `${p.best} minutes towards ${esc(shortStation(destOf(line, p.k)))} (from about ${clock(p.from)} to ${clock(p.to)})`).join(' and ')}. Early in the morning and late at night the gap is longer. These are the times trains leave the end of the line. Add about two minutes a stop for your station.</p>${allBands(line)}</section>
    <section><h2>How many trains run each day</h2><p>Counted from the bands above, about ${counts.map((c, i) => `${c} trains leave for ${esc(shortStation(destOf(line, keys[i])))}`).join(' and ')} on a normal weekday. The count drops on Sundays because the first train is later.</p>${trainCounts(line)}</section>
    <section><h2>Stops and fares along the ${line}</h2><p>Riding the whole line from ${esc(a)} to ${esc(b)} is ${order.length - 1} stops and costs about ₹${endFare} by token, on BMRCL's distance slabs. The table gives the number of stops and the estimated token fare from each end of the line to every station. Fares come from straight-line distances between stations, so a trip that falls near the edge of a slab can cost one slab more. Smart card and QR fares are lower, as the <a href="namma-metro-fares-tickets.html">fares guide</a> explains.</p>${lineFareTable(line)}</section>`;
}

// Latest time you can board at the start of a trip and still make every connection, per day.
// Works backwards from the last train on the final leg: each earlier leg must reach the change
// station 5 minutes before the next leg's last departure there.
function latestStart(path, day) {
  const parts = legs(path);
  let deadline = Infinity;
  for (let i = parts.length - 1; i >= 0; i--) {
    const leg = parts[i];
    const key = keyForDirection(leg.line, leg.board.direction);
    if (!key) return null;
    const d = stationDeps(leg.stations[0], leg.line, key, day);
    const travel = (leg.stations.length - 1) * 2;
    let last = d.last;
    if (deadline !== Infinity) {
      // Last departure here that arrives at the change station in time.
      const deps = getDayDepartures(BMRC_TIMETABLES[leg.line][day][key], (findShortestPath(DIRECTION_ORIGIN_TERMINALS[key], leg.stations[0]).length - 1) * 2);
      const ok = deps.filter(t => t + travel + 5 <= deadline);
      if (!ok.length) return null;
      last = Math.max(...ok);
    }
    deadline = last;
  }
  return deadline;
}

// Stop-by-stop table for a trip: line, minutes and fare from the start.
function tripTable(path, perStop = 2.5) {
  let changes = 0;
  return `<div class="table-wrap"><table><thead><tr><th>#</th><th>Station</th><th>Line</th><th>About</th><th>Fare from start</th></tr></thead><tbody>${path.map((s, i) => {
    const line = i === 0 ? lineOf(s, path[1]) : lineOf(path[i - 1], s);
    if (i > 1 && line !== lineOf(path[i - 2], path[i - 1])) changes++;
    return `<tr><td>${i}</td><td>${stationLink(s)}</td><td>${line.replace(' Line', '')}</td><td>${i === 0 ? 'start' : `${Math.round(i * perStop + changes * 5)} min`}</td><td>${i === 0 ? '—' : `₹${fareFor(pathKm(path.slice(0, i + 1)))}`}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

// First and last train from the boarding station of a trip, per day.
function boardingTimes(path) {
  const first = legs(path)[0];
  const key = keyForDirection(first.line, first.board.direction);
  if (!key) return '';
  return `<div class="table-wrap"><table><thead><tr><th>Day</th><th>First train from ${esc(shortStation(path[0]))}</th><th>Last train from ${esc(shortStation(path[0]))}</th><th>Trains that day</th></tr></thead><tbody>${DAYS.map(([day, label]) => {
    const d = stationDeps(path[0], first.line, key, day);
    return `<tr><td>${label}</td><td>${clock(d.first)}</td><td>${clock(d.last)}</td><td>${d.count}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function timingTable(line) {
  const { keys } = LINES[line];
  const rows = DAYS.flatMap(([day, label]) => keys.map(key => {
    const s = serviceSummary(line, key, day);
    const dir = getDirectionLabel(line, key);
    return `<tr><td>${label}</td><td>${dir}</td><td>${clock(s.first)}</td><td>${clock(s.last)}</td><td>${s.best}–${s.worst} min</td></tr>`;
  }));
  return `<div class="table-wrap"><table><thead><tr><th>Day</th><th>Towards</th><th>First train</th><th>Last train</th><th>Gap between trains</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function getDirectionLabel(line, key) {
  const { from, to, keys } = LINES[line];
  return key === keys[0] ? to : from;
}

function bandDetails(line) {
  const { keys } = LINES[line];
  return keys.map(key => {
    const s = serviceSummary(line, key, 'weekday');
    return `<details><summary>Tuesday–Friday frequency towards ${esc(getDirectionLabel(line, key))}</summary><ul>${s.bands.map(([a, b, f]) => `<li>${clock(a)} – ${clock(b)}: a train about every ${f} minutes</li>`).join('')}</ul></details>`;
  }).join('');
}

const GUIDE_UPDATED = '2026-12-05';
const smartFare = (f, pct) => Math.round(f * (100 - pct)) / 100;
const rupees = n => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;
const tripFare = (a, b) => fareFor(pathKm(findShortestPath(a, b)));
const tripStops = (a, b) => findShortestPath(a, b).length - 1;
const tripMins = (a, b) => { const p = findShortestPath(a, b); return Math.round((p.length - 1) * 2.5 + (legs(p).length - 1) * 5); };
const tripLines = (a, b) => legs(findShortestPath(a, b)).map(l => l.line.replace(' Line', '')).join(' → ');
const TERMINALS = ['Challaghatta', 'Whitefield (Kadugodi)', 'Madavara', 'Silk Institute', RV_ROAD, 'Delta electronics Bommasandra', 'Kalena Agrahara', 'Tavarekere'];


// ---------- Line pages ----------
const LINE_COPY = {
  'Purple Line': {
    intro: `The Purple Line is Namma Metro's east–west spine. It runs from Challaghatta, past Kengeri on the Mysuru Road side, through the city centre at Majestic, Vidhana Soudha, Cubbon Park and MG Road, and out through Indiranagar and K. R. Pura to Whitefield (Kadugodi) in the IT corridor.`,
    who: `It carries the heaviest office crowds in Bengaluru. Commuters to the Whitefield, Hoodi, Kundalahalli and ITPL tech parks use the eastern half, while the western half serves Rajarajeshwari Nagar, Vijayanagar and the Mysuru Road bus terminals. K. R. Pura links to the railway station there, and Krantivira Sangolli Rayanna station sits next to KSR Bengaluru City railway station.`,
    tips: [
      `At Majestic, the Purple and Green Lines stop on different levels. Follow the purple signs, not the crowd.`,
      `Between 8 and 10:30 AM, trains towards Whitefield are very full from Majestic to Baiyappanahalli. If you can, board one station earlier in the opposite direction or travel before 8 AM.`,
      `For the ITPL campus, Pattandur Agrahara and Kadugodi Tree Park are usually closer than the Whitefield (Kadugodi) terminal. Check your exact gate on the route finder.`
    ]
  },
  'Green Line': {
    intro: `The Green Line runs north–south from Madavara, beyond Nagasandra on Tumakuru Road, through Peenya, Yeshwanthpur, Rajajinagar and Majestic, then south through Chickpet, K. R. Market, Lalbagh, Jayanagar and Banashankari to Silk Institute on Kanakapura Road.`,
    who: `It is the line for the Peenya industrial area, Yeshwanthpur railway station, the old-city markets around Chickpet and K. R. Market, and the residential south: Jayanagar, J. P. Nagar and Banashankari. At Rashtreeya Vidyalaya Road (RV Road) it meets the Yellow Line to Electronic City.`,
    tips: [
      `Change at Majestic for the Purple Line, and at RV Road for the Yellow Line. You don't need to exit the paid area at either interchange.`,
      `Yeshwanthpur metro station is a short walk from Yeshwanthpur railway station. Allow ten minutes with luggage.`,
      `On weekends, Chickpet and K. R. Market get very crowded around the markets. Keep your bag in front of you.`
    ]
  },
  'Yellow Line': {
    intro: `The Yellow Line runs south-east from Rashtreeya Vidyalaya Road (RV Road), past Ragigudda, Jayadeva Hospital, BTM Layout and Central Silk Board, down Hosur Road through Bommanahalli, Electronic City and the Hebbagodi industrial belt to Delta Electronics Bommasandra.`,
    who: `It is the metro option for the Electronic City and Hosur Road tech corridor. Before it opened, that trip meant crawling through the Silk Board junction by road. Office commuters from Jayanagar, BTM and the Green Line change trains at RV Road.`,
    tips: [
      `Trains run less often than on the Purple and Green Lines, especially early in the morning and late at night. Check the frequency table before you leave.`,
      `For the Infosys campus, Infosys Foundation Konappana Agrahara station is usually closer than Electronic City station.`,
      `Central Silk Board station lets you skip the junction on foot. Use the marked exits for the Outer Ring Road side.`
    ]
  }
};

const pages = [];

for (const [line, meta] of Object.entries(LINES)) {
  const stations = lineStations(line);
  const km = pathKm(stations);
  const copy = LINE_COPY[line];
  const weekday = meta.keys.map(k => serviceSummary(line, k, 'weekday'));
  const others = Object.keys(LINES).filter(l => l !== line);
  const qa = [
    [`How many stations are on the Namma Metro ${line}?`, `This guide lists ${stations.length} stations on the ${line}, from ${meta.from} to ${meta.to}.`],
    [`What time does the first ${line} train start?`, `On Tuesday to Friday, the first ${line} train leaves the end of the line at about ${clock(Math.min(...weekday.map(s => s.first)))}. Monday and weekend start times are different. The timings table above lists every day.`],
    [`Where can I change from the ${line} to other lines?`, line === 'Yellow Line' ? `The Yellow Line meets the Green Line at Rashtreeya Vidyalaya Road (RV Road).` : line === 'Green Line' ? `Change at Majestic for the Purple Line and at Rashtreeya Vidyalaya Road (RV Road) for the Yellow Line.` : `Change at Majestic (Nadaprabhu Kempegowda station) for the Green Line. You can reach the Yellow Line by taking the Green Line south to RV Road.`]
  ];
  pages.push({
    file: `${meta.slug}.html`,
    title: line === 'Yellow Line' ? `Yellow Line Metro Bangalore: ${stations.length} Stations, Timings & Last Stop` : `Namma Metro ${line}: Stations, Timings & Interchanges | Bengaluru`,
    description: line === 'Yellow Line' ? `Bengaluru Yellow Line metro from RV Road to Bommasandra (Electronic City): all ${stations.length} stations in order, first and last train each day, peak-hour gaps and where to change to the Green Line.` : `All ${stations.length} stations on Bengaluru's ${line} from ${meta.from} to ${meta.to}, with first and last train times, frequency, interchanges and travel tips.`,
    h1: `Namma Metro ${line}: stations, timings and tips`,
    lede: copy.intro,
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>${stations.length}</strong><span>stations</span></div><div><strong>~${Math.round(km)} km</strong><span>end to end (straight-line between stations)</span></div><div><strong>${clock(Math.min(...weekday.map(s => s.first)))}</strong><span>first train, Tue–Fri</span></div><div><strong>${Math.min(...weekday.map(s => s.best))} min</strong><span>shortest gap at peak</span></div></div>
    <section><h2>Who uses the ${line}</h2><p>${copy.who}</p></section>
    <section><h2>First and last trains</h2><p>These times are when trains leave the end of the line. Stations in the middle see the first train a little later and the last train a little later too. BMRCL timetable data for this line was last updated ${BMRC_TIMETABLES[line].updated}.</p>${timingTable(line)}${bandDetails(line)}</section>
    <section><h2>All ${line} stations in order</h2><p>Listed from ${esc(meta.from)} to ${esc(meta.to)}. To travel the other way, board the platform marked towards ${esc(meta.from)}.</p>${stationList(stations)}</section>
    ${lineDataSections(line)}
    <section><h2>Tips for riding the ${line}</h2><ul>${copy.tips.map(t => `<li>${t}</li>`).join('')}</ul></section>
    <section><h2>Other lines</h2><p>${others.map(l => `<a href="${LINES[l].slug}.html">${l}</a>`).join(' · ')} · <a href="pink-line.html">Pink Line</a> · <a href="namma-metro-timings.html">All timings</a> · <a href="index.html">Plan a route</a></p></section>
    ${faqHtml(qa)}`
  });
}

// ---------- Route pages ----------
const ROUTES = [
  {
    file: 'majestic-to-whitefield-metro.html', from: MAJESTIC, to: 'Whitefield (Kadugodi)', short: ['Majestic', 'Whitefield'],
    notes: [
      `This is a single-train trip on the Purple Line. Board at Majestic on the Purple Line level, on the platform signed towards Whitefield (Kadugodi), and stay on until the last stop.`,
      `Many people take this trip from KSR Bengaluru City railway station or the Kempegowda bus station to the Whitefield tech parks. On the way the train stops at MG Road, Indiranagar, K. R. Pura and the ITPL area. Leave at Pattandur Agrahara or Kadugodi Tree Park if your office is closer to those, rather than riding to the terminal.`,
      `Weekday mornings towards Whitefield are among the most crowded trips on the network. If you travel before 8 AM you are much more likely to get a seat.`
    ]
  },
  {
    file: 'jayanagar-to-electronic-city-metro.html', from: 'Jayanagar', to: 'Electronic City', short: ['Jayanagar', 'Electronic City'],
    notes: [
      `This trip needs one change. Take the Green Line one stop south to Rashtreeya Vidyalaya Road (RV Road), then change to the Yellow Line towards Delta Electronics Bommasandra.`,
      `The Yellow Line passes BTM Layout and Central Silk Board, so you skip the Silk Board junction that makes this trip slow by road. For the Infosys campus, stay on one more stop to Infosys Foundation Konappana Agrahara.`,
      `Yellow Line trains run less often than Green Line trains. If you arrive at RV Road just after a Yellow Line train has left, expect a longer wait than usual, especially early in the morning.`
    ]
  },
  {
    file: 'rv-road-to-bommasandra-metro.html', from: RV_ROAD, to: 'Delta electronics Bommasandra', short: ['RV Road', 'Bommasandra'],
    notes: [
      `This is the full length of the Yellow Line. You board at the start of the line, so every train runs all the way to Bommasandra and you will usually get a seat.`,
      `If you are coming from the Green Line (Jayanagar, Banashankari or Majestic), you change at RV Road without leaving the paid area. Follow the yellow signs to the Yellow Line platform.`,
      `The Hosur Road stations, including Electronic City, Hebbagodi and Bommasandra, serve the large industrial and office campuses. Many of them run shuttles from the station. Check with your employer.`
    ]
  },
  {
    file: 'indiranagar-to-majestic-metro.html', from: 'Indiranagar', to: MAJESTIC, short: ['Indiranagar', 'Majestic'],
    notes: [
      `This is a direct Purple Line trip west. At Indiranagar, board the platform signed towards Challaghatta and leave at Majestic (Nadaprabhu Kempegowda station).`,
      `At Majestic you can change to the Green Line for Yeshwanthpur, Rajajinagar, Chickpet or the south of the city. You can also walk to KSR Bengaluru City railway station and the Kempegowda bus station.`,
      `On the way the train stops at MG Road, Cubbon Park and Vidhana Soudha. That makes this the quickest way from Indiranagar into the central business district.`
    ]
  },
  {
    file: 'kengeri-to-mg-road-metro.html', from: 'Kengeri', to: 'MG Road', short: ['Kengeri', 'MG Road'],
    notes: [
      `This is a direct Purple Line trip east, so you don't change trains. At Kengeri, board the platform signed towards Whitefield (Kadugodi) and leave at MG Road.`,
      `The train runs along Mysuru Road through Rajarajeshwari Nagar and Vijayanagar to Majestic, then through Vidhana Soudha and Cubbon Park to MG Road. It is one of the longest single-line trips that commuters make every day.`,
      `If you are coming from the Kengeri bus terminal, Kengeri Bus Terminal station is one stop closer to the city and saves a few minutes.`
    ]
  },
  {
    file: 'silk-institute-to-cubbon-park-metro.html', from: 'Silk Institute', to: 'Cubbon Park', short: ['Silk Institute', 'Cubbon Park'],
    notes: [
      `This trip needs one change. Take the Green Line north from Silk Institute towards Madavara, change at Majestic to the Purple Line towards Whitefield (Kadugodi), and leave at Cubbon Park.`,
      `The Green Line part runs through Banashankari, Jayanagar, Lalbagh and K. R. Market. At Majestic, follow the purple signs to the Purple Line level. You stay inside the paid area.`,
      `Cubbon Park station serves the park itself, the High Court and the offices around Kasturba Road. For MG Road shopping, stay on one more stop.`
    ]
  }
];

for (const r of ROUTES) {
  const path = findShortestPath(r.from, r.to);
  const parts = legs(path);
  const stops = path.length - 1;
  const km = pathKm(path);
  const changes = parts.length - 1;
  const minutes = Math.round(stops * 2.5 + changes * 5);
  const fare = fareFor(km);
  const [a, b] = r.short;
  const firstLeg = parts[0];
  const firstKey = LINES[firstLeg.line].keys.find(k => firstLeg.board.direction.includes(getDirectionLabel(firstLeg.line, k)));
  const svc = firstKey && serviceSummary(firstLeg.line, firstKey, 'weekday');
  const steps = parts.map((leg, i) => `<li><strong>${i === 0 ? 'Board' : 'Change'} at ${esc(leg.stations[0])}</strong>: take the ${lineBadge(leg.line)} ${esc(leg.board.direction.replace('Towards', 'towards'))} from ${esc(leg.board.platform)}. Ride ${leg.stations.length - 1} stop${leg.stations.length > 2 ? 's' : ''} to ${esc(leg.stations[leg.stations.length - 1])}.</li>`).join('');
  const reverse = ROUTES.filter(o => o !== r).map(o => `<a href="${o.file}">${o.short[0]} to ${o.short[1]}</a>`).join(' · ');
  const qa = [
    [`How many stops from ${a} to ${b} by metro?`, `There are ${stops} stops from ${a} to ${b}${changes ? `, with ${changes} change of train` : ' with no change of train'}.`],
    [`What is the metro fare from ${a} to ${b}?`, `The fare is about ₹${fare} as a token, based on BMRCL's distance slabs. Smart card and QR ticket fares are usually a little lower. Check the fare shown at the ticket counter or in the official app before you travel.`],
    [`How long does the ${a} to ${b} metro take?`, `Allow about ${minutes} minutes on the train${changes ? ', including the change' : ''}, plus time to get through security and to the platform.`]
  ];
  pages.push({
    file: r.file,
    title: `${a} to ${b} Metro: Route, Stops, Fare & Timings | Namma Metro`,
    description: `${a} to ${b} by Namma Metro: ${stops} stops, about ${minutes} minutes, fare about ₹${fare}. Which platform to board, where to change, first and last trains, and tips.`,
    h1: `${a} to ${b} by metro`,
    lede: r.notes[0],
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>${stops}</strong><span>stops</span></div><div><strong>~${minutes} min</strong><span>on the train</span></div><div><strong>~₹${fare}</strong><span>token fare (~${km.toFixed(1)} km)</span></div><div><strong>${changes ? `${changes} change` : 'Direct'}</strong><span>${parts.map(p => p.line).join(' → ')}</span></div></div>
    <section><h2>Step by step</h2><ol class="steps">${steps}<li><strong>Exit at ${esc(r.to)}</strong>: tap your card, scan your QR ticket or drop your token at the exit gate.</li></ol></section>
    <section><h2>Good to know</h2>${r.notes.slice(1).map(n => `<p>${n}</p>`).join('')}</section>
    ${svc ? `<section><h2>When trains run</h2><p>On Tuesday to Friday, ${firstLeg.line} trains ${esc(firstLeg.board.direction.replace('Towards', 'towards'))} run from about ${clock(svc.first)} until about ${clock(svc.last)} from the end of the line. At the busiest times a train comes every ${svc.best} minutes, and early or late in the day the gap grows to ${svc.worst} minutes. Monday and weekend times are on the <a href="${LINES[firstLeg.line].slug}.html">${firstLeg.line} page</a>.</p></section>` : ''}
    <section><h2>Every stop, with time and fare from ${esc(a)}</h2><p>The times allow about two and a half minutes a stop, including the time the doors are open${changes ? ', and five minutes for each change of train' : ''}. The fare column is the estimated token fare if you left the train at that station, so you can see where each new fare slab starts.</p>${tripTable(path)}</section>
    <section><h2>First and last train from ${esc(shortStation(path[0]))}, every day</h2><p>These are the first and last ${firstLeg.line} trains ${esc(firstLeg.board.direction.replace('Towards', 'towards'))} at ${esc(path[0])}, worked out from BMRCL's timetable. ${changes ? `Because this trip needs a change, the last train you can take is earlier than the last train shown here: check that the connecting line is still running when you reach ${esc(parts[1].stations[0])}.` : 'There is no change on this trip, so the last train shown here gets you all the way.'}</p>${boardingTimes(path)}</section>
    ${changes ? `<section><h2>Latest start that still makes the connection</h2><p>On a trip with a change, the last train from ${esc(shortStation(path[0]))} is not always the last useful one: you also need the connecting train to still be running. Working back from the last ${parts[parts.length - 1].line} train at ${esc(parts[parts.length - 1].stations[0])}, and allowing five minutes to change, these are the latest departures from ${esc(shortStation(path[0]))} that get you all the way to ${esc(shortStation(r.to))}. They are estimates from BMRCL's timetables, so leave a margin.</p><div class="table-wrap"><table><thead><tr><th>Day</th><th>Last train from ${esc(shortStation(path[0]))}</th><th>Latest start to reach ${esc(shortStation(r.to))}</th></tr></thead><tbody>${DAYS.map(([day, label]) => { const k = keyForDirection(firstLeg.line, firstLeg.board.direction); const ls = latestStart(path, day); return `<tr><td>${label}</td><td>${clock(stationDeps(path[0], firstLeg.line, k, day).last)}</td><td>${ls == null ? 'No connection' : clock(ls)}</td></tr>`; }).join('')}</tbody></table></div></section>` : `<section><h2>Late trips</h2><p>This trip needs no change, so the last train from ${esc(shortStation(path[0]))} in the table above gets you to ${esc(shortStation(r.to))}. Late in the evening the gap between trains grows, so check the time of the last one before you set off and leave a few minutes' margin. The <a href="${LINE_PAGE[firstLeg.line]}">${firstLeg.line} page</a> lists every frequency band.</p></section>`}
    <section><h2>The return trip: ${esc(b)} to ${esc(a)}</h2><p>Going back you ride the same ${stops} stops in reverse${changes ? ' and change at the same station' : ''}. The platforms are the opposite ones:</p><ol class="steps">${legs([...path].reverse()).map((leg, i) => `<li><strong>${i === 0 ? 'Board' : 'Change'} at ${esc(leg.stations[0])}</strong>: take the ${lineBadge(leg.line)} ${esc(leg.board.direction.replace('Towards', 'towards'))} from ${esc(leg.board.platform)}, for ${leg.stations.length - 1} stop${leg.stations.length > 2 ? 's' : ''}.</li>`).join('')}</ol>${boardingTimes([...path].reverse())}</section>
    <section><h2>How the fare is worked out</h2><p>BMRCL charges by distance. This trip is roughly ${km.toFixed(1)} km measured station to station in straight lines, which falls in the ₹${fare} slab. The track is a little longer than straight lines, so a trip close to a slab boundary may cost one slab more. See the <a href="namma-metro-fares-tickets.html">fares and tickets guide</a> for every slab and the cheaper ways to pay.</p></section>
    ${faqHtml(qa)}
    <section><h2>Plan a different trip</h2><p><a href="index.html">Open the route finder</a> to search any landmark or station. Other routes: ${reverse}</p></section>`
  });
}

// ---------- Timings hub ----------
pages.push({
  file: 'namma-metro-timings.html',
  title: 'Bangalore Metro Timings: Starting Time, Last Train & Sunday (2026)',
  description: 'Namma Metro timings for every line: what time the first train starts each day, the last train from each end, Sunday and Monday timings, and how often trains run at peak hour.',
  h1: 'Namma Metro timings: first train, last train and frequency',
  lede: `Bengaluru Metro trains start earliest on Mondays, run from about 5 AM on other weekdays and Saturdays, and start later on Sundays. Last trains leave the ends of the lines at around 11 PM. Below are the times for every line, taken from BMRCL's published timetables.`,
  body: `
    <section><h2>How to read these tables</h2><p>The first and last train times are when trains leave the end of the line. If your station is in the middle, add a few minutes per station: trains take roughly two to three minutes between stations. The gap between trains is shortest during the morning and evening office rush and longest early in the morning and late at night.</p><p>The first train runs earlier on Mondays and later on Sundays. Festivals, cricket matches and maintenance can change these times. BMRCL announces those changes on its website and social media.</p></section>
    ${Object.keys(LINES).map(line => `<section><h2>${lineBadge(line)} ${line} timings</h2>${timingTable(line)}<h3>Every frequency band</h3>${allBands(line)}<h3>Trains a day</h3>${trainCounts(line)}<p><a href="${LINES[line].slug}.html">${line} station-by-station times →</a></p></section>`).join('')}
    <section><h2><span class="badge pink">Pink Line</span> Pink Line timings</h2><p>BMRCL had not published a full Pink Line timetable when this page was built. The times below are the reported opening timings from 13 November 2026: one train about every 8 minutes from both ends.</p>${allBands('Pink Line')}${trainCounts('Pink Line')}<p><a href="pink-line.html">Pink Line stations and times →</a></p></section>
    <section><h2>Which day starts earliest</h2><div class="table-wrap"><table><thead><tr><th>Line</th>${DAYS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${Object.keys(LINE_PAGE).map(line => `<tr><td>${line}</td>${DAYS.map(([d]) => `<td>${clock(Math.min(...lineKeys(line).map(k => BMRC_TIMETABLES[line][d][k][0][0])))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>The table shows the first train from the end of each line. Mondays start earliest on the older lines, and Sundays start latest on every line.</p></section>
    <section><h2>Planning around the last train</h2><p>If you need to change lines late at night, the last train on your second line may leave before your first train arrives. On the Yellow Line, late-evening gaps grow to 20–25 minutes. If you are travelling after 10:30 PM, check both lines and leave yourself some spare time. The <a href="index.html">route finder</a> shows the next few departures from your boarding station based on these timetables.</p></section>`
});

// ---------- Fares & tickets ----------
pages.push({
  file: 'namma-metro-fares-tickets.html',
  title: 'Namma Metro Fare Chart & Ticket Guide | Tokens, QR Tickets, Smart Cards',
  description: 'Bengaluru Namma Metro fare slabs by distance, the minimum and maximum fare, and how tokens, QR tickets, smart cards and NCMC cards compare.',
  h1: 'Namma Metro fares and tickets',
  updated: '2026-12-05',
  lede: 'Namma Metro charges by distance, from ₹10 for the shortest trips to ₹90 for the longest. How you pay matters too: smart cards get 5% off at any time and 10% off outside peak hours and on Sundays, while tokens and QR tickets pay the full fare.',
  body: `
    <section><h2>Fare slabs by distance</h2><p>These are the distance slabs from BMRCL's February 2025 fare revision. BMRCL announced a further 5% revision for 9 February 2026 and then put it on hold, so these remain the slabs this site uses. Check the fare shown at the counter or in the official app before you travel.</p>
    <div class="table-wrap"><table><thead><tr><th>Distance travelled</th><th>Token fare</th></tr></thead><tbody>${FARE_SLABS.map(([max, f], i) => `<tr><td>${i === 0 ? 'Up to 2 km' : max === Infinity ? 'More than 25 km' : `${FARE_SLABS[i - 1][0]}–${max} km`}</td><td>₹${f}</td></tr>`).join('')}</tbody></table></div></section>
    <section><h2>Ways to pay</h2>
    <h3>Tokens</h3><p>Single-journey tokens are sold at station counters and ticket machines. You tap the token on the entry gate and drop it into the slot at the exit gate. Tokens are the simplest choice for an occasional trip, but they cost the full fare and you may have to queue at busy stations.</p>
    <h3>QR tickets</h3><p>You can buy a QR ticket on your phone through the official Namma Metro app or BMRCL's other official digital channels, which are listed on bmrc.co.in. You scan the code at the entry and exit gates. You can also buy one on WhatsApp by sending "Hi" to BMRCL's number 81055 56677. QR tickets used to be 5% cheaper than tokens, but BMRCL removed that discount and has said it will not bring it back. They now cost the same as a token and their benefit is skipping the counter queue. Buy only from official channels, and keep your phone charged until you have exited.</p>
    <h3>Smart cards</h3><p>A Namma Metro smart card is a rechargeable stored-value card and the only ticket with a discount: 5% at any time, an extra 5% for off-peak travel, and 10% on Sundays and national holidays. You need to keep a minimum balance to enter. Cards can be recharged at stations or online. If you travel most days, a card pays for itself quickly.</p>
    <h3>NCMC cards</h3><p>National Common Mobility Card (NCMC) enabled cards are accepted at the gates, and BMRCL has said the smart card discounts continue for NCMC users. Check that your card carries the NCMC mark and has been activated for transit.</p></section>
    <section><h2>Tips to avoid paying more</h2><ul><li>Don't stay inside the paid area for too long. Very long stays between entry and exit can lead to an extra charge.</li><li>A token or QR ticket is valid only from the station where you bought it. Don't buy a return token in advance at the wrong station.</li><li>Changing lines at Majestic, RV Road or Jayadeva Hospital is included in one fare as long as you stay inside the paid area.</li><li>Check your smart card balance before rush hour, because recharge queues are longest then.</li></ul></section>
    <section><h2>Fares between busy stations</h2><p>Estimated token fares between ten of the busiest stations, from straight-line distances along the route and the slabs above. A trip near the edge of a slab can cost one slab more. Click a station to see its trains.</p>${fareGrid()}</section>
    <section><h2>Fares along each line</h2>${Object.keys(LINE_PAGE).map(line => `<h3>${line}</h3>${lineFareTable(line)}`).join('')}</section>
    <section><h2>Fares for popular routes</h2><p>${ROUTES.map(o => `<a href="${o.file}">${o.short[0]} to ${o.short[1]}</a>`).join(' · ')}. For any other trip, the <a href="index.html">route finder</a> shows an estimated fare.</p></section>`
});

// ---------- First-time guide ----------
pages.push({
  file: 'how-to-use-namma-metro.html',
  title: 'How to Use Namma Metro: First-Time Rider Guide | Bengaluru Metro',
  updated: '2026-12-05',
  description: 'A step-by-step guide to riding the Bengaluru Metro for the first time: buying a ticket, security, finding the right platform, changing lines and metro rules.',
  h1: 'How to use Namma Metro: a first-time rider\'s guide',
  lede: 'Your first trip on the Bengaluru Metro is easy once you know two things: which platform to stand on, and where to change lines. This guide walks through a trip from the station entrance to the exit.',
  body: `
    <section><h2>1. Plan the route before you reach the station</h2><p>Find your nearest station and the station closest to where you're going. Note the line and, most importantly, the <strong>end station in your direction of travel</strong>. Platform signs show the end station (for example "Towards Whitefield (Kadugodi)"), not the next stop. The <a href="index.html">route finder</a> works this out from any landmark and tells you which platform to use.</p></section>
    <section><h2>2. Buy a ticket</h2><p>You can buy a token at the counter or a ticket machine, a QR ticket on your phone, or use a smart card. If you travel often, get a smart card: it is the only ticket with a discount (5%, or 10% off-peak and on Sundays). A QR ticket on your phone or on WhatsApp (send "Hi" to 81055 56677) costs the same as a token but skips the queue. The <a href="namma-metro-fares-tickets.html">fares and tickets guide</a> explains each option.</p></section>
    <section><h2>3. Security check</h2><p>Every station has a security check. Bags go through an X-ray scanner and passengers walk through a metal detector. One bag that fits through the scanner is free; oversized bags have been reported to cost ₹30. Sharp objects, flammable items, alcohol and anything else on BMRCL's list of 58 prohibited items aren't allowed (see the <a href="namma-metro-luggage-travel-rules-penalties.html">luggage guide</a>). At peak hours the security line can take a few minutes, so allow for it.</p></section>
    <section><h2>4. Through the gates and onto the right platform</h2><p>Tap your token or card on the reader, or scan your QR code, and walk through when the gate opens. Then follow the signs for your line colour and the end station in your direction. At stations with two platforms, the trains on each side go in opposite directions. Check the sign above the platform before you go down.</p></section>
    <section><h2>5. Boarding and riding</h2><ul><li>Stand behind the yellow line and let people get off before you board.</li><li>The coach nearest the front in the direction of travel is reserved for women. Look for the pink signs on the platform.</li><li>Seats for senior citizens, people with disabilities and pregnant women are marked. Please give them up when needed.</li><li>Eating isn't allowed on trains. Keep music on headphones.</li><li>Announcements are in Kannada, English and Hindi, and the screens show the next station.</li></ul></section>
    <section><h2>6. Changing lines</h2><p>There are three interchanges. At <strong>Majestic</strong> (Nadaprabhu Kempegowda station) the Purple and Green Lines cross on different levels. At <strong>Rashtreeya Vidyalaya Road</strong> the Green and Yellow Lines meet. At <strong>Jayadeva Hospital</strong> the Pink Line meets the Yellow Line. You stay inside the paid area: follow the colour signs for your next line and don't tap out. Allow about five minutes for the change at rush hour.</p></section>
    <section><h2>7. Exiting</h2><p>At your destination, drop your token into the slot, tap your card or scan your QR ticket at the exit gate. Big stations have several numbered exits. The station map near the gates shows which exit leads to which road, which can save you a long walk.</p></section>
    <section><h2>Accessibility</h2><p>Namma Metro stations have lifts and tactile paths for visually impaired passengers, and station staff can help wheelchair users. If you need help, speak to the staff at the customer care desk near the entrance.</p></section>
    <section><h2>Which platform? Every line's two directions</h2><p>Platform signs name the end station of each direction. This table lists them, so you can find your direction before you reach the station.</p><div class="table-wrap"><table><thead><tr><th>Line</th><th>Direction 1</th><th>Direction 2</th><th>Stations</th><th>Weekday first train from the end</th></tr></thead><tbody>${Object.keys(LINE_PAGE).map(line => { const [k1, k2] = lineKeys(line); return `<tr><td><a href="${LINE_PAGE[line]}">${line}</a></td><td>Towards ${esc(shortStation(destOf(line, k1)))}</td><td>Towards ${esc(shortStation(destOf(line, k2)))}</td><td>${lineOrder(line).length}</td><td>${clock(Math.min(...lineKeys(line).map(k => BMRC_TIMETABLES[line].weekday[k][0][0])))}</td></tr>`; }).join('')}</tbody></table></div></section>
    <section><h2>A worked example</h2><p>Say you are going from Indiranagar to Jayanagar. The route finder shows ${tripStops('Indiranagar', 'Jayanagar')} stops: the Purple Line to Majestic, then the Green Line. At Indiranagar you board the platform marked towards Challaghatta, because Majestic is west of you. At Majestic you follow the green signs, without tapping out, to the platform marked towards Silk Institute. You leave at Jayanagar and pay about ₹${tripFare('Indiranagar', 'Jayanagar')} by token, or about ${rupees(smartFare(tripFare('Indiranagar', 'Jayanagar'), 5))} on a smart card at rush hour. The whole trip takes about ${tripMins('Indiranagar', 'Jayanagar')} minutes on the trains, plus a few minutes for security at the start.</p></section>
    <section><h2>When to travel</h2><p>Trains are most frequent, and most crowded, on weekday mornings and evenings. If you can, travel a little before or after the rush: you get more space, and with a smart card off-peak trips are 10% cheaper. Sunday service starts later, with the first trains leaving the ends of the lines at around 7 AM. The <a href="namma-metro-first-and-last-train-timings.html">first and last train tables</a> give the time at your own station.</p></section>
    <section><h2>Next steps</h2><p><a href="purple-line.html">Purple Line</a> · <a href="green-line.html">Green Line</a> · <a href="yellow-line.html">Yellow Line</a> · <a href="namma-metro-timings.html">Timings</a></p></section>`
});

// ---------- Pink Line (opened 13 Nov 2026) ----------
{
  const pinkStations = ['Kalena Agrahara', 'Hulimavu', 'IIM Bangalore', 'JP Nagar 4th Phase', 'Jayadeva Hospital', 'Tavarekere'];
  const pinkTrips = [['Kalena Agrahara', 'Tavarekere'], ['Hulimavu', 'Jayadeva Hospital'], ['Hulimavu', MAJESTIC], ['Hulimavu', 'Central Silk Board'], ['Kalena Agrahara', 'Electronic City'], ['Hulimavu', 'Whitefield (Kadugodi)']];
  const tripRow = ([a, b]) => {
    const path = findShortestPath(a, b);
    const changes = legs(path).map(l => l.line.replace(' Line', '')).join(' → ');
    return `<tr><td>${esc(a)} to ${esc(b)}</td><td>${path.length - 1}</td><td>${changes}</td><td>about ₹${fareFor(pathKm(path))}</td></tr>`;
  };
  const qa = [
    ['Is the Namma Metro Pink Line open now?', 'Yes. The Kalena Agrahara to Tavarekere stretch opened on 13 November 2026.'],
    ['What are the Pink Line timings?', 'Reported timings are 6 AM to 11 PM from both ends, with the first train at 7 AM on Sundays, and a train about every 8 minutes. Check bmrc.co.in for the official timetable.'],
    ['Which stations open first on the Pink Line?', 'Six elevated stations: Kalena Agrahara, Hulimavu, IIM Bangalore (IIMB), JP Nagar 4th Phase, Jayadeva Hospital and Tavarekere.'],
    ['How long is the first stretch of the Pink Line?', 'About 7.5 km. The full line is planned to run about 21 km from Kalena Agrahara to Nagawara. The rest opens later, and that section has no confirmed date.'],
    ['Where does the Pink Line connect to other metro lines?', 'At Jayadeva Hospital, where you can change to the Yellow Line. To reach the Green Line, take the Yellow Line to RV Road.'],
    ['What is the Pink Line fare?', 'We have not seen official Pink Line fares from BMRCL yet. If the current distance slabs apply, a ride along the whole first stretch would cost about ₹' + fareFor(pathKm(findShortestPath('Kalena Agrahara', 'Tavarekere'))) + '.'],
    ['Does the Pink Line go to MG Road?', 'Not in this first stretch. The planned route reaches MG Road in the later underground section.']
  ];
  pages.push({
    file: 'pink-line.html',
    updated: '2026-11-13',
    title: 'Namma Metro Pink Line Now Open: Stations, Timings & Route | Bengaluru',
    description: 'The Bengaluru Metro Pink Line is open: 6 stations from Kalena Agrahara to Tavarekere, timings, estimated fares, the Yellow Line change and sample routes.',
    h1: 'Namma Metro Pink Line: now open, stations, timings and route',
    lede: '<strong>Now open.</strong> The first stretch along Bannerghatta Road, from Kalena Agrahara to Tavarekere, opened on 13 November 2026.',
    schema: [faq(qa)],
    body: `
    <section><h2>Watch: the Jayadeva Hospital interchange</h2><p>A look around the six-level Jayadeva Hospital station, where the Pink Line meets the Yellow Line.</p><div style="position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#000"><iframe src="https://www.youtube-nocookie.com/embed/Z7usMtC975g?autoplay=1&amp;mute=1&amp;loop=1&amp;playlist=Z7usMtC975g&amp;playsinline=1&amp;rel=0" title="Jayadeva Pink Line interchange explained" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div></section>
    <div class="stats"><div><strong>6</strong><span>stations in the first stretch</span></div><div><strong>7.5 km</strong><span>elevated section</span></div><div><strong>8 min</strong><span>between trains, 6 AM to 11 PM</span></div><div><strong>~21 km</strong><span>planned full line to Nagawara</span></div></div>
    <section><h2>Latest status</h2><p>The elevated section opened on 13 November 2026. Reported timings are 6 AM to 11 PM from both ends (7 AM first train on Sundays), with a train about every 8 minutes. We have not seen BMRCL's official timetable or fares yet, so check <a href="https://www.bmrc.co.in/" target="_blank" rel="noopener noreferrer">bmrc.co.in</a> before you plan around it.</p></section>
    <section><h2>Pink Line stations in order</h2><p>Listed from south to north. You change to the Yellow Line at Jayadeva Hospital.</p><ol class="stops">${pinkStations.map(st => `<li>${stationLink(st)}${st === 'Jayadeva Hospital' ? ' <span class="tag">Yellow Line change</span>' : ''}</li>`).join('')}</ol></section>
    <section><h2>Where it could take you</h2><p>Fares are our estimates from today's distance slabs, not published Pink Line fares.</p><div class="table-wrap"><table><thead><tr><th>Trip</th><th>Stops</th><th>Lines</th><th>Estimated fare</th></tr></thead><tbody>${pinkTrips.map(tripRow).join('')}</tbody></table></div><p><a href="index.html">Plan your own Pink Line route</a> in the route finder by picking a Pink Line station.</p></section>
    ${lineDataSections('Pink Line')}
    <section><h2>What opens later</h2><p>The rest of the line continues north to Nagawara, including the underground section through the city centre. Dates for that section have changed several times and aren't confirmed, so we don't list one here.</p></section>
    ${faqHtml(qa)}
    <section><h2>Other lines</h2><p>${Object.entries(LINES).map(([l, m]) => `<a href="${m.slug}.html">${l}</a>`).join(' · ')} · <a href="namma-metro-fares-tickets.html">Fares and tickets</a></p></section>`
  });
}


// ---------- Commuter guides ----------
// Facts here were checked on 2026-12-05 against BMRCL announcements and news reports of them.
// Anything we could not confirm is left out or marked as reported. Numbers in tables come from
// the same station, timetable and fare data as the route finder.
// 1. Smart cards, QR tickets and WhatsApp
{
  const examples = [[MAJESTIC, 'MG Road'], ['Indiranagar', MAJESTIC], ['Jayanagar', 'Yeshwanthpur'], [MAJESTIC, 'Whitefield (Kadugodi)'], ['Silk Institute', 'Madavara'], [RV_ROAD, 'Electronic City']];
  const daily = ['Indiranagar', MAJESTIC];
  const f = tripFare(...daily);
  const qa = [
    ['What discount does a Namma Metro smart card give?', 'BMRCL gives smart card users 5% off the token fare at any time, an extra 5% (10% in all) when travelling outside peak hours, and 10% on Sundays and national holidays. These discounts were kept when fares were last revised.'],
    ['Do QR tickets still get a discount?', 'No. QR tickets used to carry a 5% discount, but BMRCL has said it will not bring it back. A QR ticket now costs the same as a token. Its benefit is that you skip the ticket queue.'],
    ['How do I buy a Namma Metro ticket on WhatsApp?', 'Send "Hi" to BMRCL\'s WhatsApp number 81055 56677. The chatbot works in English and Kannada. Choose your stations, pay online and you get a QR ticket in the chat that you scan at the gates.'],
    ['Are NCMC cards accepted?', 'Yes. BMRCL says the smart card discounts also apply to NCMC (National Common Mobility Card) users. Check that your bank card carries the NCMC mark and is enabled for transit.']
  ];
  pages.push({
    file: 'namma-metro-smart-card-qr-tickets-guide.html',
    updated: GUIDE_UPDATED,
    title: 'Namma Metro WhatsApp Ticket Booking: Number, Steps & Discounts',
    description: 'How to book a Bangalore metro QR ticket on WhatsApp, the official BMRCL WhatsApp number, and whether a smart card, QR ticket or token is cheapest for your trip, with fare examples.',
    h1: 'Namma Metro smart cards, QR tickets and tokens compared',
    lede: 'There are four ways to pay for a Namma Metro trip. Only the smart card (and NCMC card) gets a discount, and the discount is bigger outside rush hour and on Sundays. Here is how each option works and what it costs on real trips.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>5%</strong><span>smart card discount, any time</span></div><div><strong>10%</strong><span>smart card, off-peak, Sundays &amp; national holidays</span></div><div><strong>0%</strong><span>QR ticket discount (removed)</span></div><div><strong>81055 56677</strong><span>BMRCL WhatsApp ticket bot</span></div></div>
    <section><h2>The four ways to pay</h2>
    <h3>Token</h3><p>A plastic token bought at the station counter or a ticket machine, valid for one trip from that station. You tap it on the entry gate and drop it into the slot at the exit. You pay the full fare for the distance slab. Tokens suit someone who rides once in a while and doesn't want to use a phone or keep a card.</p>
    <h3>QR ticket</h3><p>A QR code on your phone, bought through BMRCL's official app or its WhatsApp chatbot. You scan it at the entry and exit gates. QR tickets were once 5% cheaper than tokens, but BMRCL removed that discount and has said it will not bring it back. A QR ticket now costs the same as a token. Its advantage is time: you skip the counter queue, which at busy stations in the morning can be the slowest part of the trip.</p>
    <h3>Smart card</h3><p>A rechargeable stored-value card. It is the only ticket that gets a discount on every trip: 5% at any time, an extra 5% for off-peak travel, and 10% on Sundays and national holidays. You need to keep a minimum balance on the card to be let in, so check it before a busy morning. Cards are recharged at stations or online.</p>
    <h3>NCMC card</h3><p>National Common Mobility Card enabled bank cards work at the gates. BMRCL said its smart card discounts continue for NCMC users too. Make sure the card carries the NCMC logo and has been enabled for transit by your bank before you rely on it.</p></section>
    <section><h2>What you pay on real trips</h2><p>Token and QR fares below are our estimates from BMRCL's distance slabs, the same way the route finder works them out. Smart card columns apply BMRCL's stated discounts to that fare. The exact amount deducted can differ by a rupee or so because of rounding and because the real track distance is a little longer than our straight-line measure.</p>
    <div class="table-wrap"><table><thead><tr><th>Trip</th><th>Stops</th><th>Token / QR</th><th>Smart card, peak (5% off)</th><th>Smart card, off-peak or Sunday (10% off)</th></tr></thead><tbody>${examples.map(([a, b]) => { const fare = tripFare(a, b); return `<tr><td>${stationLink(a)} to ${stationLink(b)}</td><td>${tripStops(a, b)}</td><td>₹${fare}</td><td>${rupees(smartFare(fare, 5))}</td><td>${rupees(smartFare(fare, 10))}</td></tr>`; }).join('')}</tbody></table></div></section>
    <section><h2>Is a smart card worth it for a daily commute?</h2><p>Take a commute from Indiranagar to Majestic and back, five days a week. The token fare is about ₹${f} each way, so 22 working days of return trips cost about ₹${f * 44} by token or QR ticket. On a smart card at rush hour that falls to about ${rupees(smartFare(f * 44, 5))}, saving roughly ${rupees(f * 44 - smartFare(f * 44, 5))} a month. If you can travel outside the peak in one direction, the saving grows, because those trips get 10% off. The bigger your fare, the more a card saves, so the case is strongest for long commutes like Whitefield to the city centre.</p><p>A card also means no queue at the counter and no fumbling with a phone at the gate. The trade-off is the minimum balance you must keep on it and remembering to recharge. If you ride only a few times a month, a QR ticket on your phone is simpler.</p></section>
    <section><h2>Booking on WhatsApp, step by step</h2><ol class="steps"><li>Save BMRCL's number <strong>81055 56677</strong> and send it "Hi".</li><li>Choose English or Kannada.</li><li>Choose to buy a ticket and pick your start and end stations.</li><li>Pay online. The QR ticket appears in the chat.</li><li>Scan the QR code at the entry gate and again at the exit gate. Keep your phone charged and the chat handy until you are out of the station.</li></ol><p>Buy only from BMRCL's own number and app. Screenshots of other people's QR codes, or tickets from unofficial sellers, may not open the gate.</p></section>
    <section><h2>Tips to avoid problems at the gate</h2><ul><li>Tap your card or scan your QR code at both entry and exit. Leaving without a valid exit scan can block the card or ticket for your next trip.</li><li>Don't stay inside the paid area much longer than your trip needs. Very long stays can lead to an extra charge.</li><li>Changing lines at Majestic, RV Road or Jayadeva Hospital is part of one trip. Don't tap out in between.</li><li>Check your card balance before rush hour, when recharge counters are busiest.</li></ul></section>
    <section><h2>Fares may change</h2><p>BMRCL announced a 5% fare revision for 9 February 2026 and then put it on hold. The fares on this site use the slabs in force before that revision. Check the fare shown in the official app or at the counter before you travel, and see the <a href="namma-metro-fares-tickets.html">fares guide</a> for every slab.</p></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="namma-metro-fares-tickets.html">Fare slabs and fare tables</a> · <a href="how-to-use-namma-metro.html">First-time rider guide</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// 2. Majestic interchange
{
  const plats = [['Purple Line', 'Sir M. Visvesvaraya Station, Central College'], ['Purple Line', 'Krantivira Sangolli Rayanna Railway Station'], ['Green Line', 'Mantri Square Sampige Road'], ['Green Line', 'Chickpet']].map(([line, next]) => ({ line, next, ...getPlatformDetails(MAJESTIC, next) }));
  const fromMaj = TERMINALS.filter(t => t !== MAJESTIC);
  const lastAt = ['Purple Line', 'Green Line'].flatMap(line => lineKeys(line).map(k => ({ line, to: destOf(line, k), days: DAYS.map(([d, l]) => ({ l, ...stationDeps(MAJESTIC, line, k, d) })) })));
  const qa = [
    ['Do I need a new ticket to change lines at Majestic?', 'No. Changing between the Purple and Green Lines at Majestic is part of one trip. Stay inside the paid area and don\'t tap out; the fare is worked out from where you entered to where you exit.'],
    ['Which platform at Majestic goes to Whitefield?', `${plats[0].platform}, ${plats[0].direction.toLowerCase()}, by the platform layout this site uses. Always confirm on the signs above the platform.`],
    ['What time is the last train from Majestic?', `On Tuesday to Friday, by our estimate from BMRCL timetables: ${lastAt.map(x => `${x.line} towards ${shortStation(x.to)} about ${clock(x.days[1].last)}`).join('; ')}.`],
    ['Which metro station is next to KSR Bengaluru City railway station?', 'Krantivira Sangolli Rayanna Railway Station, one stop west of Majestic on the Purple Line, is the station named after the railway station. Majestic itself sits by the Kempegowda Bus Station.']
  ];
  pages.push({
    file: 'majestic-interchange-metro-guide.html',
    updated: GUIDE_UPDATED,
    title: 'Majestic Metro Interchange Guide: Platforms, Last Trains & Changing Lines | Bengaluru',
    description: 'How to change between the Purple and Green Lines at Majestic (Nadaprabhu Kempegowda) station: platform layout, last trains each day, stops and fares from Majestic to every line end.',
    h1: 'Majestic metro interchange: platforms, last trains and changing lines',
    lede: 'Nadaprabhu Kempegowda station, known to everyone as Majestic, is where the Purple and Green Lines cross underground. Most trips across the city pass through it. This guide covers which platform to use, how late you can change trains, and how far Majestic is from everywhere else.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>2</strong><span>lines: Purple and Green</span></div><div><strong>4</strong><span>platforms on two levels</span></div><div><strong>Underground</strong><span>phone GPS usually drops here</span></div><div><strong>${clock(Math.max(...lastAt.map(x => x.days[1].last)))}</strong><span>latest last train, Tue–Fri</span></div></div>
    <section><h2>Platform layout</h2><p>The Purple and Green Lines run at different levels at Majestic, one above the other. This is the layout the route finder uses. Platform numbers can change during works, so check the sign above the platform before you board.</p><div class="table-wrap"><table><thead><tr><th>Platform</th><th>Line</th><th>Direction</th><th>Next station</th></tr></thead><tbody>${plats.map(p => `<tr><td>${esc(p.platform)}</td><td>${p.line}</td><td>${esc(p.direction)}</td><td>${stationLink(p.next)}</td></tr>`).join('')}</tbody></table></div></section>
    <section><h2>How to change trains</h2><ol class="steps"><li><strong>Don't go through the gates.</strong> The change is inside the paid area. Tapping out would end your trip and charge you.</li><li><strong>Follow the colour of your next line.</strong> Signs are in purple and green and name the end station of each direction, not the next stop.</li><li><strong>Pick the direction by its end station.</strong> For the Purple Line that is Whitefield (Kadugodi) or Challaghatta; for the Green Line, Madavara or Silk Institute.</li><li><strong>Use the lift if you have luggage or a pram.</strong> The escalators between the levels are the busiest spot at rush hour.</li><li><strong>Check the platform screen</strong> for the next train before you settle in.</li></ol><p>At rush hour allow about five minutes for the change, more if you are carrying bags. The route finder adds five minutes for every change when it estimates your trip.</p></section>
    <section><h2>Last trains at Majestic, every day</h2><p>If your trip needs a change at Majestic late at night, the train you change onto must still be running when you get there. These are our estimates from BMRCL's end-of-line timetables plus about two minutes a stop. Arrive a few minutes early.</p><div class="table-wrap"><table><thead><tr><th>Line and direction</th>${DAYS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${lastAt.map(x => `<tr><td>${x.line} towards ${esc(shortStation(x.to))}</td>${x.days.map(d => `<td>${clock(d.last)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p>First trains reach Majestic later than they leave the ends of the lines too. On Sunday the first trains are about two hours later than on weekdays.</p><div class="table-wrap"><table><thead><tr><th>Line and direction</th>${DAYS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${lastAt.map(x => `<tr><td>${x.line} towards ${esc(shortStation(x.to))}</td>${x.days.map(d => `<td>${clock(d.first)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
    <section><h2>From Majestic to the end of every line</h2><p>Stops, estimated time and token fare from Majestic to each line's end station. Times allow two and a half minutes a stop and five minutes for each change.</p><div class="table-wrap"><table><thead><tr><th>To</th><th>Lines</th><th>Stops</th><th>About</th><th>Fare</th></tr></thead><tbody>${fromMaj.map(t => `<tr><td>${stationLink(t)}</td><td>${tripLines(MAJESTIC, t)}</td><td>${tripStops(MAJESTIC, t)}</td><td>${tripMins(MAJESTIC, t)} min</td><td>₹${tripFare(MAJESTIC, t)}</td></tr>`).join('')}</tbody></table></div></section>
    <section><h2>Railway station and bus station</h2><p>Majestic sits by the Kempegowda Bus Station, Bengaluru's main city and long-distance bus hub. For KSR Bengaluru City railway station, the Purple Line's next stop west, ${stationLink('Krantivira Sangolli Rayanna Railway Station')}, is named after the railway station. Look for the station maps near the gates: they show which exit leads where, and picking the right one can save a long walk in a busy area.</p></section>
    <section><h2>Underground tips</h2><ul><li>Phone GPS usually stops working underground. The route finder keeps counting stations from the train's stops when it loses GPS, so a live journey keeps going through Majestic.</li><li>Mobile data can be patchy on the platforms. Buy your QR ticket before you go down.</li><li>Majestic is one of the busiest stations at rush hour. If you are not in a hurry, travelling a little before or after the peak makes the change much easier.</li></ul></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="purple-line.html">Purple Line</a> · <a href="green-line.html">Green Line</a> · <a href="namma-metro-first-and-last-train-timings.html">First and last trains at every station</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// 3. Parking
{
  const pinkParking = ['Tavarekere', 'IIM Bangalore', 'Hulimavu', 'Kalena Agrahara'];
  const ends = TERMINALS.filter(t => t !== RV_ROAD);
  const qa = [
    ['What are the parking charges at Namma Metro stations?', 'Rates reported for BMRCL\'s parking tenders are: two-wheelers ₹15 for the first four hours, ₹5 for each extra hour, up to ₹30 a day; cars ₹30 for the first four hours, ₹10 for each extra hour, up to ₹60 a day. The rate at a station is set by its parking contract, so check the board at the entrance.'],
    ['Can I park overnight at a metro station?', 'BMRCL\'s draft parking policy allows parking from 5 AM until shortly after the last train and does not allow overnight parking. Don\'t plan on leaving a vehicle overnight.'],
    ['Is there cycle parking at metro stations?', 'Yes. A January 2026 report gave cycle parking charges of ₹1 an hour, up to ₹10 a day, and BMRCL has also made cycle parking free at nine stations.'],
    ['Do Pink Line stations have parking?', 'BMRCL has invited bids for two-wheeler parking at Tavarekere, IIM Bangalore, Hulimavu and Kalena Agrahara. Check at the station whether it has opened.']
  ];
  pages.push({
    file: 'namma-metro-parking-stations-charges.html',
    updated: GUIDE_UPDATED,
    title: 'Namma Metro Parking Charges: Bike, Car & Cycle Rates and Park-and-Ride Tips | Bengaluru',
    description: 'Namma Metro parking charges for two-wheelers, cars and cycles, parking hours, the no-overnight rule, Pink Line parking plans, and how to plan a park-and-ride commute with first and last trains.',
    h1: 'Namma Metro parking: charges, hours and park-and-ride tips',
    lede: 'Riding a bike or driving to a metro station and taking the train the rest of the way can beat Bengaluru traffic, but parking is only at some stations and the rules differ from station to station. Here is what BMRCL has announced, and how to plan around it.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>₹15 / ₹30</strong><span>two-wheeler: first 4 hours / day cap</span></div><div><strong>₹30 / ₹60</strong><span>car: first 4 hours / day cap</span></div><div><strong>₹1 an hour</strong><span>cycle, up to ₹10 a day</span></div><div><strong>No overnight</strong><span>under the draft parking policy</span></div></div>
    <section><h2>Parking charges</h2><p>These are the rates reported for BMRCL's recent parking tenders. Each station's lot is run under its own contract, so the board at the lot entrance is the final word.</p><div class="table-wrap"><table><thead><tr><th>Vehicle</th><th>First 4 hours</th><th>Each extra hour</th><th>Most per day</th></tr></thead><tbody><tr><td>Two-wheeler</td><td>₹15</td><td>₹5</td><td>₹30</td></tr><tr><td>Car or jeep</td><td>₹30</td><td>₹10</td><td>₹60</td></tr><tr><td>Cycle</td><td colspan="2">₹1 an hour</td><td>₹10</td></tr></tbody></table></div><p>For a typical office day of nine to ten hours, that works out to ₹30 for a bike and ₹60 for a car at the day cap. Over 22 working days, that is about ₹660 for a bike or ₹1,320 for a car, on top of the train fare.</p></section>
    <section><h2>Parking hours</h2><p>BMRCL's draft parking policy lets vehicles in from 5 AM until shortly after the last train, and does not allow overnight parking. If you might come back on the last train, check the closing time on the board when you park: a vehicle locked in overnight is a problem you don't want.</p></section>
    <section><h2>Which stations have parking</h2><p>Parking is at selected stations, usually where BMRCL had land beside the station, and new lots open as contracts are awarded. Some stations have no parking at all, and in some areas the police fine vehicles parked on the road outside the station. Before you start a park-and-ride routine, visit the station once and check that there is a lot, its hours and whether it fills up early.</p><p>On the new Pink Line, BMRCL has invited bids for two-wheeler parking at ${pinkParking.map(stationLink).join(', ')}. BMRCL has also made cycle parking free at nine stations to encourage cycling to the metro.</p></section>
    <section><h2>Planning a park-and-ride commute</h2><p>Parking at the end of a line means you always get on an empty train and can usually find a seat. The table below shows the first and last weekday train from each line's end station, with the stops and fare to Majestic, to help you compare.</p><div class="table-wrap"><table><thead><tr><th>Park at</th><th>First train (Tue–Fri)</th><th>Last train (Tue–Fri)</th><th>Stops to Majestic</th><th>Fare to Majestic</th></tr></thead><tbody>${ends.map(t => { const line = linesAt(t)[0]; const k = lineKeys(line).find(key => DIRECTION_ORIGIN_TERMINALS[key] === t); const d = k ? stationDeps(t, line, k, 'weekday') : null; return `<tr><td>${stationLink(t)}</td><td>${d ? clock(d.first) : '—'}</td><td>${d ? clock(d.last) : '—'}</td><td>${tripStops(t, MAJESTIC)}</td><td>₹${tripFare(t, MAJESTIC)}</td></tr>`; }).join('')}</tbody></table></div><p>Remember that the last train from the city back to your parking station leaves the centre later than the last train leaves the end of the line, but you still need to catch it before the lot closes.</p></section>
    <section><h2>Tips</h2><ul><li>Keep the parking slip or the app receipt until you leave the lot.</li><li>Lots near offices and markets fill early on weekdays. Arriving before 9 AM is safer.</li><li>Don't leave helmets or valuables on the vehicle.</li><li>If a lot is full, don't park on the road outside: fines and towing are common near busy stations.</li></ul></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="namma-metro-first-and-last-train-timings.html">First and last trains at every station</a> · <a href="namma-metro-fares-tickets.html">Fares</a> · <a href="index.html">Find your nearest station</a></p></section>`
  });
}

// 4. Luggage and rules
{
  const longTrips = [[MAJESTIC, 'Whitefield (Kadugodi)'], [MAJESTIC, 'Electronic City'], ['Krantivira Sangolli Rayanna Railway Station', 'K. R. Pura'], ['Yeshwanthpur', MAJESTIC]];
  const qa = [
    ['Is there a weight limit for luggage on Namma Metro?', 'The 2011 Bangalore Metro Railway (Carriage and Ticket) Rules set a 15 kg limit, but BMRCL\'s later order on luggage dropped the weight limit. What matters now is size: one bag that fits through the security scanner is free.'],
    ['Is there a luggage charge on Namma Metro?', 'Yes, for oversized bags. Reports from 2025 describe a ₹30 charge for luggage that does not fit through the standard scanner. A normal bag or suitcase that fits the scanner is free.'],
    ['Can I carry alcohol on Namma Metro?', 'No. Alcohol is on BMRCL\'s prohibited list. BMRCL has discussed allowing sealed bottles, but no change had been approved in the reports we checked.'],
    ['Can I carry meat or fish?', 'Yes, if it is properly packed so it does not leak or smell, according to BMRCL\'s clarification.']
  ];
  pages.push({
    file: 'namma-metro-luggage-travel-rules-penalties.html',
    updated: GUIDE_UPDATED,
    title: 'Namma Metro Luggage Rules: Bag Size, ₹30 Big-Bag Charge & Prohibited Items | Bengaluru',
    description: 'What luggage you can take on Namma Metro: the scanner-size rule, the ₹30 charge for oversized bags, the 58 prohibited items, alcohol and meat rules, and tips for travelling with suitcases.',
    h1: 'Namma Metro luggage rules and prohibited items',
    lede: 'Most riders carry a backpack or an office bag and never think about luggage rules. They matter when you are heading to the railway station, the bus station or the airport bus with a suitcase. Here is what BMRCL allows, what it charges, and what it bans.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>1 bag</strong><span>free if it fits the scanner</span></div><div><strong>₹30</strong><span>reported charge for an oversized bag</span></div><div><strong>58</strong><span>prohibited items</span></div><div><strong>No alcohol</strong><span>on trains or in stations</span></div></div>
    <section><h2>How much luggage you can take</h2><p>The original 2011 Bangalore Metro Railway (Carriage and Ticket) Rules limited passengers to 15 kg of luggage. BMRCL's later luggage order dropped that weight limit. The test now is size: every bag goes through the X-ray scanner at the security check, and one bag that fits through it travels free.</p><p>Bags that are too big for the scanner are treated as oversized. Reports from 2025 describe a ₹30 charge for them. Exactly what counts as oversized has not been spelt out clearly, so a very large suitcase or a big carton may be charged or refused at the discretion of station staff. If you are unsure, ask at the customer care desk before you buy a ticket.</p></section>
    <section><h2>Prohibited items</h2><p>BMRCL's list has 58 prohibited items, grouped into categories:</p><ul><li><strong>Explosives and fireworks</strong>, including crackers.</li><li><strong>Firearms and weapons</strong>.</li><li><strong>Sharp tools and objects</strong> that could injure other passengers.</li><li><strong>Hazardous chemicals</strong>, such as acids and corrosive substances.</li><li><strong>Inflammable materials</strong>, such as fuel and gas cylinders.</li><li><strong>Alcohol.</strong> BMRCL has discussed allowing sealed bottles, but in the reports we checked no change had been approved.</li></ul><p>Meat and fish are allowed if they are properly packed and don't leak or smell. If security finds a prohibited item, you will be asked to leave it behind or not travel.</p></section>
    <section><h2>Travelling with a suitcase</h2><p>Many luggage trips start or end at the railway and bus stations in the city centre. The table shows some common ones, with stops and estimated fares, so you can judge how long you will be holding your bag.</p><div class="table-wrap"><table><thead><tr><th>Trip</th><th>Lines</th><th>Stops</th><th>About</th><th>Fare</th></tr></thead><tbody>${longTrips.map(([a, b]) => `<tr><td>${stationLink(a)} to ${stationLink(b)}</td><td>${tripLines(a, b)}</td><td>${tripStops(a, b)}</td><td>${tripMins(a, b)} min</td><td>₹${tripFare(a, b)}</td></tr>`).join('')}</tbody></table></div><ul><li>Avoid the morning and evening rush if you can. Trains are packed and there is no luggage space.</li><li>Use the lifts rather than escalators with a heavy case.</li><li>Stand near the doors only if you are getting off soon. Otherwise move the bag out of the doorway so people can get on and off.</li><li>Keep your bag with you at all times. Unattended bags are treated as a security threat.</li></ul></section>
    <section><h2>Rules on the train</h2><ul><li>The first coach in the direction of travel is reserved for women. Look for the pink signs on the platform.</li><li>Seats for senior citizens, people with disabilities and pregnant women are marked.</li><li>Eating on trains isn't allowed. Keep music and videos on headphones.</li><li>Don't hold the doors. Trains leave on time, and the next one is usually only a few minutes away.</li></ul></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="how-to-use-namma-metro.html">First-time rider guide</a> · <a href="majestic-interchange-metro-guide.html">Majestic interchange</a> · <a href="bengaluru-airport-metro-feeder-bus-guide.html">Getting to the airport</a></p></section>`
  });
}

// 5. Airport
{
  const toMaj = TERMINALS.filter(t => t !== MAJESTIC);
  const qa = [
    ['Can I go to Bengaluru airport by metro?', 'Not yet. The airport line, Phase 2B of the Blue Line from KR Puram via Hebbal to the airport, began trial runs in November 2026, and reports point to the airport section opening in 2027. Until then the usual way is the metro to Majestic or Electronic City and then a BMTC Vayu Vajra airport bus.'],
    ['Which Vayu Vajra bus goes from Majestic to the airport?', 'KIA-9 runs between the Kempegowda Bus Station at Majestic and the airport. Reports in 2025–26 give the full fare as about ₹290–₹300, including the expressway toll, and BMTC says the fare is the same to both terminals.'],
    ['Is there an airport bus from Electronic City?', 'Yes, KIA-8 serves Electronic City. Electronic City station is on the Yellow Line.'],
    ['How long is the airport metro line?', 'Phase 2B, from KR Puram to the airport via Hebbal, is about 38.4 km. With Phase 2A from Central Silk Board to KR Puram, the whole Blue Line is about 58 km.']
  ];
  pages.push({
    file: 'bengaluru-airport-metro-feeder-bus-guide.html',
    updated: GUIDE_UPDATED,
    title: 'Bengaluru Airport by Metro + Vayu Vajra Bus: KIA-9 from Majestic, Blue Line Status',
    description: 'How to reach Kempegowda International Airport using Namma Metro and BMTC Vayu Vajra buses (KIA-9 from Majestic, KIA-8 from Electronic City), fares, and the latest on the Blue Line airport metro.',
    h1: 'Bengaluru airport by metro and bus',
    lede: 'There is no metro to Kempegowda International Airport yet. The cheapest reliable way for most people is the metro to Majestic or Electronic City, then a BMTC Vayu Vajra airport bus. Here is how to put the two together, and where the airport metro stands.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>Not yet</strong><span>direct metro to the airport</span></div><div><strong>KIA-9</strong><span>Vayu Vajra from Majestic</span></div><div><strong>~₹290–300</strong><span>reported KIA-9 full fare, toll included</span></div><div><strong>2027</strong><span>reported target for the airport line</span></div></div>
    <section><h2>The airport metro: where it stands</h2><p>The airport will be served by the Blue Line. Phase 2A runs from Central Silk Board to KR Puram along the Outer Ring Road. Phase 2B, the Airport Metro Line, runs about 38.4 km from KR Puram via Hebbal to the airport. Together they make a line of about 58 km.</p><p>Trial runs began on the airport section in November 2026. Target dates for opening have moved several times. The most recent reports we found point to 2027 for the airport section, with no confirmed date. We will update this page when BMRCL announces one.</p></section>
    <section><h2>Option 1: metro to Majestic, then KIA-9</h2><p>KIA-9 runs between the Kempegowda Bus Station at Majestic and the airport. Majestic metro station is beside the bus station, so this works from anywhere on the Purple or Green Line. Reports from 2025–26 give the full fare as about ₹290–₹300, and the fare includes the toll on the airport expressway. BMTC says the fare is the same to both terminals. Check the current fare and the timetable in BMTC's app before you go, especially for an early flight.</p><p>The table shows the metro part of the trip from the end of every line to Majestic.</p><div class="table-wrap"><table><thead><tr><th>From</th><th>Lines</th><th>Stops</th><th>About</th><th>Metro fare</th></tr></thead><tbody>${toMaj.map(t => `<tr><td>${stationLink(t)}</td><td>${tripLines(t, MAJESTIC)}</td><td>${tripStops(t, MAJESTIC)}</td><td>${tripMins(t, MAJESTIC)} min</td><td>₹${tripFare(t, MAJESTIC)}</td></tr>`).join('')}</tbody></table></div></section>
    <section><h2>Option 2: Yellow Line to Electronic City, then KIA-8</h2><p>If you live in the south-east, Vayu Vajra route KIA-8 serves Electronic City, and ${stationLink('Electronic City')} is on the Yellow Line. From RV Road it is ${tripStops(RV_ROAD, 'Electronic City')} stops (about ₹${tripFare(RV_ROAD, 'Electronic City')}); from Jayadeva Hospital, where the Pink Line meets the Yellow Line, ${tripStops('Jayadeva Hospital', 'Electronic City')} stops (about ₹${tripFare('Jayadeva Hospital', 'Electronic City')}). Check where the KIA-8 stop is relative to the metro station before relying on it.</p></section>
    <section><h2>Timing an early flight</h2><p>The first metro trains are the main limit for early flights. On Tuesday to Friday the first train reaches Majestic at about ${clock(Math.min(...['Purple Line', 'Green Line'].flatMap(l => lineKeys(l).map(k => stationDeps(MAJESTIC, l, k, 'weekday').first))))}, and on Sundays not until about ${clock(Math.min(...['Purple Line', 'Green Line'].flatMap(l => lineKeys(l).map(k => stationDeps(MAJESTIC, l, k, 'sunday').first))))}. Mondays start earlier. The <a href="namma-metro-first-and-last-train-timings.html">first and last train tables</a> give the time at your own station. For a flight before about 9 AM on a Sunday, the metro may not get you to the bus in time, so plan another way to Majestic.</p></section>
    <section><h2>Luggage</h2><p>One bag that fits through the metro security scanner is free; oversized bags have been reported to cost ₹30. Avoid rush hour with a big suitcase. See the <a href="namma-metro-luggage-travel-rules-penalties.html">luggage guide</a>.</p></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="majestic-interchange-metro-guide.html">Majestic interchange</a> · <a href="metro-feeder-buses-mf-routes-bangalore.html">Metro feeder buses</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// 6. Feeder buses
{
  const reported = [
    ['MF-14A', 'Rajarajeshwari Nagar', 'Thalaghattapura (Green Line)', 'Reported February 2025'],
    ['MF-40B', 'Jnanabharathi', 'Gollarahatti', 'Reported February 2026'],
    ['MF-18 J', 'Jayadeva Hospital', 'Uttarahalli', 'Proposed for the Pink Line'],
    ['MF-18 JT', 'Jayadeva Hospital', 'Tavarekere', 'Proposed for the Pink Line'],
    ['MF-18 JP', 'Jayadeva Hospital', 'Ring route via IIM Bangalore', 'Proposed for the Pink Line']
  ];
  const qa = [
    ['What is an MF bus in Bengaluru?', 'MF stands for Metro Feeder. These BMTC bus routes start or end at a metro station and cover the last few kilometres to areas the metro doesn\'t reach.'],
    ['How many metro feeder routes does BMTC run?', 'An August 2025 report said BMTC ran 214 services on 45 metro feeder routes, about 2,750 trips a day carrying more than 1.2 lakh passengers. Routes are added and changed often.'],
    ['Are there feeder buses on the Yellow and Pink Lines?', 'Yes. In August 2025 BMTC put 12 buses on four Yellow Line feeder routes, 96 trips a day. For the Pink Line, BMTC proposed five feeder routes, and existing feeder services already reached Jayadeva Hospital, IIM Bangalore, JP Nagar 4th Phase and Hulimavu.'],
    ['How do I find the feeder bus timetable?', 'BMTC has put QR codes at metro station bus stops and inside trains. Scanning one shows the schedule and live tracking for the buses.']
  ];
  pages.push({
    file: 'metro-feeder-buses-mf-routes-bangalore.html',
    updated: GUIDE_UPDATED,
    title: 'Bengaluru Metro Feeder Buses (MF Routes): How They Work, Pink & Yellow Line Routes',
    description: 'BMTC metro feeder (MF) buses: how many routes run, the Yellow Line and Pink Line feeder routes, how to find live timings with station QR codes, and how to plan the last mile from a metro station.',
    h1: 'Namma Metro feeder buses (MF routes)',
    lede: 'A metro station is rarely right outside your door or your office. BMTC\'s Metro Feeder buses, numbered with an MF prefix, start at metro stations and cover that last stretch. Here is how the network works and how to find the right bus.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>45</strong><span>feeder routes (Aug 2025)</span></div><div><strong>2,750</strong><span>trips a day</span></div><div><strong>1.2 lakh+</strong><span>riders a day</span></div><div><strong>QR codes</strong><span>at stations for live timings</span></div></div>
    <section><h2>How metro feeder buses work</h2><p>Feeder routes are ordinary BMTC bus routes planned around a metro station. They carry an MF prefix, for example MF-14A, and run between the station and nearby neighbourhoods, tech parks or bus terminals that the metro doesn't reach. You pay for the bus separately from the metro, as on any BMTC bus.</p><p>The network is large and changes often. An August 2025 report said BMTC ran 214 services on 45 feeder routes, about 2,750 trips a day carrying more than 1.2 lakh passengers. A later report counted feeder services at 54 stations across the Green, Purple and Yellow Lines. Because routes are added and changed, we don't print a full route list here: it would go out of date. Use BMTC's app or the station QR codes for the current one.</p></section>
    <section><h2>Finding the right bus</h2><ol class="steps"><li><strong>Scan the QR code.</strong> BMTC has put QR codes at metro station bus stops and inside trains. They show the schedule and live tracking for the buses.</li><li><strong>Check the BMTC app</strong> for routes from your station before you travel, especially for an evening return when buses may be less frequent.</li><li><strong>Ask at the stop.</strong> Feeder buses usually wait at a marked bay outside one of the station exits.</li></ol></section>
    <section><h2>Feeder routes in recent reports</h2><p>A few routes from BMTC announcements reported in the news. Check that a route is still running before you depend on it.</p><div class="table-wrap"><table><thead><tr><th>Route</th><th>Metro station</th><th>Goes to</th><th>Status</th></tr></thead><tbody>${reported.map(([r, s, to, st]) => `<tr><td>${r}</td><td>${stationLink(s)}</td><td>${esc(to)}</td><td>${st}</td></tr>`).join('')}</tbody></table></div></section>
    <section><h2>Yellow Line and Pink Line</h2><p>When the Yellow Line opened, BMTC added feeder buses for it: in August 2025 it put 12 buses on four routes, making 96 trips a day. The Yellow Line runs through areas like Electronic City and Bommasandra where offices are spread out, so feeder buses matter there.</p><p>For the Pink Line, which opened between Kalena Agrahara and Tavarekere on 13 November 2026, BMTC proposed five feeder routes centred on ${stationLink('Jayadeva Hospital')}, the change station to the Yellow Line. Existing feeder services already reached Jayadeva Hospital, IIM Bangalore, JP Nagar 4th Phase and Hulimavu.</p></section>
    <section><h2>Planning the last mile</h2><p>Before choosing a feeder bus, check whether a different metro station would put you closer. The <a href="index.html">route finder</a> finds the nearest station to any landmark. If the nearest station is more than a couple of kilometres away, a feeder bus is usually cheaper than an auto, especially at rush hour.</p><p>Remember that the bus and metro timetables are separate. If you are returning late, the last feeder bus can leave before the last train arrives. Check both.</p></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="bengaluru-airport-metro-feeder-bus-guide.html">Airport by metro and bus</a> · <a href="namma-metro-parking-stations-charges.html">Station parking</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// 7. Lost and found
{
  const qa = [
    ['What should I do if I leave something on a Namma Metro train?', 'Tell the staff at the nearest station straight away, with the line, the direction, the time and roughly which coach you were in. The sooner staff know, the better the chance the item is found before the train reaches the end of the line.'],
    ['Is there an online lost and found for Namma Metro?', 'Yes. The BMRCL website has a lost and found section under Travel Info, where you choose the type of item and the station and give your details. If BMRCL officials have found it, they contact you to verify and return it.'],
    ['What is the BMRCL customer care number?', 'BMRCL\'s toll-free customer support number is 1800 425 12345.'],
    ['What happens to items nobody claims?', 'BMRCL auctions unclaimed lost property. News reports said these auctions raised over ₹7.4 lakh in five years.']
  ];
  const ends = ['Purple Line', 'Green Line', 'Yellow Line', 'Pink Line'].flatMap(line => lineKeys(line).map(k => ({ line, to: destOf(line, k) })));
  pages.push({
    file: 'namma-metro-lost-and-found-helpline.html',
    updated: GUIDE_UPDATED,
    title: 'Namma Metro Lost and Found: How to Get Your Things Back | Bengaluru Metro',
    description: 'Left a phone, bag or laptop on Namma Metro? What to do first, how BMRCL\'s online lost and found works, the toll-free helpline 1800 425 12345, and how long trains take to reach the end of the line.',
    h1: 'Namma Metro lost and found: how to get your things back',
    lede: 'Phones, bags, laptops and umbrellas are left on Namma Metro trains every day, and a lot of them are handed back. What you do in the first few minutes makes the biggest difference. Here is the order to do things in.',
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>1800 425 12345</strong><span>BMRCL toll-free customer support</span></div><div><strong>Online</strong><span>lost and found on the BMRCL website</span></div><div><strong>Act fast</strong><span>before the train reaches the end</span></div><div><strong>ID needed</strong><span>to collect your item</span></div></div>
    <section><h2>Step 1: tell station staff at once</h2><p>Get off at the next station if you are still on the train, or stay at the station where you got off, and go to the customer care desk or any staff member. Tell them:</p><ul><li>the line and direction (the end station the train was heading to)</li><li>the time you got off</li><li>roughly where you sat: front, middle or back of the train</li><li>what the item looks like</li></ul><p>Staff can pass the details along the line so the train can be checked, often at the end station where everyone gets off.</p></section>
    <section><h2>How long until the train reaches the end</h2><p>Most trains run to the end of the line before turning back, and that is where they are most easily checked. This table shows how many stops each line has from end to end, and about how long a train takes to cover them, so you can tell staff where the train is likely to be.</p><div class="table-wrap"><table><thead><tr><th>Line</th><th>Towards</th><th>Stops end to end</th><th>About</th></tr></thead><tbody>${ends.map(e => { const n = lineOrder(e.line).length - 1; return `<tr><td>${e.line}</td><td>${stationLink(e.to)}</td><td>${n}</td><td>${n * 2} min</td></tr>`; }).join('')}</tbody></table></div></section>
    <section><h2>Step 2: report it online</h2><p>If the item isn't found straight away, file a report on the BMRCL website. The lost and found section is under Travel Info: you choose the type of item and the station and enter your details. If BMRCL officials find the item, they contact you to check the details and arrange its return. You can also call BMRCL's toll-free customer support on <strong>1800 425 12345</strong>.</p></section>
    <section><h2>Step 3: collecting your item</h2><p>Carry a government photo ID and anything that proves the item is yours: unlocking a phone, a matching serial number, or describing what is inside a bag. Staff need to be sure they are giving it to the right person.</p></section>
    <section><h2>If it isn't found</h2><p>Unclaimed items are eventually auctioned by BMRCL; news reports said these auctions raised over ₹7.4 lakh in five years. If you lost a phone, also block your SIM and use your phone's find-my-device service. For a lost wallet, block your cards with your bank first, then follow up with BMRCL.</p></section>
    <section><h2>Avoiding it in the first place</h2><ul><li>Keep bags on your lap or between your feet, not on the floor by the door.</li><li>Before getting off, check the seat and the rack behind you. Umbrellas on rainy days are the most common thing left behind.</li><li>Put a contact number inside your bag and on a sticker on your laptop.</li></ul></section>
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="how-to-use-namma-metro.html">First-time rider guide</a> · <a href="contact.html">Contact this site</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// 8. Station-by-Station First and Last Train Timings (all from BMRC_TIMETABLES)
{
  const ends = Object.keys(LINE_PAGE).flatMap(line => lineKeys(line).map(k => ({ line, from: DIRECTION_ORIGIN_TERMINALS[k], to: destOf(line, k), k })));
  const dayFirst = d => Math.min(...ends.map(e => BMRC_TIMETABLES[e.line][d][e.k][0][0]));
  const dayLast = d => Math.max(...ends.map(e => { const b = BMRC_TIMETABLES[e.line][d][e.k]; return b[b.length - 1][1]; }));
  const majestic = ['Purple Line', 'Green Line'].flatMap(line => lineKeys(line).map(k => ({ line, to: destOf(line, k), ...stationDeps(MAJESTIC, line, k, 'weekday') })));
  const qa = [
    ['What time does the first Namma Metro train start?', `On Tuesday to Friday the earliest train leaves the end of a line at ${clock(dayFirst('weekday'))}. Mondays start earlier, at ${clock(dayFirst('monday'))} on the earliest line, and Sundays later, at ${clock(dayFirst('sunday'))}. Each line and station is different: see the tables on this page.`],
    ['What time is the last metro in Bengaluru?', `On Tuesday to Friday the last trains leave the ends of the lines between ${clock(Math.min(...ends.map(e => { const b = BMRC_TIMETABLES[e.line].weekday[e.k]; return b[b.length - 1][1]; })))} and ${clock(dayLast('weekday'))}. Stations along the line see the last train later than that.`],
    ['What time is the last train from Majestic?', `On Tuesday to Friday, by our estimate: ${majestic.map(m => `${m.line} towards ${shortStation(m.to)} about ${clock(m.last)}`).join('; ')}.`],
    ['Does Namma Metro run late for events?', 'BMRCL sometimes extends service for big events such as New Year\'s Eve or cricket matches. It announces these on bmrc.co.in and its social media; this page shows only the regular timetable.']
  ];
  pages.push({
    file: 'namma-metro-first-and-last-train-timings.html',
    updated: '2026-12-05',
    title: 'Namma Metro First & Last Train Timings: Every Station, Every Line | Bengaluru',
    description: 'First and last train at every Bengaluru metro station on the Purple, Green, Yellow and Pink lines, in both directions, for weekdays and Sundays, from BMRCL timetables.',
    h1: 'Namma Metro first and last train at every station',
    lede: `When the first and last trains reach your station depends on the line, the direction and the day. These tables work it out for every station from BMRCL's published end-of-line timetables, adding about two minutes for each stop along the way.`,
    schema: [faq(qa)],
    body: `
    <div class="stats"><div><strong>${clock(dayFirst('monday'))}</strong><span>earliest first train (Monday)</span></div><div><strong>${clock(dayFirst('weekday'))}</strong><span>earliest first train, Tue–Fri</span></div><div><strong>${clock(dayFirst('sunday'))}</strong><span>first train, Sunday</span></div><div><strong>${clock(dayLast('weekday'))}</strong><span>latest last train from a line end, Tue–Fri</span></div></div>
    <section><h2>First and last train from each end of the line</h2><p>These are the times in BMRCL's timetable for trains leaving the terminal station. Everything else on this page is worked out from them.</p><div class="table-wrap"><table><thead><tr><th>Line</th><th>From</th><th>Towards</th>${DAYS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${ends.map(e => `<tr><td>${e.line.replace(' Line', '')}</td><td>${esc(shortStation(e.from))}</td><td>${esc(shortStation(e.to))}</td>${DAYS.map(([d]) => { const b = BMRC_TIMETABLES[e.line][d][e.k]; return `<td>${clock(b[0][0])} – ${clock(b[b.length - 1][1])}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>
    <section><h2>How the station times are worked out</h2><p>Trains take roughly two minutes from one station to the next, including the stop. So if the first train leaves the end of the line at 5:00 AM, a station ten stops along sees it at about 5:20 AM. The last train works the same way. Real running times vary by a minute or two, so be on the platform a few minutes early, especially for the last train.</p><p>If your trip needs a change of line, the last train that gets you home is the one that still meets the last train on your second line. At Majestic on Tuesday to Friday the last trains are about ${majestic.map(m => `${clock(m.last)} on the ${m.line} towards ${esc(shortStation(m.to))}`).join(', ')}.</p></section>
    ${Object.keys(LINE_PAGE).map(line => `<section><h2>${line}: Tuesday to Friday</h2>${stationTimesTable(line)}<h3>${line}: Sunday</h3>${stationTimesTable(line, 'sunday')}<p><a href="${LINE_PAGE[line]}">More about the ${line} →</a></p></section>`).join('')}
    ${faqHtml(qa)}
    <section><h2>Related guides</h2><p><a href="namma-metro-timings.html">Frequency on every line and day</a> · <a href="how-to-use-namma-metro.html">First-time rider guide</a> · <a href="index.html">Route finder</a></p></section>`
  });
}

// ---------- Station pages ----------
{
  const HUBS = [MAJESTIC, 'MG Road', 'Whitefield (Kadugodi)', 'Indiranagar', 'Yeshwanthpur', 'Central Silk Board', 'Electronic City', 'Silk Institute', 'Jayanagar', 'Kengeri'];
  const DAY_ROWS = [['monday', 'Monday'], ['weekday', 'Tue–Fri'], ['saturday', 'Saturday'], ['sunday', 'Sunday']];
  const aliasesOf = name => Object.entries(STATION_ALIASES).filter(([a, to]) => to === name && !name.toLowerCase().replace(/[()]/g, '').includes(a.toLowerCase().replace(/[()]/g, ''))).map(([a]) => a);
  const shortName = name => name === MAJESTIC ? 'Majestic' : name === RV_ROAD ? 'RV Road' : name;
  const badge = line => `<span class="badge ${LINE_CLS[line]}">${line}</span>`;
  const join = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

  // Train directions at a station, with first and last departures per day. Times are the
  // end-of-line timetable plus 2 min a stop, the same estimate the route finder uses.
  function directionsAt(name, line) {
    const keys = Object.keys(BMRC_TIMETABLES[line].weekday);
    return keys.flatMap(key => {
      const origin = DIRECTION_ORIGIN_TERMINALS[key];
      const dest = DIRECTION_ORIGIN_TERMINALS[keys.find(k => k !== key)];
      if (name === dest) return [];
      const travel = (findShortestPath(origin, name).length - 1) * 2;
      const days = DAY_ROWS.map(([day, label]) => {
        const deps = getDayDepartures(BMRC_TIMETABLES[line][day][key], travel);
        return { label, first: Math.min(...deps), last: Math.max(...deps) };
      });
      return [{ line, dest, days, peak: Math.min(...BMRC_TIMETABLES[line].weekday[key].map(b => b[2])) }];
    });
  }

  const all = Object.keys(STATIONS).sort((a, b) => a.localeCompare(b));
  for (const name of all) {
    const st = STATIONS[name];
    const lines = linesAt(name);
    if (!lines.length) continue;
    const dirs = lines.flatMap(line => directionsAt(name, line));
    const weekday = dirs.map(d => d.days[1]);
    const first = Math.min(...weekday.map(d => d.first));
    const last = Math.max(...weekday.map(d => d.last));
    const neighbours = ADJACENCY[name];
    const under = UNDERGROUND.has(name);
    const aka = aliasesOf(name);
    const lineText = join(lines.map(l => `the <a href="${LINE_PAGE[l]}">${l}</a>`));
    const hubs = HUBS.filter(h => h !== name).slice(0, 8);
    const trips = hubs.map(h => {
      const path = findShortestPath(name, h);
      const lg = legs(path);
      return { to: h, stops: path.length - 1, lines: lg.map(l => l.line.replace(' Line', '')).join(' → '), mins: (path.length - 1) * 2 + (lg.length - 1) * 5, fare: fareFor(pathKm(path)) };
    });
    const nearby = all.filter(o => o !== name && !neighbours.includes(o))
      .map(o => ({ o, km: getDistanceInKm(st.lat, st.lng, STATIONS[o].lat, STATIONS[o].lng) }))
      .filter(x => x.km <= 1.5).sort((a, b) => a.km - b.km).slice(0, 4);

    const timingTables = dirs.map(d => `<h3>${esc(d.line)} towards ${esc(d.dest)}</h3><div class="table-wrap"><table><thead><tr><th>Day</th><th>First train</th><th>Last train</th></tr></thead><tbody>${d.days.map(x => `<tr><td>${x.label}</td><td>${clock(x.first)}</td><td>${clock(x.last)}</td></tr>`).join('')}</tbody></table></div><p>At the busiest times a train comes about every ${d.peak} minutes.</p>`).join('');
    const firstDir = dirs[0];
    const qa = [
      [`What time is the first metro from ${shortName(name)}?`, `On Tuesday to Friday the first train leaves ${shortName(name)} at about ${clock(first)}. ${dirs.map(d => `Towards ${d.dest}: about ${clock(d.days[1].first)} on weekdays and ${clock(d.days[3].first)} on Sundays.`).join(' ')}`],
      [`What time is the last metro from ${shortName(name)}?`, `On Tuesday to Friday the last train leaves ${shortName(name)} at about ${clock(last)}. ${dirs.map(d => `Towards ${d.dest}: about ${clock(d.days[1].last)}.`).join(' ')}`],
      [`Which metro line is ${shortName(name)} on?`, lines.length > 1 ? `${name} is an interchange between the ${join(lines)}. You can change trains here without leaving the paid area.` : `${name} is on the ${lines[0]}. The stations next to it are ${join(neighbours)}.`],
      [`How much is the metro fare from ${shortName(name)} to ${shortName(trips[0].to)}?`, `About ₹${trips[0].fare} for ${trips[0].stops} stops, by our estimate from BMRCL distance slabs. Smart card users get a discount.`]
    ];
    if (under) qa.push([`Is ${shortName(name)} metro station underground?`, `Yes. ${name} is one of the underground stations in central Bengaluru, so phone GPS usually drops on the platform.`]);

    pages.push({
      file: stationSlug(name),
      updated: STATION_UPDATED,
      robots: 'noindex, follow',
      title: `${shortName(name)} Metro Station: Timings, Line & Fares | Namma Metro Bengaluru`,
      description: `${name} metro station on Bengaluru's ${join(lines)}: first and last train times each day, trains in both directions, fares and travel times to Majestic, MG Road and more.`,
      h1: `${name} metro station`,
      lede: `${name}${aka.length ? ` (also called ${esc(join(aka))})` : ''} is ${under ? 'an underground' : 'a'} Namma Metro station on ${lineText}${lines.length > 1 ? ', where you can change between them' : ''}. On weekdays the first train leaves here at about ${clock(first)} and the last at about ${clock(last)}.`,
      schema: [faq(qa)],
      body: `
    <div class="stats"><div><strong>${lines.map(l => l.replace(' Line', '')).join(' + ')}</strong><span>${lines.length > 1 ? 'interchange' : 'line'}</span></div><div><strong>${clock(first)}</strong><span>first train, Tue–Fri</span></div><div><strong>${clock(last)}</strong><span>last train, Tue–Fri</span></div><div><strong>${dirs.length}</strong><span>direction${dirs.length > 1 ? 's' : ''} from here</span></div></div>
    <section><h2>Lines at this station</h2><p>${lines.map(badge).join(' ')}</p><p>Next stations: ${neighbours.map(n => `${stationLink(n)} (${getLineForSegment(name, n)})`).join(' · ')}.</p></section>
    <section><h2>First and last trains from ${esc(shortName(name))}</h2><p>Estimated from the BMRCL end-of-line timetable plus about 2 minutes a stop, the same way the route finder works it out. Allow a few minutes either side and check <a href="https://www.bmrc.co.in/" target="_blank" rel="noopener noreferrer">bmrc.co.in</a> for changes.</p>${timingTables}</section>
    <section><h2>Fares and travel times from ${esc(shortName(name))}</h2><p>Fares are our estimates from BMRCL distance slabs. Times allow 2 minutes a stop and 5 minutes for each change.</p><div class="table-wrap"><table><thead><tr><th>To</th><th>Stops</th><th>Lines</th><th>About</th><th>Fare</th></tr></thead><tbody>${trips.map(t => `<tr><td>${stationLink(t.to)}</td><td>${t.stops}</td><td>${t.lines}</td><td>${t.mins} min</td><td>₹${t.fare}</td></tr>`).join('')}</tbody></table></div><p><a href="index.html">Plan any trip from ${esc(shortName(name))}</a> with platform numbers and the next trains.</p></section>
    ${nearby.length ? `<section><h2>Other stations nearby</h2><p>Straight-line distance; the walk is longer.</p><ul>${nearby.map(x => `<li>${stationLink(x.o)}: about ${x.km.toFixed(1)} km (${linesAt(x.o).join(', ')})</li>`).join('')}</ul></section>` : ''}
    ${faqHtml(qa)}
    <section><h2>Related</h2><p>${lines.map(l => `<a href="${LINE_PAGE[l]}">${l} guide</a>`).join(' · ')} · <a href="namma-metro-stations.html">All stations</a> · <a href="namma-metro-fares-tickets.html">Fares</a> · <a href="namma-metro-timings.html">Timings</a></p></section>`
    });
  }

  // Stations hub, grouped by line in route order.
  const groups = Object.keys(LINE_PAGE).map(line => {
    const order = line === 'Pink Line' ? findShortestPath('Kalena Agrahara', 'Tavarekere') : lineStations(line);
    return `<section><h2>${badge(line)} ${line}: ${order.length} stations</h2>${stationList(order)}</section>`;
  }).join('');
  pages.push({
    file: 'namma-metro-stations.html',
    updated: STATION_UPDATED,
    robots: 'noindex, follow',
    title: 'All Namma Metro Stations: List by Line with Timings | Bengaluru Metro',
    description: `Every Bengaluru metro station on the Purple, Green, Yellow and Pink lines, in route order, each with first and last train times, fares and nearby stations.`,
    h1: 'All Namma Metro stations',
    lede: `Pick a station to see its first and last trains in each direction, fares to popular places and stations nearby.`,
    type: 'website',
    body: groups
  });
}

// ---------- Guides hub ----------
pages.push({
  file: 'guides.html',
  updated: '2026-12-05',
  title: 'Bengaluru Metro Guides: Lines, Timings, Fares & Routes | Namma Metro Navigator',
  description: 'Every Namma Metro Navigator guide in one place: line guides, first and last train timings, fares and tickets, a first-time rider guide and popular route guides.',
  h1: 'Bengaluru Metro guides',
  lede: 'Everything on this site in one place. Each guide uses the same station, timetable and fare data as the route finder.',
  type: 'website',
  body: `
    <section><h2>Essential Commuter Guides</h2><ul class="cards">
      <li><a href="namma-metro-smart-card-qr-tickets-guide.html">Smart Cards, QR Tickets & WhatsApp Booking</a><span>Discounts, online recharge, WhatsApp bot +91 81055 56677, and NCMC cards.</span></li>
      <li><a href="majestic-interchange-metro-guide.html">Majestic Metro Interchange Guide</a><span>Step-by-step walkthrough for changing between Purple & Green lines.</span></li>
      <li><a href="namma-metro-first-and-last-train-timings.html">First & Last Train Timings</a><span>Station-by-station departure timetable, peak gaps, and Majestic sync.</span></li>
      <li><a href="namma-metro-fares-tickets.html">Fares & Ticket Slabs</a><span>BMRCL distance fare slabs from ₹10 to ₹90 and payment options.</span></li>
      <li><a href="namma-metro-timings.html">Frequency & Day-by-Day Schedules</a><span>First and last trains and the gap between trains on every line and day.</span></li>
      <li><a href="how-to-use-namma-metro.html">First-Time Rider Guide</a><span>Tickets, security, platforms, and etiquette for beginners.</span></li>
    </ul></section>

    <section><h2>Connectivity & City Transit</h2><ul class="cards">
      <li><a href="bengaluru-airport-metro-feeder-bus-guide.html">Bengaluru Airport by Metro & Vayu Vajra</a><span>Combining Purple/Green lines with express AC buses to save ₹1,200 on cabs.</span></li>
      <li><a href="metro-feeder-buses-mf-routes-bangalore.html">Metro Feeder Buses (MF Series)</a><span>Connecting metro stations to Outer Ring Road, Manyata, and Whitefield tech parks.</span></li>
      <li><a href="namma-metro-parking-stations-charges.html">Station Parking Charges & Locations</a><span>Complete directory of two-wheeler and four-wheeler parking lots and tariffs.</span></li>
      <li><a href="namma-metro-luggage-travel-rules-penalties.html">Luggage Limits & Travel Rules</a><span>15 kg baggage rule, restricted items, alcohol prohibition, and penalty fines.</span></li>
      <li><a href="namma-metro-lost-and-found-helpline.html">Lost and Found & Helplines</a><span>How to retrieve forgotten belongings, station registers, and official helplines.</span></li>
    </ul></section>

    <section><h2>Stations</h2><ul class="cards"><li><a href="namma-metro-stations.html">All Namma Metro stations</a><span>Every station by line, each with first and last trains, fares and stations nearby.</span></li></ul></section>
    <section><h2>Line guides</h2><ul class="cards">${Object.entries(LINES).map(([l, m]) => `<li><a href="${m.slug}.html">${l}</a><span>${esc(m.from)} to ${esc(m.to)}: all stations, timings and tips.</span></li>`).join('')}</ul></section>
    <section><h2>New line</h2><ul class="cards"><li><a href="pink-line.html">Pink Line stations and timings</a><span>Kalena Agrahara to Tavarekere: 6 stations, open from 13 Nov 2026.</span></li></ul></section>
    <section><h2>Popular routes</h2><ul class="cards">${ROUTES.map(o => `<li><a href="${o.file}">${o.short[0]} to ${o.short[1]}</a><span>Stops, fare, platform and where to change.</span></li>`).join('')}</ul></section>`
});

// ---------- About / contact / policies ----------
pages.push({
  file: 'about.html',
  updated: '2026-12-05',
  title: 'About Namma Metro Navigator | Independent Bengaluru Metro Planner',
  description: 'Who runs Namma Metro Navigator, why it exists, where its station, timetable and fare data comes from, how its estimates are worked out, and how to report a correction.',
  h1: 'About Namma Metro Navigator',
  lede: 'Namma Metro Navigator (blrmetro.com) is a free, independent journey planner for the Bengaluru Metro. It is built and run by a small independent team in Bengaluru, and its code is public on GitHub.',
  type: 'website',
  body: `
    <div class="stats"><div><strong>${Object.keys(STATIONS).length}</strong><span>stations in the data</span></div><div><strong>4</strong><span>lines: Purple, Green, Yellow, Pink</span></div><div><strong>July 2026</strong><span>first version published</span></div><div><strong>Free</strong><span>no sign-up, supported by ads</span></div></div>
    <section><h2>Why we built it</h2><p>Namma Metro has grown quickly: the Yellow Line and then the Pink Line have joined the Purple and Green Lines, and with them came new interchanges, new timetables and new fare questions. The official sources are accurate but spread out: timetables in one place, fares in another, platform directions on the station walls. We wanted one place that answers the questions a rider actually has on the way to the station: which station is nearest to where I'm going, which platform do I stand on, where do I change, what will it cost, and when is the next train?</p><p>The first version went online in July 2026 as a route finder with live location. Since then we have added landmark search, a destination alarm, a map view, the Pink Line on the day it opened (13 November 2026), and live journey tracking that keeps working in the underground section where phones lose GPS.</p></section>
    <section><h2>What the site does</h2><ul><li><strong>Route finder.</strong> Type any landmark, office, mall or station. It picks the nearest metro station, finds the route with the fewest stops across all four lines, and shows the stops, where to change, the estimated fare and which platform to stand on.</li><li><strong>Next trains.</strong> From BMRCL's timetables it estimates when the next trains leave your boarding station.</li><li><strong>Live journey.</strong> With your permission it follows your trip using your phone's location, shows the next station and can sound an alarm before your stop. Underground, where GPS drops, it counts stations from the train's stops using the phone's motion sensors.</li><li><strong>Guides.</strong> Line guides, station-by-station first and last trains, fare tables, and practical guides on tickets, Majestic, luggage, parking, feeder buses, the airport and lost property.</li></ul></section>
    <section><h2>Where the information comes from</h2><ul><li><strong>Timetables</strong>: entered from BMRCL's published train frequency timetables for each line and day (Monday, Tuesday to Friday, Saturday, Sunday). The date each line's timetable was last updated is shown on its line page. For the Pink Line we use the timings reported at its opening until BMRCL publishes a full timetable.</li><li><strong>Stations and routes</strong>: station order, track connections and coordinates for every line, used to find routes and the nearest station.</li><li><strong>Fares</strong>: BMRCL's distance slabs from the February 2025 revision, applied to the distance of your trip. BMRCL put a further revision announced for February 2026 on hold, and we will update the slabs if it takes effect.</li><li><strong>Rules, discounts and services</strong>: BMRCL and BMTC announcements, checked against news reports of them. Where a figure comes from a report rather than an official notice, the guide says so.</li><li><strong>Places</strong>: landmark search uses OpenStreetMap data.</li></ul></section>
    <section><h2>How accurate is it?</h2><p>Every number the site shows is worked out the same way, so you can judge it:</p><ul><li><strong>Station times</strong> are the end-of-line timetable plus about two minutes a stop.</li><li><strong>Trip times</strong> allow about two and a half minutes a stop, including the time at stations, and five minutes for each change of line.</li><li><strong>Fares</strong> use straight-line distances between stations, which are a little shorter than the track, so a trip near a slab boundary can cost one slab more than we show.</li><li><strong>Platforms</strong> follow the usual layout at each station; BMRCL can change platform use during works.</li></ul><p>BMRCL can change timetables, fares and platforms at short notice. Always follow station signs and staff, and check <a href="https://www.bmrc.co.in/" target="_blank" rel="noopener noreferrer">bmrc.co.in</a> for official updates.</p></section>
    <section><h2>Independence and advertising</h2><p>This site is not run by or connected to Bangalore Metro Rail Corporation Limited (BMRCL), BMTC or the Government of Karnataka. It is free to use and is supported by advertising. Ads and sponsored links are labelled. Advertisers have no say over the guides or the route finder.</p></section>
    <section><h2>Open source</h2><p>The site's code, including the station and timetable data, is public in the <a href="https://github.com/sunilkp3/RoutePlanner" target="_blank" rel="noopener noreferrer">RoutePlanner repository on GitHub</a>. Anyone can read how a route or fare is worked out, and report a problem there.</p></section>
    <section><h2>Corrections</h2><p>If a timing, fare, platform or station name looks wrong, please tell us through the <a href="contact.html">contact page</a>. We check each report against BMRCL notices and update the data, usually within a few days. The "Updated" date at the top of each guide shows when it was last checked.</p></section>`
});

pages.push({
  file: 'contact.html',
  updated: '2026-12-05',
  title: 'Contact Namma Metro Navigator',
  description: 'How to contact Namma Metro Navigator about corrections, feedback, privacy requests or advertising, and where to reach BMRCL for official metro support.',
  h1: 'Contact',
  lede: 'We read every message. Corrections to timings, fares or platforms are the most useful thing you can send us, because they help every rider who uses the site after you.',
  type: 'website',
  body: `
    <section><h2>How to reach us</h2><ul><li><strong>Instagram</strong>: send a direct message to <a href="https://www.instagram.com/blrmetro/" target="_blank" rel="noopener noreferrer">@blrmetro</a>. This is the fastest way to reach us.</li><li><strong>GitHub</strong>: report a data error or bug on the <a href="https://github.com/sunilkp3/RoutePlanner/issues" target="_blank" rel="noopener noreferrer">project issue tracker</a>. You can see there what others have reported and what we have fixed.</li></ul><p>We usually reply within two working days.</p></section>
    <section><h2>What to include in a correction</h2><ul><li>The page or route you were looking at.</li><li>What it showed, and what you saw at the station, such as the platform number, the time of a train, or the fare you were charged.</li><li>The date and time of your trip, if it was about a timetable.</li><li>A photo of the station notice or fare display, if you have one. It lets us fix the data faster.</li></ul></section>
    <section><h2>Feedback and ideas</h2><p>Tell us what would make the route finder or the guides more useful: a station or route you want a guide for, a feature that would help your commute, or something that was confusing.</p></section>
    <section><h2>Advertising and partnerships</h2><p>For advertising or partnership enquiries, message us on Instagram with the word "Advertising" in your message. All ads and sponsored links on the site are labelled.</p></section>
    <section><h2>Privacy requests</h2><p>For questions about the data described in our <a href="privacy.html">privacy policy</a>, message us with the word "Privacy" in your message. The route finder runs in your browser: your location is used on your phone to follow your trip and is not sent to us.</p></section>
    <section><h2>Official metro support</h2><p>We are an independent site and can't help with lost property, refunds, smart card problems or complaints about metro service. For those, contact BMRCL:</p><ul><li>Toll-free customer support: <strong>1800 425 12345</strong>.</li><li>Lost property: the lost and found section on the <a href="https://www.bmrc.co.in/" target="_blank" rel="noopener noreferrer">BMRCL website</a>, under Travel Info. Our <a href="namma-metro-lost-and-found-helpline.html">lost and found guide</a> explains the steps.</li><li>The customer care desk at any station.</li></ul></section>`
});

pages.push({
  file: 'privacy.html',
  title: 'Privacy Policy | Namma Metro Navigator',
  description: 'How Namma Metro Navigator handles location, analytics, advertising cookies and data stored in your browser.',
  h1: 'Privacy Policy',
  lede: 'This policy explains what information Namma Metro Navigator (blrmetro.com) uses, why, and the choices you have.',
  type: 'website',
  body: `
    <section><h2>Location</h2><p>If you allow location access in your browser, the route finder uses your position to find the nearest station and follow your trip. Location is processed in your browser to do this. We don't send it to our own servers or store it. You can turn location off at any time in your browser settings and type a place instead.</p></section>
    <section><h2>Place search</h2><p>When you search for a landmark, the search text is sent to OpenStreetMap's Nominatim service to find matching places. Please don't type personal addresses you don't want to share with that service.</p></section>
    <section><h2>Data stored in your browser</h2><p>The site uses your browser's local storage to remember settings such as the destination alarm. This data stays on your device, and you can clear it with your browser's site-data settings.</p></section>
    <section><h2>Analytics</h2><p>We use Google Analytics to understand which pages are used and how the site performs, such as page views, device and browser type, and approximate region. Google Analytics uses cookies. You can opt out with Google's <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">Analytics opt-out add-on</a>.</p></section>
    <section><h2>Advertising</h2><p>We use Google AdSense to show ads. Google and its partners use cookies to serve ads based on your previous visits to this and other websites. Google's use of advertising cookies lets it and its partners serve ads based on your visits to this site and other sites on the internet. You can turn off personalised advertising in <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Google Ads Settings</a>, or opt out of some third-party vendors' cookies at <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">aboutads.info</a>. Learn more about <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses data from partner sites</a>. Where the law requires it, you will be asked for consent before personalised ads are shown.</p><p>The site also shows a few labelled promotions for our own related projects. Clicking one takes you to that site, which has its own privacy policy.</p></section>
    <section><h2>Children</h2><p>The site is meant for a general audience and doesn't knowingly collect personal information from children.</p></section>
    <section><h2>Changes and contact</h2><p>We will update this page if our practices change and show the new date at the top. For questions, see the <a href="contact.html">contact page</a>.</p></section>`
});

pages.push({
  file: 'terms.html',
  title: 'Terms of Use & Disclaimer | Namma Metro Navigator',
  description: 'Terms of use and disclaimer for Namma Metro Navigator, an independent Bengaluru Metro journey planner.',
  h1: 'Terms of use and disclaimer',
  lede: 'By using blrmetro.com you agree to these terms. They are short, and we have written them in plain language.',
  type: 'website',
  body: `
    <section><h2>Information is for planning only</h2><p>Routes, timings, fares, platform guidance and live-tracking estimates are worked out from published timetables and station data. They are provided as-is to help you plan. They aren't official and may not match live operations, special timetables, closures or fare changes. Always follow station signs, announcements and BMRCL staff.</p></section>
    <section><h2>Not affiliated with BMRCL</h2><p>Namma Metro Navigator is independent and isn't endorsed by Bangalore Metro Rail Corporation Limited. "Namma Metro" and line names are used only to describe the service.</p></section>
    <section><h2>Your responsibility</h2><p>Don't rely on the destination alarm or live tracking as your only way to know your stop: GPS can be inaccurate underground and between tall buildings. Use the site safely and don't look at your phone while walking near platform edges or on stairs.</p></section>
    <section><h2>Limitation of liability</h2><p>To the extent the law allows, we aren't responsible for missed trains, extra fares or any other loss that comes from using information on this site.</p></section>
    <section><h2>Third-party content</h2><p>The site shows Google ads and links to other websites. We don't control their content or practices.</p></section>
    <section><h2>Changes</h2><p>We may update these terms. The date at the top of this page shows when they last changed. Questions? See the <a href="contact.html">contact page</a>.</p></section>`
});

for (const p of pages) writeFileSync(join(root, p.file), page(p));

const sitemapFiles = ['index.html', ...pages.filter(p => !p.robots?.includes('noindex')).map(p => p.file)];
const lastmod = Object.fromEntries(pages.map(p => [p.file, p.updated || BUILT]));
writeFileSync(join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapFiles.map(f => `  <url><loc>${SITE}/${f === 'index.html' ? '' : f}</loc><lastmod>${lastmod[f] || BUILT}</lastmod></url>`).join('\n')}
</urlset>
`);
console.log(`Wrote ${pages.length} pages and sitemap.xml`);
