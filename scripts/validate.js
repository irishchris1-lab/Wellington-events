#!/usr/bin/env node
/**
 * Pre-deploy checks for the static site.
 *
 * Each check guards a failure this repo has actually shipped:
 *  1. parse errors in any script the page loads
 *  2. a top-level `const` declared in two files that share global scope
 *     (events-data.js + script.js are classic scripts — a collision is a
 *     parse-time SyntaxError that kills script.js entirely)
 *  3. an event pointing at a local image whose files were never committed
 *  4. a service-worker shell entry that 404s, silently breaking precache
 *  5. an og:image / twitter:image that points at a file that doesn't exist
 *  6. an event without a valid category or price tier, which filters would mis-file
 */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const vm = require('vm');

const root = path.join(__dirname, '..');
cp.execFileSync(process.execPath, [path.join(__dirname, 'test-editions.js')], {stdio: 'inherit'});
const errors = [];
const fail = (check, msg) => errors.push(`${check}: ${msg}`);
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

// ── 1. syntax ──────────────────────────────────────────────────────────
const scripts = ['js/edition.js', 'js/planner.js', 'scripts/local-preview.js', 'js/event-dates.js', 'js/event-catalogue.js', 'js/events-data.js', 'js/script.js', 'admin/admin.js', 'sw.js',
                 'scripts/process-image.js',
                 'scripts/import-event-image.js'];
for (const f of scripts) {
  if (!fs.existsSync(path.join(root, f))) { fail('syntax', `${f} is missing`); continue; }
  try {
    cp.execFileSync(process.execPath, ['--check', path.join(root, f)], { stdio: 'pipe' });
  } catch (e) {
    fail('syntax', `${f} does not parse\n${(e.stderr || '').toString().trim()}`);
  }
}

// ── 2. shared classic scripts must coexist in both pages ───────────────
const sharedScripts = ['js/edition.js', 'js/event-dates.js', 'js/event-catalogue.js', 'js/events-data.js'];
for (const entry of ['js/script.js', 'admin/admin.js']) {
  try {
    new vm.Script([...sharedScripts, ...(entry === 'js/script.js' ? ['js/planner.js'] : []), entry].map(read).join('\n;\n'));
  } catch (err) {
    fail('global-collision', `${entry}: ${err.message}`);
  }
}

// ── 3. local event images are committed ────────────────────────────────
// cardImgHTML(): an `img` starting with "images/" is resolved as
// <base>.webp + <base>.jpg, with <base>-thumb.webp used for thumbnails.
const data = read('js/events-data.js');
const seen = new Set();
for (const m of data.matchAll(/img:\s*'([^']*)'/g)) {
  const ref = m[1];
  if (!ref || /^https?:/.test(ref)) continue;
  if (!ref.startsWith('images/')) {
    fail('images', `img: '${ref}' is neither an absolute URL nor an images/ path`);
    continue;
  }
  const base = ref.replace(/\.(webp|jpe?g|png)$/i, '');
  if (seen.has(base)) continue;
  seen.add(base);
  for (const suffix of ['.webp', '.jpg', '-thumb.webp']) {
    if (!fs.existsSync(path.join(root, base + suffix))) {
      fail('images', `event image "${ref}" is missing ${base}${suffix}`);
    }
  }
}

// ── 4. service worker shell resolves ───────────────────────────────────
const shell = /const SHELL\s*=\s*\[([\s\S]*?)\]/.exec(read('sw.js'));
if (!shell) {
  fail('service-worker', 'could not find the SHELL array in sw.js');
} else {
  for (const m of shell[1].matchAll(/'([^']+)'/g)) {
    const url = m[1];
    const rel = url === '/' ? 'index.html' : url.replace(/^\//, '');
    if (!fs.existsSync(path.join(root, rel))) {
      fail('service-worker', `SHELL entry "${url}" has no file at ${rel}`);
    }
  }
}

// ── 5. social share images exist ───────────────────────────────────────
// og:image / twitter:image pointing at a missing file = shares with no preview
const site = 'https://whatsonwellington.co.nz/';
for (const m of read('index.html').matchAll(/<meta\s+(?:property|name)="(og:image|twitter:image)"\s+content="([^"]+)"/g)) {
  const [, tag, url] = m;
  if (!url.startsWith(site)) continue;               // external image — not ours to check
  const rel = url.slice(site.length);
  if (!fs.existsSync(path.join(root, rel))) fail('share-image', `${tag} "${url}" has no file at ${rel}`);
}

// ── 6. every event has a category ──────────────────────────────────
// The Show filter reads `category` (see EVENT_CATEGORIES in js/script.js);
// Rainy Day reads `indoor`.
const sandbox = {};
vm.runInNewContext(data + '\n;this.STATIC_EVENTS = STATIC_EVENTS;', sandbox);
const {
  EVENT_SCHEDULE_TYPES, EVENT_WEEKDAYS, isCalendarDate, eventDate, eventSlug, eventSchedule,
  eventIsPast, nextEventDate, aucklandInstant,
} = vm.runInNewContext(read('js/event-dates.js') +
  '\n({ EVENT_SCHEDULE_TYPES, EVENT_WEEKDAYS, isCalendarDate, eventDate, eventSlug, eventSchedule, eventIsPast, nextEventDate, aucklandInstant })');
const CATEGORIES = ['music', 'festivals', 'sports', 'exhibitions', 'workshops', 'food'];
const PRICE_TIERS = ['Free', '$', '$$', '$$$'];
const { eventHasGeneratedImage, eventAllowsGeneratedIllustration } = vm.runInNewContext(
  read('js/event-dates.js') + '\n' + read('js/event-catalogue.js') +
  '\n({ eventHasGeneratedImage, eventAllowsGeneratedIllustration })');
const eventIds = new Set();
(sandbox.STATIC_EVENTS || []).forEach(ev => {
  if (eventHasGeneratedImage(ev) && !eventAllowsGeneratedIllustration(ev)) {
    fail('images', `"${ev.title}" uses generated imagery; use an authentic photo or poster, or omit the image`);
  }
  for (const field of ['title', 'description', 'time', 'venue', 'cost', 'free', 'family', 'label', 'imgAlt', 'imgCredit', 'imgLicense']) {
    if (typeof ev[field] === 'string' && /[\u2013\u2014]/.test(ev[field])) {
      fail('copy', `"${ev.title}" uses a long dash in ${field}; use a short hyphen`);
    }
  }
  if (!CATEGORIES.includes(ev.category)) {
    fail('category', `"${ev.title}" (${ev.weekend}) has category ${JSON.stringify(ev.category)}; use one of ${CATEGORIES.join(', ')}`);
  }
  if ('date' in ev && !isCalendarDate(ev.date)) {
    fail('date', `"${ev.title}" has date ${JSON.stringify(ev.date)}; use a valid YYYY-MM-DD date`);
  } else if (!eventDate(ev)) {
    fail('date', `"${ev.title}" needs a valid date or a legacy weekend date`);
  }
  const id = eventSlug(ev);
  if (eventIds.has(id)) fail('event URL', `"${ev.title}" shares its event ID ${id} with another listing`);
  eventIds.add(id);
  if ('scheduleType' in ev && !EVENT_SCHEDULE_TYPES.includes(ev.scheduleType)) {
    fail('schedule', `"${ev.title}" has an invalid schedule type`);
  }
  if ('daysOfOperation' in ev && (!Array.isArray(ev.daysOfOperation) || ev.daysOfOperation.some(day => !EVENT_WEEKDAYS.includes(day)))) {
    fail('schedule', `"${ev.title}" has invalid operating days`);
  }
  if (!eventSchedule(ev).length) fail('schedule', `"${ev.title}" has no valid operating dates`);
  if ('indoor' in ev && typeof ev.indoor !== 'boolean') {
    fail('category', `"${ev.title}" (${ev.weekend}) has indoor: ${JSON.stringify(ev.indoor)}; use true or leave it out`);
  }
  if (ev.priceUnknown === true) {
    if ('priceTier' in ev || 'priceEstimated' in ev || !ev.cost) {
      fail('price', `"${ev.title}" needs a note and no price tier when its price is unknown`);
    }
  } else if (!PRICE_TIERS.includes(ev.priceTier)) {
    fail('price', `"${ev.title}" (${ev.weekend}) needs a priceTier of ${PRICE_TIERS.join(', ')}`);
  }
  if ('priceUnknown' in ev && typeof ev.priceUnknown !== 'boolean') {
    fail('price', `"${ev.title}" has a non-boolean priceUnknown`);
  }
  if ('priceEstimated' in ev && typeof ev.priceEstimated !== 'boolean') {
    fail('price', `"${ev.title}" (${ev.weekend}) has a non-boolean priceEstimated`);
  }
});

// ── 7. event expiry uses Wellington time and each occurrence's own schedule ──
const date = '2026-11-28';
const sunday = '2026-11-29';
const close = Date.parse('2026-11-28T02:00:00Z'); // 3 pm NZDT
const checks = [
  ['exact end instant', { date, end: '2026-11-28T15:00' }, close],
  ['offset end instant', { date, end: '2026-11-28T02:00:00Z' }, close],
  ['legacy time range', { date, time: '10 am – 3 pm' }, close],
  ['date-only fallback', { date, time: 'Starts at 10 am' }, Date.parse('2026-11-28T11:00:00Z')],
  ['overnight time range', { date, time: '8 pm – 1 am' }, Date.parse('2026-11-28T12:00:00Z')],
  ['multi-day event', { date: '2026-11-27', endDate: date, endTime: '15:00' }, close],
  ['daily run', { date: '2026-11-27', endDate: date, endTime: '15:00', daily: true }, close],
  ['separate occurrences', { date, occurrences: [{ date, endTime: '15:00' }, sunday] }, Date.parse('2026-11-29T11:00:00Z')],
];
for (const [name, ev, end] of checks) {
  const schedule = eventSchedule(ev);
  if (eventIsPast(schedule, end - 1) || !eventIsPast(schedule, end)) {
    fail('expiry', `${name} must expire at ${new Date(end).toISOString()}`);
  }
}
const daily = eventSchedule({ date, endDate: sunday, endTime: '15:00', daily: true });
if (nextEventDate(daily, date, date, close) || nextEventDate(daily, date, sunday, close) !== sunday) {
  fail('expiry', 'a completed daily session must advance to the next available date');
}
const sparse = eventSchedule({ date, occurrences: [date, '2026-11-30'] });
if (nextEventDate(sparse, sunday, sunday, close)) fail('expiry', 'a recurring event must skip dates without a session');
if (aucklandInstant('2026-04-05', '02:30:00') !== Date.parse('2026-04-04T14:30:00Z') ||
    aucklandInstant('2026-09-27', '02:30:00') !== Date.parse('2026-09-26T14:30:00Z')) {
  fail('expiry', 'daylight saving transitions must use the correct Wellington instant');
}

const lateExhibition = eventSchedule({
  date: '2026-11-23', endDate: sunday, scheduleType: 'ongoing', daysOfOperation: ['mon', 'thu'],
  startTime: '10:00', endTime: '17:00', openingHours: { thu: { closes: '21:00' } },
});
const thursday = '2026-11-26';
const thursdayClose = Date.parse('2026-11-26T08:00:00Z');
if (nextEventDate(lateExhibition, thursday, thursday, thursdayClose - 1) !== thursday ||
    nextEventDate(lateExhibition, '2026-11-27', sunday, thursdayClose - 1) ||
    !eventIsPast(lateExhibition, thursdayClose)) {
  fail('schedule', 'weekday overrides must govern availability and the final close when the season ends on a closed day');
}
const indefinite = eventSchedule({ date, scheduleType: 'ongoing', daysOfOperation: ['sat'], endTime: '17:00' });
if (eventIsPast(indefinite, thursdayClose) || nextEventDate(indefinite, sunday, '2026-12-05', thursdayClose) !== '2026-12-05') {
  fail('schedule', 'open-ended events must continue on their operating days');
}
const overnightWeekly = eventSchedule({ date, endDate: date, scheduleType: 'recurring', daysOfOperation: ['sat'], startTime: '20:00', endTime: '01:00' });
if (nextEventDate(overnightWeekly, sunday, sunday, Date.parse('2026-11-28T11:30:00Z')) !== sunday) {
  fail('schedule', 'a live overnight session must remain available the following morning');
}
if (eventSlug({ title: 'Renamed exhibition', date, publicId: 'stable-exhibition-link' }) !== 'stable-exhibition-link') {
  fail('event URL', 'an assigned public ID must survive title and date changes');
}

const { eventCatalogue, readWeeklyPicks, resolveWeeklyPicks, publicEventCopy } = vm.runInNewContext(
  read('js/event-dates.js') + '\n' + read('js/event-catalogue.js') + '\n({ eventCatalogue, readWeeklyPicks, resolveWeeklyPicks, publicEventCopy })');
// Keep this synthetic fixture outside the live editorial calendar.
const pickWeek = '2030-01-07';
const currentTime = aucklandInstant(pickWeek, '09:00:00');
const legacyPick = { title: 'Catalogue pick', date: pickWeek, pick: true };
const draftPick = { ...legacyPick, active: false, id: 'draft-doc' };
const activePick = { title: 'Published pick', publicId: 'live-event', date: pickWeek, active: true };
const { published, drafts } = eventCatalogue([legacyPick], [draftPick, activePick]);
if (drafts.length !== 1 || published.length !== 2 || resolveWeeklyPicks(published, pickWeek, {}, currentTime).length !== 1) {
  fail('picks', 'the public catalogue must retain its listing when a draft exists');
}
const selection = readWeeklyPicks({ [pickWeek]: ['live-event', 'live-event', 'unavailable'], '2030-01-08': ['bad-week'] });
if (resolveWeeklyPicks(published, pickWeek, selection, currentTime).join(',') !== 'live-event' || Object.hasOwn(selection, '2030-01-08')) {
  fail('picks', 'an explicit Wellington week must resolve selected published events, with duplicates and unavailable events removed');
}
if (resolveWeeklyPicks(published, pickWeek, { [pickWeek]: [] }, currentTime).length) {
  fail('picks', 'an explicitly empty week must not fall back to defaults');
}

const liveArt = { title: 'A long \u2014 dash', date, img: 'images/events/test', imgPoster: true,
  imgGenerated: true, imgAlt: 'Synthetic poster', url: 'https://example.com/event%20name' };
const publicCopy = publicEventCopy(liveArt);
if (publicCopy.title !== 'A long - dash' || publicCopy.url !== liveArt.url ||
    eventSlug(publicCopy) !== eventSlug(liveArt) ||
    Object.keys(publicCopy).some(field => field.startsWith('img'))) {
  fail('public copy', 'hide generated artwork and shorten long dashes without changing URLs or IDs');
}
const approvedIllustrations = [
  sandbox.STATIC_EVENTS.find(ev => ev.publicId === 'christmas-on-the-coast-2026'),
  sandbox.STATIC_EVENTS.find(ev => eventSlug(ev) === 'a-christmas-cracker-2026-12-12'),
];
for (const ev of approvedIllustrations) {
  if (!ev || !eventAllowsGeneratedIllustration(ev) ||
      publicEventCopy(ev).img !== ev.img ||
      publicEventCopy({ ...ev, img: 'images/events/unapproved-illustration' }).img ||
      publicEventCopy({ ...ev, imgCredit: '' }).img ||
      publicEventCopy({ ...ev, publicId: 'some-other-event' }).img) {
    fail('public copy', 'keep only the approved, attributed Christmas illustrations; reject other generated images');
  }
}
const authentic = { ...liveArt, imgGenerated: false };
if (publicEventCopy(authentic).img !== liveArt.img || !publicEventCopy(authentic).imgPoster) {
  fail('public copy', 'keep the authentic artwork and original poster sizing');
}
const dashStatic = { title: 'Example - evening', date };
const dashLive = { ...dashStatic, title: 'Example \u2014 evening', active: true };
if (eventCatalogue([dashStatic], [dashLive]).published.length !== 1) {
  fail('public copy', 'shortening a dash must not create duplicate listings');
}

// ── report ─────────────────────────────────────────────────────────────
if (errors.length) {
  console.error(`\n✖ ${errors.length} problem(s) found:\n`);
  errors.forEach(e => console.error('  • ' + e));
  console.error('');
  process.exit(1);
}
console.log(`✔ all checks passed (${seen.size} local event images, ${scripts.length} scripts parsed)`);
