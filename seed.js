'use strict';

/**
 * seed.js — Seeds the database with:
 *   1. The FIFA World Cup 2026 tournament record
 *   2. All 72 group-stage matches (Groups A–L)
 *
 * Run once:  node seed.js
 * Safe to re-run — uses INSERT IGNORE, so existing rows are skipped.
 */

require('dotenv').config({ override: true });
const { pool, run, withTransaction, initDb } = require('./db');

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Convert a time string like "12:30 AM IST" or "9:30 PM IST"
 * into a 24-hour HH:MM string.
 */
function parseTime(timeStr) {
  if (!timeStr) return null;
  const m = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return null;
  let h = parseInt(m[1]);
  const min = m[2];
  const period = m[3].toUpperCase();
  if (period === 'AM' && h === 12) h = 0;
  if (period === 'PM' && h !== 12) h += 12;
  return `${String(h).padStart(2, '0')}:${min}`;
}

/**
 * Build a full ISO-8601 datetime string in IST (+05:30) from a date and IST time string.
 * e.g. ("2026-06-12", "12:30 AM IST") → "2026-06-12T00:30:00+05:30"
 *
 * This lets JavaScript's Date.parse() correctly resolve to the right UTC instant.
 */
function buildISODate(date, timeStr) {
  const hhmm = parseTime(timeStr);
  if (!hhmm) return date; // date-only fallback
  return `${date}T${hhmm}:00+05:30`;
}

/** Generate a stable match ID from home/away/date */
function matchId(homeTeam, awayTeam, date) {
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  // Use only the date part (YYYY-MM-DD) for the ID even if date includes time
  const datePart = date.slice(0, 10);
  return `${slug(homeTeam)}-vs-${slug(awayTeam)}-${datePart}`;
}

// ── Data ─────────────────────────────────────────────────────────────────────

const TOURNAMENT_ID = 'worldcup-2026';

const TOURNAMENT = {
  id: TOURNAMENT_ID,
  name: 'FIFA World Cup 2026',
  description: 'FIFA World Cup 2026 — USA, Mexico & Canada (48 teams)',
};

const MATCHES = [
  // ── Group A — Mexico, South Africa, South Korea, Czech Republic ───────────
  { homeTeam: 'Mexico',       awayTeam: 'South Africa',  date: '2026-06-12', time: '12:30 AM IST', venue: 'Estadio Azteca, Mexico City',          group: 'A' },
  { homeTeam: 'South Korea',  awayTeam: 'Czech Republic', date: '2026-06-12', time: '7:30 AM IST',  venue: 'Estadio Akron, Guadalajara',           group: 'A' },
  { homeTeam: 'Czech Republic',awayTeam: 'South Africa',  date: '2026-06-18', time: '9:30 PM IST',  venue: 'Mercedes-Benz Stadium, Atlanta',       group: 'A' },
  { homeTeam: 'Mexico',       awayTeam: 'South Korea',    date: '2026-06-19', time: '6:30 AM IST',  venue: 'Estadio Akron, Guadalajara',           group: 'A' },
  { homeTeam: 'Czech Republic',awayTeam: 'Mexico',        date: '2026-06-25', time: '6:30 AM IST',  venue: 'Estadio Azteca, Mexico City',          group: 'A' },
  { homeTeam: 'South Africa', awayTeam: 'South Korea',    date: '2026-06-25', time: '6:30 AM IST',  venue: 'Estadio BBVA, Monterrey',              group: 'A' },

  // ── Group B — Canada, Bosnia, Qatar, Switzerland ──────────────────────────
  { homeTeam: 'Canada',       awayTeam: 'Bosnia',        date: '2026-06-13', time: '12:30 AM IST', venue: 'BMO Field, Toronto',                   group: 'B' },
  { homeTeam: 'Qatar',        awayTeam: 'Switzerland',    date: '2026-06-14', time: '12:30 AM IST', venue: "Levi's Stadium, Santa Clara",          group: 'B' },
  { homeTeam: 'Switzerland',  awayTeam: 'Bosnia',        date: '2026-06-19', time: '12:30 AM IST', venue: 'SoFi Stadium, Los Angeles',            group: 'B' },
  { homeTeam: 'Canada',       awayTeam: 'Qatar',          date: '2026-06-19', time: '3:30 AM IST',  venue: 'BC Place, Vancouver',                  group: 'B' },
  { homeTeam: 'Switzerland',  awayTeam: 'Canada',         date: '2026-06-25', time: '12:30 AM IST', venue: 'BC Place, Vancouver',                  group: 'B' },
  { homeTeam: 'Bosnia',       awayTeam: 'Qatar',          date: '2026-06-25', time: '12:30 AM IST', venue: 'Lumen Field, Seattle',                 group: 'B' },

  // ── Group C — Brazil, Morocco, Haiti, Scotland ────────────────────────────
  { homeTeam: 'Brazil',       awayTeam: 'Morocco',        date: '2026-06-14', time: '3:30 AM IST',  venue: 'MetLife Stadium, New Jersey',          group: 'C' },
  { homeTeam: 'Haiti',        awayTeam: 'Scotland',       date: '2026-06-14', time: '6:30 AM IST',  venue: 'Gillette Stadium, Boston',             group: 'C' },
  { homeTeam: 'Scotland',     awayTeam: 'Morocco',        date: '2026-06-20', time: '3:30 AM IST',  venue: 'Gillette Stadium, Boston',             group: 'C' },
  { homeTeam: 'Brazil',       awayTeam: 'Haiti',          date: '2026-06-20', time: '6:00 AM IST',  venue: 'Lincoln Financial Field, Philadelphia', group: 'C' },
  { homeTeam: 'Scotland',     awayTeam: 'Brazil',         date: '2026-06-25', time: '3:30 AM IST',  venue: 'Hard Rock Stadium, Miami',             group: 'C' },
  { homeTeam: 'Morocco',      awayTeam: 'Haiti',          date: '2026-06-25', time: '3:30 AM IST',  venue: 'Mercedes-Benz Stadium, Atlanta',       group: 'C' },

  // ── Group D — United States, Paraguay, Australia, Turkey ──────────────────
  { homeTeam: 'United States',awayTeam: 'Paraguay',       date: '2026-06-13', time: '6:30 AM IST',  venue: 'SoFi Stadium, Los Angeles',            group: 'D' },
  { homeTeam: 'Australia',    awayTeam: 'Turkey',         date: '2026-06-14', time: '9:30 AM IST',  venue: 'BC Place, Vancouver',                  group: 'D' },
  { homeTeam: 'United States',awayTeam: 'Australia',      date: '2026-06-20', time: '12:30 AM IST', venue: 'Lumen Field, Seattle',                 group: 'D' },
  { homeTeam: 'Turkey',       awayTeam: 'Paraguay',       date: '2026-06-20', time: '8:30 AM IST',  venue: "Levi's Stadium, Santa Clara",          group: 'D' },
  { homeTeam: 'Turkey',       awayTeam: 'United States',  date: '2026-06-26', time: '7:30 AM IST',  venue: 'SoFi Stadium, Los Angeles',            group: 'D' },
  { homeTeam: 'Paraguay',     awayTeam: 'Australia',      date: '2026-06-26', time: '7:30 AM IST',  venue: "Levi's Stadium, Santa Clara",          group: 'D' },

  // ── Group E — Germany, Curaçao, Ivory Coast, Ecuador ─────────────────────
  { homeTeam: 'Germany',      awayTeam: 'Curaçao',        date: '2026-06-14', time: '10:30 PM IST', venue: 'NRG Stadium, Houston',                 group: 'E' },
  { homeTeam: 'Ivory Coast',  awayTeam: 'Ecuador',        date: '2026-06-15', time: '4:30 AM IST',  venue: 'Lincoln Financial Field, Philadelphia', group: 'E' },
  { homeTeam: 'Germany',      awayTeam: 'Ivory Coast',    date: '2026-06-21', time: '1:30 AM IST',  venue: 'BMO Field, Toronto',                   group: 'E' },
  { homeTeam: 'Ecuador',      awayTeam: 'Curaçao',        date: '2026-06-21', time: '5:30 AM IST',  venue: 'Arrowhead Stadium, Kansas City',        group: 'E' },
  { homeTeam: 'Curaçao',      awayTeam: 'Ivory Coast',    date: '2026-06-26', time: '1:30 AM IST',  venue: 'Lincoln Financial Field, Philadelphia', group: 'E' },
  { homeTeam: 'Ecuador',      awayTeam: 'Germany',        date: '2026-06-26', time: '1:30 AM IST',  venue: 'MetLife Stadium, New Jersey',          group: 'E' },

  // ── Group F — Netherlands, Japan, Sweden, Tunisia ─────────────────────────
  { homeTeam: 'Netherlands',  awayTeam: 'Japan',          date: '2026-06-15', time: '1:30 AM IST',  venue: 'AT&T Stadium, Dallas',                 group: 'F' },
  { homeTeam: 'Sweden',       awayTeam: 'Tunisia',        date: '2026-06-15', time: '7:30 AM IST',  venue: 'Estadio BBVA, Monterrey',              group: 'F' },
  { homeTeam: 'Netherlands',  awayTeam: 'Sweden',         date: '2026-06-20', time: '10:30 PM IST', venue: 'NRG Stadium, Houston',                 group: 'F' },
  { homeTeam: 'Tunisia',      awayTeam: 'Japan',          date: '2026-06-21', time: '9:30 AM IST',  venue: 'Estadio BBVA, Monterrey',              group: 'F' },
  { homeTeam: 'Japan',        awayTeam: 'Sweden',         date: '2026-06-26', time: '4:30 AM IST',  venue: 'AT&T Stadium, Dallas',                 group: 'F' },
  { homeTeam: 'Tunisia',      awayTeam: 'Netherlands',    date: '2026-06-26', time: '4:30 AM IST',  venue: 'Arrowhead Stadium, Kansas City',        group: 'F' },

  // ── Group G — Belgium, Egypt, Iran, New Zealand ───────────────────────────
  { homeTeam: 'Belgium',      awayTeam: 'Egypt',          date: '2026-06-16', time: '12:30 AM IST', venue: 'Lumen Field, Seattle',                 group: 'G' },
  { homeTeam: 'Iran',         awayTeam: 'New Zealand',    date: '2026-06-16', time: '6:30 AM IST',  venue: 'SoFi Stadium, Los Angeles',            group: 'G' },
  { homeTeam: 'Belgium',      awayTeam: 'Iran',           date: '2026-06-22', time: '12:30 AM IST', venue: 'SoFi Stadium, Los Angeles',            group: 'G' },
  { homeTeam: 'New Zealand',  awayTeam: 'Egypt',          date: '2026-06-22', time: '6:30 AM IST',  venue: 'BC Place, Vancouver',                  group: 'G' },
  { homeTeam: 'Egypt',        awayTeam: 'Iran',           date: '2026-06-27', time: '8:30 AM IST',  venue: 'Lumen Field, Seattle',                 group: 'G' },
  { homeTeam: 'New Zealand',  awayTeam: 'Belgium',        date: '2026-06-27', time: '8:30 AM IST',  venue: 'BC Place, Vancouver',                  group: 'G' },

  // ── Group H — Spain, Cape Verde, Saudi Arabia, Uruguay ───────────────────
  { homeTeam: 'Spain',        awayTeam: 'Cape Verde',     date: '2026-06-15', time: '9:30 PM IST',  venue: 'Mercedes-Benz Stadium, Atlanta',       group: 'H' },
  { homeTeam: 'Saudi Arabia', awayTeam: 'Uruguay',        date: '2026-06-16', time: '3:30 AM IST',  venue: 'Hard Rock Stadium, Miami',             group: 'H' },
  { homeTeam: 'Spain',        awayTeam: 'Saudi Arabia',   date: '2026-06-21', time: '9:30 PM IST',  venue: 'Mercedes-Benz Stadium, Atlanta',       group: 'H' },
  { homeTeam: 'Uruguay',      awayTeam: 'Cape Verde',     date: '2026-06-22', time: '3:30 AM IST',  venue: 'Hard Rock Stadium, Miami',             group: 'H' },
  { homeTeam: 'Cape Verde',   awayTeam: 'Saudi Arabia',   date: '2026-06-27', time: '5:30 AM IST',  venue: 'NRG Stadium, Houston',                 group: 'H' },
  { homeTeam: 'Uruguay',      awayTeam: 'Spain',          date: '2026-06-27', time: '5:30 AM IST',  venue: 'Estadio Akron, Guadalajara',           group: 'H' },

  // ── Group I — France, Senegal, Iraq, Norway ───────────────────────────────
  { homeTeam: 'France',       awayTeam: 'Senegal',        date: '2026-06-17', time: '12:30 AM IST', venue: 'MetLife Stadium, New Jersey',          group: 'I' },
  { homeTeam: 'Iraq',         awayTeam: 'Norway',         date: '2026-06-17', time: '3:30 AM IST',  venue: 'Gillette Stadium, Boston',             group: 'I' },
  { homeTeam: 'France',       awayTeam: 'Iraq',           date: '2026-06-23', time: '2:30 AM IST',  venue: 'Lincoln Financial Field, Philadelphia', group: 'I' },
  { homeTeam: 'Norway',       awayTeam: 'Senegal',        date: '2026-06-23', time: '5:30 AM IST',  venue: 'MetLife Stadium, New Jersey',          group: 'I' },
  { homeTeam: 'Norway',       awayTeam: 'France',         date: '2026-06-27', time: '12:30 AM IST', venue: 'Gillette Stadium, Boston',             group: 'I' },
  { homeTeam: 'Senegal',      awayTeam: 'Iraq',           date: '2026-06-27', time: '12:30 AM IST', venue: 'BMO Field, Toronto',                   group: 'I' },

  // ── Group J — Argentina, Algeria, Austria, Jordan ────────────────────────
  { homeTeam: 'Argentina',    awayTeam: 'Algeria',        date: '2026-06-17', time: '6:30 AM IST',  venue: 'Arrowhead Stadium, Kansas City',        group: 'J' },
  { homeTeam: 'Austria',      awayTeam: 'Jordan',         date: '2026-06-17', time: '9:30 AM IST',  venue: "Levi's Stadium, Santa Clara",          group: 'J' },
  { homeTeam: 'Argentina',    awayTeam: 'Austria',        date: '2026-06-22', time: '10:30 PM IST', venue: 'AT&T Stadium, Dallas',                 group: 'J' },
  { homeTeam: 'Jordan',       awayTeam: 'Algeria',        date: '2026-06-23', time: '8:30 AM IST',  venue: "Levi's Stadium, Santa Clara",          group: 'J' },
  { homeTeam: 'Algeria',      awayTeam: 'Austria',        date: '2026-06-28', time: '7:30 AM IST',  venue: 'Arrowhead Stadium, Kansas City',        group: 'J' },
  { homeTeam: 'Jordan',       awayTeam: 'Argentina',      date: '2026-06-28', time: '7:30 AM IST',  venue: 'AT&T Stadium, Dallas',                 group: 'J' },

  // ── Group K — Portugal, DR Congo, Uzbekistan, Colombia ───────────────────
  { homeTeam: 'Portugal',     awayTeam: 'DR Congo',       date: '2026-06-17', time: '10:30 PM IST', venue: 'NRG Stadium, Houston',                 group: 'K' },
  { homeTeam: 'Uzbekistan',   awayTeam: 'Colombia',       date: '2026-06-18', time: '7:30 AM IST',  venue: 'Estadio Azteca, Mexico City',          group: 'K' },
  { homeTeam: 'Portugal',     awayTeam: 'Uzbekistan',     date: '2026-06-23', time: '10:30 PM IST', venue: 'NRG Stadium, Houston',                 group: 'K' },
  { homeTeam: 'Colombia',     awayTeam: 'DR Congo',       date: '2026-06-24', time: '7:30 AM IST',  venue: 'Estadio Akron, Guadalajara',           group: 'K' },
  { homeTeam: 'Colombia',     awayTeam: 'Portugal',       date: '2026-06-28', time: '5:00 AM IST',  venue: 'Hard Rock Stadium, Miami',             group: 'K' },
  { homeTeam: 'DR Congo',     awayTeam: 'Uzbekistan',     date: '2026-06-28', time: '5:00 AM IST',  venue: 'Mercedes-Benz Stadium, Atlanta',       group: 'K' },

  // ── Group L — England, Croatia, Ghana, Panama ─────────────────────────────
  { homeTeam: 'England',      awayTeam: 'Croatia',        date: '2026-06-18', time: '1:30 AM IST',  venue: 'AT&T Stadium, Dallas',                 group: 'L' },
  { homeTeam: 'Ghana',        awayTeam: 'Panama',         date: '2026-06-18', time: '4:30 AM IST',  venue: 'BMO Field, Toronto',                   group: 'L' },
  { homeTeam: 'England',      awayTeam: 'Ghana',          date: '2026-06-24', time: '1:30 AM IST',  venue: 'Gillette Stadium, Boston',             group: 'L' },
  { homeTeam: 'Panama',       awayTeam: 'Croatia',        date: '2026-06-24', time: '4:30 AM IST',  venue: 'BMO Field, Toronto',                   group: 'L' },
  { homeTeam: 'Panama',       awayTeam: 'England',        date: '2026-06-28', time: '2:30 AM IST',  venue: 'MetLife Stadium, New Jersey',          group: 'L' },
  { homeTeam: 'Croatia',      awayTeam: 'Ghana',          date: '2026-06-28', time: '2:30 AM IST',  venue: 'Lincoln Financial Field, Philadelphia', group: 'L' },
];

// ── Seed ─────────────────────────────────────────────────────────────────────

async function seedDatabase() {
  console.log('Seeding database...\n');

  // Make sure tables exist before inserting
  await initDb();

  // 1. Tournament
  const tInfo = await run(
    'INSERT IGNORE INTO tournaments (id, name, description) VALUES (?, ?, ?)',
    [TOURNAMENT.id, TOURNAMENT.name, TOURNAMENT.description]
  );
  console.log(`Tournament: ${tInfo.affectedRows > 0 ? 'inserted ✅' : 'already exists (skipped)'}`);

  // 2. Matches
  const { created, skipped } = await withTransaction(async (conn) => {
    let created = 0;
    let skipped = 0;
    for (const m of MATCHES) {
      const id = matchId(m.homeTeam, m.awayTeam, m.date);
      const isoDate = buildISODate(m.date, m.time);
      const [info] = await conn.query(`
        INSERT IGNORE INTO matches (id, tournament_id, home_team, away_team, match_date, venue, grp, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'wc2026')
      `, [id, TOURNAMENT_ID, m.homeTeam, m.awayTeam, isoDate, m.venue, m.group]);
      if (info.affectedRows > 0) { created++; console.log(`  ✅ ${m.homeTeam} vs ${m.awayTeam} [${m.date}]`); }
      else { skipped++; }
    }
    return { created, skipped };
  });

  console.log(`\nDone! ${created} matches inserted, ${skipped} already existed.`);
  console.log(`Total group stage matches: ${MATCHES.length}`);
}

module.exports = { seedDatabase };

// Only run + close the pool when executed directly (node seed.js),
// NOT when imported by server.js (which manages the pool itself).
if (require.main === module) {
  seedDatabase()
    .catch(err => {
      console.error('Seed failed:', err.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
