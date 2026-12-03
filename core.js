// Parsing of Epicor "Job Traveler" PDFs + bar cutting. Shared by index.html and test.js.

const N = '(\\d+(?:[.,]\\d+)?)';
// part, middle text (description), qty, mm per product, total metres. Not anchored: OCR puts junk before the seq.
const ROW = new RegExp(`(?:^|\\s)([A-Z0-9][A-Z0-9._/-]{5,})\\s+(.*?)\\b${N}\\s+${N}\\s*M\\s?M\\s+${N}\\s*M\\b`);
const num = s => parseFloat(String(s).replace(',', '.'));
// OCR mixes up O/0 and I/L/1 in part codes; group on this key so both spellings land on one profile
export const partKey = p => p.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');

// OCR drops decimal points ("800 MM", "032 M"). Epicor prints mm with 1 and m with 2 decimals,
// so try those repairs and only accept one that makes qty x mm = m hold.
function fixNumbers(qty, mmS, mS) {
  const mms = [num(mmS)], ms = [num(mS)];
  if (!/[.,]/.test(mmS)) mms.push(num(mmS) / 10);
  if (!/[.,]/.test(mS)) ms.push(num(mS) / 100);
  for (const mmPer of mms) for (const totalM of ms) {
    if (Math.abs(qty * mmPer / 1000 - totalM) <= 0.011) return { mmPer, totalM, check: true, repaired: mmPer !== mms[0] || totalM !== ms[0] };
  }
  return { mmPer: mms[0], totalM: ms[0], check: false, repaired: false };
}

// pdf.js text items -> text lines (top to bottom, left to right)
export async function pdfLines(data, pdfjs) {
  const doc = await pdfjs.getDocument({ data }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const { items } = await (await doc.getPage(p)).getTextContent();
    const lines = [];
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      let l = lines.find(l => Math.abs(l.y - y) < 2);
      if (!l) lines.push(l = { y, items: [] });
      l.items.push(it);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) out.push(l.items.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str.trim()).join(' '));
  }
  return out;
}

export function parseJob(rawLines, fileName = '') {
  const lines = rawLines.map(l => l.replace(/[|{}[\]]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const text = lines.join('\n');
  const job = (text.match(/Job:\s*(\d+)/) || [])[1] || fileName;
  const product = ((text.match(/Description:\s*(.*)/) || [])[1] || '').replace(/\s+For (Order|Stock).*/, '').trim();
  // piece lengths a person wrote in the text: "L=1348", "lengte van 822 mm"
  const textLens = [...text.matchAll(/L\s*=\s*(\d+(?:[.,]\d+)?)|lengte van\s*(\d+(?:[.,]\d+)?)/gi)].map(m => num(m[1] || m[2]))
    .filter(v => v > 24); // "L=12" is the bar length in metres ("Koker 100x50x4 mm L=12"), not a piece length
  const rows = [], warnings = [], used = new Set();
  lines.forEach((line, i) => {
    const m = line.match(ROW);
    if (!m || !/\d{3}/.test(m[1])) {
      // material rows always carry "MM"; one we can't read must not vanish silently
      if (/\bM\s?M\b/.test(line)) warnings.push(`Regel niet herkend: "${line.slice(0, 80)}"`);
      return;
    }
    used.add(i);
    // description = middle of the row + following lines up to the next row / section
    let desc = m[2].trim();
    for (let j = i + 1; j < lines.length && !ROW.test(lines[j]) && !/^OPERATIONS/i.test(lines[j]); j++) {
      if (lines[j].length > 2 && !/^(Page|Date):/.test(lines[j])) { desc += ' ' + lines[j]; used.add(j); }
    }
    const qty = num(m[3]);
    const seq = (line.slice(0, m.index + 1).match(/(\d+)\D*$/) || [])[1] || '?';
    const r = deriveRow({ seq, part: m[1], desc, qty, ...fixNumbers(qty, m[4], m[5]) }, desc);
    Object.assign(r, guessPieces(r.mmPer, textLens));
    rows.push(r);
  });
  if (!rows.length) warnings.push('Geen zaagmateriaal (MM/M) gevonden.');
  // Notes elsewhere on the page, usually handwritten under OPERATIONS ("Onder 45° verstek zagen (2x)").
  // Only one material row: the note can only mean that row (still marked as assumed). More rows: shown, not applied.
  const notes = lines.filter((l, i) => !used.has(i) && NOTE.test(l));
  if (notes.length && rows.length === 1 && !rows[0].mitre) {
    const r = rows[0];
    r.desc += ' · notitie: ' + notes.join(' · ');
    r.mitre = true;
    r.cut = { ...cutShape(r.desc), sure: false };
  }
  return { job, product, rows, warnings, notes };
}

// Same derivation for every route (PDF/photo and Epicor): positions, mitre and cut shape, bar length, profile height.
// text = everything known about the row (description, and in Epicor also the MfgComment).
export function deriveRow(r, text) {
  const { rest, pos } = takePositions(normText(text));
  const angles = [...rest.matchAll(/(\d+(?:[.,]\d+)?)\s*°/g)].map(m => num(m[1]));
  r.pos = pos;
  r.mitre = MITRE.test(rest) && !(angles.length && angles.every(a => a === 90)); // "2x 90°" = haaks
  r.cut = r.mitre ? cutShape(rest) : null;
  const bar = num((rest.match(/L\s*=\s*(\d+(?:[.,]\d+)?)/) || [])[1]);
  r.barHint = bar >= 2000 ? bar : bar >= 3 && bar <= 24 ? bar * 1000 : null; // mm, or metres (L=12)
  const dim = rest.match(DIMS);
  r.height = dim ? num(dim[1]) : null;
  return r;
}

// "45º" (ordinal sign) and "45 graden" -> "45°"
const normText = s => String(s ?? '').replace(/[º˚]/g, '°').replace(/(\d+(?:[.,]\d+)?)\s*graden\b/gi, '$1°');

// Position numbers ("POS 6", "P15", "p101", "40226446846p107") are not sizes or counts. Glued to a count: "p1022x45°" = p102 + 2x45°.
export function takePositions(text) {
  const pos = [];
  const rest = text
    .replace(/(?<!\p{L})(?:pos\.?\s*|p)(\d+?)(\d\s*x\s*\d+(?:[.,]\d+)?\s*°)/giu, (_, p, cnt) => { pos.push('P' + p); return ' ' + cnt; })
    .replace(/(?<!\p{L})(?:pos\.?\s*|p\s?)(\d{1,4})\b/giu, (_, p) => { pos.push('P' + p); return ' '; });
  return { rest, pos };
}

// Words the cut parser understands; a comment with any other word is shown as a note ("Let op niet met overmaat zagen!").
const KNOWN = new Set(('verstek verstekzagen onder zagen zaag ruitvorm ruit trapezium trapeze trapezevorm trapeziumvorm '
  + 'tov t o v brede smalle zijde zijden aan een zijdig eenzijdig haaks en beide kanten kant zie volgens tekening x parallellogram').split(' '));
export function commentNote(comment) {
  const text = takePositions(normText(comment)).rest.replace(/\s+/g, ' ').trim();
  const words = text.toLowerCase().match(/\p{L}+/gu) || [];
  return words.some(w => !KNOWN.has(w)) ? text : '';
}

// Epicor BAQ export / REST: one row per JobMtl line. Columns by position (the export headers are Epicor labels and
// appear twice) or, for REST rows, by Table_Field name.
export const BAQ_COLS = ['JobHead_JobNum', 'JobHead_PartNum', 'JobHead_PartDescription', 'JobHead_ProdQty', 'JobHead_CommentText',
  'JobAsmbl_AssemblySeq', 'JobAsmbl_RequiredQty', 'JobMtl_MtlSeq', 'JobMtl_PartNum', 'JobMtl_Description', 'JobMtl_QtyPer',
  'JobMtl_RequiredQty', 'JobMtl_FixedQty', 'JobMtl_IUM', 'JobMtl_MfgComment', 'JobOper_OprSeq', 'JobOper_CommentText', 'Part_ClassID'];

// 1.8.0 export: + JobFirm, JobMtl.ReqDate, JobOper.StartDate (for weekly ordering)
export const BAQ_COLS_V2 = [...BAQ_COLS.slice(0, 5), 'JobHead_JobFirm', ...BAQ_COLS.slice(5, 15), 'JobMtl_ReqDate', BAQ_COLS[15],
  'JobOper_StartDate', ...BAQ_COLS.slice(16)];

const str = v => String(v ?? '').trim();
// "2026-12-03T00:00:00", an Excel date number, or "3-12-2026" -> "2026-12-03"; else ''
function isoDate(v) {
  const s = str(v), nl = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})\b/);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (nl) return `${nl[3]}-${nl[2].padStart(2, '0')}-${nl[1].padStart(2, '0')}`;
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(num(s)) * 864e5).toISOString().slice(0, 10);
  return '';
}

export function jobsFromBaq(table) {
  let rows = table;
  if (Array.isArray(table[0])) {
    const h = table[0], cols = [BAQ_COLS, BAQ_COLS_V2].find(c => c.length === h.length);
    if (!cols || String(h[0]).trim() !== 'Job' || (cols === BAQ_COLS_V2 && !/firm/i.test(h[5])))
      throw new Error(`Dit is niet de zaaglijst-export uit Epicor: verwacht ${BAQ_COLS.length} of ${BAQ_COLS_V2.length} kolommen met als eerste "Job", gevonden ${h.length} kolommen met als eerste "${h[0] ?? ''}".`);
    rows = table.slice(1).map(r => Object.fromEntries(cols.map((k, i) => [k, r[i] ?? ''])));
  }
  const jobs = new Map();
  for (const x of rows) {
    const id = str(x.JobHead_JobNum);
    if (!id) continue;
    let j = jobs.get(id);
    // no Firm column (older export) = firm
    if (!j) jobs.set(id, j = { job: id, product: str(x.JobHead_PartDescription), rows: [], warnings: [], notes: [], source: 'epicor',
      firm: !/^(false|0)$/i.test(str(x.JobHead_JobFirm)), start: isoDate(x.JobOper_StartDate) });
    const asm = num(x.JobAsmbl_AssemblySeq || 0), seq = asm ? `${asm}/${str(x.JobMtl_MtlSeq)}` : str(x.JobMtl_MtlSeq);
    const oper = str(x.JobOper_CommentText).replace(/\*{3,}/g, ' ').replace(/\s+/g, ' ').trim(); // applies to several rows: shown, never applied
    if (oper && !j.notes.includes(oper)) j.notes.push(oper);
    if (str(x.JobMtl_IUM).toUpperCase() !== 'M') { j.warnings.push(`Seq ${seq}: eenheid "${str(x.JobMtl_IUM)}" in plaats van M, overgeslagen`); continue; }
    const fixed = /^(true|1)$/i.test(str(x.JobMtl_FixedQty));
    const desc = str(x.JobMtl_Description), comment = str(x.JobMtl_MfgComment);
    // each MtlSeq is one piece; QtyPer in M -> mm. Fixed qty = per job: one piece of that length, not qty x QtyPer
    const r = { seq, part: str(x.JobMtl_PartNum), desc, comment, qty: fixed ? 1 : num(x.JobAsmbl_RequiredQty || 0),
      mmPer: Math.round(num(x.JobMtl_QtyPer || 0) * 1e6) / 1e3, totalM: num(x.JobMtl_RequiredQty || 0),
      check: true, repaired: false, perProduct: 1, source: 'epicor', fixed,
      key: `${id}|${asm}|${str(x.JobMtl_MtlSeq)}`, reqDate: isoDate(x.JobMtl_ReqDate) };
    deriveRow(r, `${desc} ${comment}`);
    r.note = commentNote(comment);
    if (fixed) j.warnings.push(`Seq ${seq}: vaste hoeveelheid per job – controleren (${r.totalM} m)`);
    j.rows.push(r);
  }
  return [...jobs.values()];
}

// Weekly ordering. Nothing about stock or purchasing is in Epicor, so the app keeps a register of what was ordered:
// key JobNum|AssemblySeq|MtlSeq -> { date, qty, mmPer, part }. PDF/photo rows get the same key (assembly 0) when the
// job number and seq are readable; rows without a key always count and can't be registered.
export const rowKey = (j, r) => r.key || (/^\d{5,}$/.test(j.job) && /^\d+$/.test(r.seq) ? `${j.job}|0|${r.seq}` : null);
const DAY = 864e5, utc = s => Date.parse(s + 'T00:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 10);
const weekday = s => (new Date(utc(s)).getUTCDay() + 6) % 7; // monday 0
export function isoWeek(s) {
  const th = utc(s) + (3 - weekday(s)) * DAY, y = new Date(th).getUTCFullYear(); // the week's thursday decides the year
  return { y, w: 1 + Math.floor((th - Date.UTC(y, 0, 1)) / DAY / 7) };
}
// last day (sunday) of the week `weeks` after the week of `today`
export const horizonEnd = (today, weeks) => iso(utc(today) + (6 - weekday(today) + 7 * weeks) * DAY);

// status of one row; n = products to order now
export function orderStatus(r, j, reg, { until, unfirm = false }) {
  const key = rowKey(j, r), e = key && reg[key];
  if (e && e.qty === r.qty && e.mmPer === r.mmPer) return { key, st: 'besteld', n: 0, date: e.date };
  if (r.fixed && !r.include) return { key, st: 'vast', n: 0, msg: 'vaste hoeveelheid per job: eerst controleren' };
  if (j.firm === false && !unfirm) return { key, st: 'ongepland', n: 0 };
  if (r.reqDate && r.reqDate > until) return { key, st: 'later', n: 0 };
  if (!e) return { key, st: 'nieuw', n: r.qty };
  // longer pieces than ordered can't come from the bars bought for the shorter ones: order the whole row again
  if (r.mmPer > e.mmPer) return { key, st: 'gewijzigd', n: r.qty, date: e.date, msg: `langer dan besteld (${e.mmPer} mm): hele regel opnieuw` };
  const n = Math.max(0, r.qty - e.qty);
  return { key, st: 'gewijzigd', n, date: e.date, msg: n ? `${e.qty} besteld, ${n} extra` : 'minder nodig dan besteld' };
}
export const orderLines = (jobs, reg, opts) => jobs.flatMap(j => j.rows.map(r => ({ j, r, ...orderStatus(r, j, reg, opts) })));
// "Bestelling vastleggen": every counted row goes in with its current numbers
export function commitOrder(reg, lines, date) {
  const out = { ...reg };
  for (const l of lines) if (l.n > 0 && l.key) out[l.key] = { date, qty: l.r.qty, mmPer: l.r.mmPer, part: l.r.part };
  return out;
}
// ordered, but no longer in the export (job finished or deleted)
export function goneKeys(jobs, reg) {
  const live = new Set(jobs.flatMap(j => j.rows.map(r => rowKey(j, r))));
  return Object.keys(reg).filter(k => !live.has(k));
}
export function pruneRegister(reg, jobs, today) {
  const gone = new Set(goneKeys(jobs, reg)), cutoff = iso(utc(today) - 26 * 7 * DAY);
  return Object.fromEntries(Object.entries(reg).filter(([k, e]) => !(gone.has(k) && e.date < cutoff)));
}
// per key the newest order date wins
export function mergeRegister(a, b) {
  const out = { ...a };
  for (const [k, e] of Object.entries(b)) if (!out[k] || e.date > out[k].date) out[k] = e;
  return out;
}
export const registerFile = (reg, date) => JSON.stringify({ app: 'zaaglijst-register', version: 1, saved: date, entries: reg });
export function readRegister(text) {
  let o; try { o = JSON.parse(text); } catch { o = null; }
  if (o?.app !== 'zaaglijst-register' || !o.entries || typeof o.entries !== 'object') throw new Error('Dit is geen registerbestand van de Zaaglijst.');
  return Object.fromEntries(Object.entries(o.entries)
    .filter(([k, e]) => k.includes('|') && /^\d{4}-\d{2}-\d{2}$/.test(e?.date) && Number.isFinite(e.qty) && Number.isFinite(e.mmPer))
    .map(([k, e]) => [k, { date: e.date, qty: e.qty, mmPer: e.mmPer, part: String(e.part ?? '') }]));
}

// Any angled cut ("2x 25° ruitvorm"), not only the word verstek. VERSTEK also catches OCR of handwriting
// (Uersteh, verstck) but not "versteviging".
const VERSTEK = /\b[vu]erst[eaco][kh]\w*/gi;
const MITRE = /\b[vu]erst[eaco][kh]|\d\s*°/i;
const NOTE = /\b[vu]erst[eaco][kh]|\d\s*°.*zag/i;
// profile size "100x 50"; not "2x 45°" (that is a count of angles)
const DIMS = /(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)(?![\d.,]*\s*°)/i;

// Angled ends from the description. Checked against CAD (seq "2x 25° ruitvorm tov brede zijde" on a 100x50 tube):
// angle is from square, the slant runs across the SMALL side, and the job length is tip to tip.
//   a: [left, right] angles; shape: 'ruit' (ends parallel) | 'trapeze' (ends mirrored) | null (unknown -> counted square);
//   d: profile size the slant runs across; sure: false when shape or side was assumed.
export function cutShape(desc) {
  desc = takePositions(normText(desc)).rest.replace(VERSTEK, 'verstek'); // OCR of handwriting
  const pairs = [...desc.matchAll(/(\d)\s*x\s*(\d+(?:[.,]\d+)?)\s*°/gi)].flatMap(m => Array(+m[1]).fill(num(m[2])));
  const one = num((desc.match(/(\d+(?:[.,]\d+)?)\s*°/) || [])[1]);
  // CAD seq "2x 25° aan een zijde": one end 25°, other end square. Handwritten "(1x)" = one end, "(2x)" = both.
  const oneEnd = /aan een zijde|\(\s*1\s*x\s*\)|\b1[\s-]?zijdig|\beenzijdig/i.test(desc);
  // 90° is a square end (no slant)
  const a = (oneEnd ? [one, 0] : pairs.length === 2 ? pairs : pairs.length === 1 ? [pairs[0], 0] : [one, one]).map(x => x === 90 ? 0 : x);
  const dims = (desc.match(DIMS) || []).slice(1).map(num);
  const big = /t\.?o\.?v\.? smalle zijde/i.test(desc), small = /t\.?o\.?v\.? brede zijde/i.test(desc);
  const d = dims.length ? (big ? Math.max(...dims) : Math.min(...dims)) : 0; // unknown side: smaller saving = safe side
  let shape = /ruit|parallellogram/i.test(desc) ? 'ruit' : /trapez/i.test(desc) || oneEnd || pairs.length === 1 ? 'trapeze' : null;
  // without "tov ... zijde" only a 45° cut on a square profile is certain: other angles depend on a convention
  // (from square or saw-table angle) that is not confirmed yet
  let sure = !!shape && (big || small || (dims[0] === dims[1] && a.every(x => x === 0 || x === 45)));
  // "verstek" or bare angles ("2x 45°") without a shape word: classic frame mitre, assumed. With equal angles ruit and
  // trapezium nest the same, so the assumption only matters for unequal ends.
  if (!shape && (/verstek/i.test(desc) || one)) { shape = 'trapeze'; sure = false; }
  if (!(a[0] < 90 && a[1] < 90) || a.every(x => x === 0)) shape = null;
  // d = 0: profile size not in the text; the shape is kept, nesting waits until the size is filled in per profile
  return { a, shape, d, sure: sure && !!shape && d > 0 };
}

// How many pieces per product? Only trust it when exactly one written length divides evenly.
export function guessPieces(mmPer, textLens) {
  const hits = [...new Set(textLens)].filter(v => v > 0 && v <= mmPer && Math.abs(mmPer / v - Math.round(mmPer / v)) < 0.001 && mmPer / v <= 50);
  if (hits.length === 1) return { perProduct: Math.round(mmPer / hits[0]), source: 'tekst' };
  return { perProduct: 1, source: hits.length ? 'meerdere' : 'aangenomen' };
}

// A piece seen from the side where the slant shows: top edge ts..te, bottom edge bs..be (mm from its left tip),
// aL/aR = end angles. Four ways to lay it on the saw: as is, turned over, end for end, both.
const rad = a => a * Math.PI / 180;
function poses(p, nest) {
  const c = nest && p.cut?.shape && p.cut.d > 0 ? p.cut : null, L = p.len;
  if (!c) return [{ ts: 0, te: L, bs: 0, be: L, aL: 0, aR: 0 }];
  const oL = c.d * Math.tan(rad(c.a[0])), oR = c.d * Math.tan(rad(c.a[1])), tr = c.shape === 'trapeze';
  const o = { ts: oL, te: tr ? L - oR : L, bs: 0, be: tr ? L : L - oR, aL: c.a[0], aR: c.a[1] };
  const over = q => ({ ...q, ts: q.bs, te: q.be, bs: q.ts, be: q.te });
  const flip = q => ({ ts: L - q.te, te: L - q.ts, bs: L - q.be, be: L - q.bs, aL: q.aR, aR: q.aL });
  return [o, over(o), flip(o), over(flip(o))];
}

// First-fit decreasing; each piece goes in the first bar where it fits, laid the way that ends shortest.
// nest: slanted ends share one cut with the previous piece. Kerf is measured square to the cut.
export function cutBars(pieces, { bar, kerf = 0, trim = 0, nest = false }) {
  const bars = [], tooLong = [];
  const place = (b, p) => {
    let best = null;
    for (const q of poses(p, nest)) {
      const prev = b.pieces.at(-1);
      const g = prev ? kerf / Math.cos(rad(Math.max(prev.aR, q.aL))) : 0;
      const x = prev ? Math.max(prev.x + prev.te + g - q.ts, prev.x + prev.be + g - q.bs) : trim;
      const end = x + Math.max(q.te, q.be), low = x + Math.min(q.te, q.be);
      // tie: keep the slant open to the right, so the next piece can nest into it
      if (!best || end < best.end - 1e-6 || (end < best.end + 1e-6 && low < best.low - 1e-6)) best = { ...p, ...q, x, end, low };
    }
    return best;
  };
  for (const p of [...pieces].sort((a, b) => b.len - a.len)) {
    if (p.len > bar - trim) { tooLong.push(p); continue; }
    let b, q;
    for (const c of bars) if ((q = place(c, p)).end <= bar + 1e-6) { b = c; break; }
    if (!b) { bars.push(b = { pieces: [] }); q = place(b, p); }
    b.pieces.push(q);
    b.end = q.end;
  }
  bars.forEach(b => { b.used = b.end - trim; b.rest = Math.round(bar - b.end); });
  return { bars, tooLong };
}
