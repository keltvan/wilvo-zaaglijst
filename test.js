// Self-check. Usage: node test.js [path/to/Job Traveler_1206250.pdf ...]
// PDFs contain customer data and stay out of the repo; pass them as arguments.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfLines, parseJob, guessPieces, cutBars, partKey, cutShape } from './core.js';

// guessPieces
assert.deepEqual(guessPieces(2696, [1348, 500]), { perProduct: 2, source: 'tekst' });
assert.deepEqual(guessPieces(620, [1348, 500]), { perProduct: 1, source: 'aangenomen' });
assert.deepEqual(guessPieces(1000, [500, 250]), { perProduct: 1, source: 'meerdere' });

// cutBars: 7 x 1900 from 6000 -> 3 bars (not 13.3/6 = 2.2)
const p = (len, mitre = false) => ({ len, mitre });
assert.equal(cutBars(Array(7).fill(p(1900)), { bar: 6000 }).bars.length, 3);
// kerf: 3 x 2000 fits without kerf, not with it
assert.equal(cutBars(Array(3).fill(p(2000)), { bar: 6000 }).bars.length, 1);
assert.equal(cutBars(Array(3).fill(p(2000)), { bar: 6000, kerf: 3 }).bars.length, 2);
assert.equal(cutBars([p(6500)], { bar: 6000 }).tooLong.length, 1);

// shapes, checked against the CAD models
{
  const ruit = cutShape('S355 Koker 100x 50x4 mm L=12 2x 25° ruitvorm tov brede zijde');
  assert.deepEqual(ruit, { a: [25, 25], shape: 'ruit', d: 50, sure: true });
  assert.deepEqual(cutShape('Koker 100x 50x4 mm 1x 22.5° & 1x 45° trapezevorm tov brede zijde').a, [22.5, 45]);
  assert.deepEqual(cutShape('S355 Koker 100x 50x4 mm 2x 25° aan een zijde volgens tekening'), { a: [25, 0], shape: 'trapeze', d: 50, sure: false });
  assert.deepEqual(cutShape('RVS304 koker 40x 40x 2.0 onder 45° verstek zagen'), { a: [45, 45], shape: 'trapeze', d: 40, sure: false });
  assert.equal(cutShape('Koker 100x 50x4 mm 2x 25° ruitvorm tov smalle zijde').d, 100);

  // ruit 937 tip to tip: each next piece costs 913.6 (CAD long edge) + 3/cos25 kerf
  const r5 = Array(5).fill({ len: 937, cut: ruit });
  assert.equal(cutBars(r5, { bar: 4650, kerf: 3 }).bars.length, 2); // 5*937 + 4*3 = 4697
  const n = cutBars(r5, { bar: 4650, kerf: 3, nest: true });
  assert.equal(n.bars.length, 1);
  assert.ok(Math.abs(n.bars[0].end - (937 + 4 * (937 - 50 * Math.tan(25 * Math.PI / 180) + 3 / Math.cos(25 * Math.PI / 180)))) < 0.01);
  // trapezia nest when turned over alternately; one-end pieces pair up slant to slant
  const tz = cutBars(Array(2).fill({ len: 1000, cut: { a: [45, 45], shape: 'trapeze', d: 40 } }), { bar: 6000, nest: true });
  assert.equal(Math.round(tz.bars[0].end), 1960);
  const one = cutBars(Array(2).fill({ len: 304, cut: cutShape('Koker 100x 50x4 mm 2x 25° aan een zijde') }), { bar: 6000, nest: true });
  assert.equal(one.bars[0].end.toFixed(1), (608 - 23.3).toFixed(1));
}

// OCR-style lines: junk before the seq, dropped decimal points, O for 0
{
  const j = parseJob([
    'Job: 12345678',
    '| Foi ABCD080010   blank plat 80 x 10   4   800 MM   032 M  MWIDIVER 10 Backflush',
    '1230 KOR4O4004020 RVS304 koker 40x 40x 2.0 3 2696.0 MM 8.09 M MWIHFMA',
    '| onder 45° verstek zagen',
    '40 XYZ123456 something 4 61.0 MM 0.20 M',
    'Kokers van L=1348 lang',
  ]);
  assert.equal(j.job, '12345678');
  assert.deepEqual(j.rows.map(r => [r.seq, r.mmPer, r.totalM, r.check, r.repaired]), [
    ['?', 80, 0.32, true, true], ['1230', 2696, 8.09, true, false], ['40', 61, 0.2, false, false]]);
  assert.equal(j.rows[1].perProduct, 2);
  assert.ok(j.rows[1].mitre);
  assert.equal(partKey('KOR4O4004020'), partKey('KOR404004020'));
  assert.deepEqual(parseJob(['10 ABC123456 x 4 garbage MM']).warnings.length, 2); // unreadable MM line is reported
}

// "L=12" = 12 m bar, not a 12 mm piece; "25°" without the word verstek is still an angled cut; page headers stay out of desc
{
  const j = parseJob([
    'Job: 1',
    '10 XK10005004L12 S355 Koker 100x 50x4 mm L=12 5 937.0 MM 4.69 M',
    '2x 25° ruitvorm tov brede zijde',
    'Page: 2 / 3',
    'Date: 01/01/2026 Job Traveler',
    '20 XP06012 S355 Plat 60x12 5 60.0 MM 0.30 M',
  ]);
  assert.deepEqual(j.rows.map(r => [r.barHint, r.mitre, r.perProduct]), [[12000, true, 1], [null, false, 1]]);
  assert.ok(!/Page/.test(j.rows[0].desc));
}

// handwritten note under OPERATIONS, OCR'd imperfectly ("Uersteh"); one material row -> applied, marked assumed
{
  const j = parseJob([
    'Job: 2',
    '10 XX9934L60000 ) Extrusion Serv FLR MKII L=6000 20 12500 MM 25.00 M MWIHFMA 10 Backflush',
    'OPERATIONS Setup Prod.',
    '10 ZAAG Zagen 20.00 1.00 0.10 167',
    'Onder 45° Uersteh Zager (2x)',
  ]);
  const r = j.rows[0];
  assert.deepEqual([r.mmPer, r.barHint, r.mitre, r.cut.a, r.cut.shape, r.cut.d, r.cut.sure], [1250, 6000, true, [45, 45], 'trapeze', 0, false]);
  assert.equal(j.notes.length, 1);
  // no profile size yet: nesting falls back to square ends instead of guessing
  assert.equal(cutBars([{ len: 1250, cut: r.cut }, { len: 1250, cut: r.cut }], { bar: 6000, nest: true }).bars[0].end, 2500);
  // two rows: note shown, not applied to either
  const k = parseJob(['Job: 3', '10 XX9934L60000 a 20 1250.0 MM 25.00 M', '20 XX9934L60000 b 20 1000.0 MM 20.00 M', 'OPERATIONS', 'Onder 45° verstek zagen']);
  assert.deepEqual([k.rows[0].mitre, k.rows[1].mitre, k.notes.length], [false, false, 1]);
  // not a mitre: "versteviging"; and "2x 45°" is no profile size
  assert.equal(parseJob(['Job: 4', '10 XX1234567 verstevigingsstrip 4 100.0 MM 0.40 M']).rows[0].mitre, false);
  assert.equal(cutShape('Extrusion 2x 45° verstek').d, 0);
  assert.equal(cutShape('Koker 60x 40x3 (1x) 45° verstek').a[1], 0);
}

// camera frame: A4, turned with the screen; screen frame -> video pixels with object-fit: cover
{
  const { frameRect, cropRect } = await import('./camera.js');
  const p = frameRect(820, 1180), l = frameRect(1180, 820);
  assert.ok(p.portrait && Math.abs(p.w / p.h - 210 / 297) < 1e-9 && p.w <= 820 * 0.92 + 1e-9);
  assert.ok(!l.portrait && Math.abs(l.w / l.h - 297 / 210) < 1e-9);
  // 2000x1000 video shown in 1000x500: scale 0.5, no offset
  assert.deepEqual(cropRect({ left: 100, top: 50, width: 200, height: 100 }, { left: 0, top: 0, width: 1000, height: 500 }, 2000, 1000, 0), { x: 200, y: 100, w: 400, h: 200 });
  // 4:3 video in a tall screen: cut off left and right, frame mapped through the offset; margin clamped to the video
  const r = cropRect({ left: 0, top: 0, width: 400, height: 800 }, { left: 0, top: 0, width: 400, height: 800 }, 1200, 900, 0.04);
  assert.deepEqual([r.y, r.h], [0, 900]);
  assert.ok(r.x > 0 && r.x + r.w <= 1200);
}

// Epicor BAQ export: made-up jobs and parts, the notation forms of the real export
{
  const { jobsFromBaq, BAQ_COLS } = await import('./core.js');
  const H = ['Job', 'Part', 'Description', 'Prod. Qty', 'Resolution Comment', 'Asm', 'Required Qty', 'Mtl', 'Part', 'Desc',
    'Qty/Parent', 'Required Qty', 'Fixed Qty', 'U/M', 'MfgComment', 'Operation', 'CommentText', 'ClassID'];
  const row = (job, asm, req, mtl, part, desc, qtyPer, reqM, comment, { fixed = 'False', um = 'M', oper = '' } = {}) =>
    [job, 'PRODUCT-1', 'Testframe', '5', '', String(asm), String(req), String(mtl), part, desc, String(qtyPer), String(reqM), fixed, um, comment, '10', oper, 'PMRM'];
  const T = [H,
    row('90000001', 0, 5, 10, 'XK10005004L12', 'S355 Koker 100x 50x4 mm L=12', 0.937, 4.69, '2x 25° ruitvorm  tov brede zijde', { oper: 'Zagen volgens stamblad.\r\n\r\n*****\r\nSaw according to trunk sheet.' }),
    row('90000001', 0, 5, 20, 'XK04004002', 'Koker 40x 40x 2', 0.5, 2.5, '2x 45º'),
    row('90000001', 1, 10, 30, 'XK04004002', 'Koker 40x 40x 2', 0.3, 3, 'p1022x45°'),
    row('90000001', 0, 5, 40, 'XK04004002', 'Koker 40x 40x 2', 0.2, 1, '1-zijdig 45 graden POS 6'),
    row('90000001', 0, 5, 50, 'XK06004002', 'Koker 60x 40x 2', 0.25, 1.25, 'eenzijdig 30° P15'),
    row('90000001', 0, 5, 60, 'XK06004002', 'Koker 60x 40x 2', 0.4, 2, '1x55° 1x35°p101'),
    row('90000001', 0, 5, 70, 'XK06004002', 'Koker 60x 40x 2', 0.4, 2, '2x 48° trapezium'),
    row('90000001', 0, 5, 80, 'XK06004002', 'Koker 60x 40x 2', 0.4, 2, 'POS 104 2x 45° parallellogram'),
    row('90000001', 0, 5, 90, 'XP08010', 'S355 Plat 80x10', 0.7, 3.5, '2x 90°'),
    row('90000001', 0, 5, 100, 'XP08010', 'S355 Plat 80x10', 0.7, 3.5, 'Let op niet met overmaat zagen!'),
    row('90000001', 0, 5, 110, 'XK04004002', 'Koker 40x 40x 2', 0.2, 1, '12345678901p1072x45°'),
    row('90000001', 0, 5, 120, 'XK04004002', 'Koker 40x 40x 2', 0.2, 1, '1x 45°'),
    row('90000002', 0, 12, 10, 'XR10', 'Rond 10', 5100, 5100, '', { fixed: 'True' }),
    row('90000002', 0, 12, 20, 'XKG', 'Lasdraad', 2, 24, '', { um: 'KG' }),
  ];
  const [a, b] = jobsFromBaq(T);
  const by = seq => a.rows.find(r => r.seq === seq);
  assert.deepEqual([a.job, a.product, a.rows.length, a.source], ['90000001', 'Testframe', 12, 'epicor']);
  assert.deepEqual(a.notes, ['Zagen volgens stamblad. Saw according to trunk sheet.']); // operation memo: shown, not applied
  const r10 = by('10');
  assert.deepEqual([r10.qty, r10.mmPer, r10.totalM, r10.perProduct, r10.check, r10.barHint, r10.cut], [5, 937, 4.69, 1, true, 12000, { a: [25, 25], shape: 'ruit', d: 50, sure: true }]);
  assert.deepEqual([by('20').cut.a, by('20').cut.shape, by('20').cut.sure], [[45, 45], 'trapeze', false]); // º, no shape word: assumed mitre
  assert.deepEqual([by('1/30').qty, by('1/30').pos, by('1/30').cut.a], [10, ['P102'], [45, 45]]); // asm/seq, glued position
  assert.deepEqual([by('40').cut.a, by('40').pos], [[45, 0], ['P6']]); // 1-zijdig + "45 graden"
  assert.deepEqual([by('50').cut.a, by('50').cut.d, by('50').cut.sure, by('50').pos], [[30, 0], 40, false, ['P15']]); // not 45, no "tov": unsure
  assert.deepEqual([by('60').cut.a, by('60').pos], [[55, 35], ['P101']]);
  assert.deepEqual([by('70').cut.shape, by('70').cut.sure], ['trapeze', false]);
  assert.deepEqual([by('80').cut.shape, by('80').pos], ['ruit', ['P104']]);
  assert.deepEqual([by('90').mitre, by('90').cut], [false, null]); // 2x 90° = haaks
  assert.deepEqual([by('100').mitre, by('100').note], [false, 'Let op niet met overmaat zagen!']);
  assert.deepEqual([by('110').pos, by('110').cut.a, by('110').note], [['P107'], [45, 45], '']); // drawing number + position
  assert.deepEqual(by('120').cut.a, [45, 0]); // "1x" = one end
  assert.equal(by('20').note, '');
  // fixed quantity: one piece per job, flagged; other unit: skipped and flagged
  assert.deepEqual([b.rows.length, b.rows[0].qty, b.rows[0].mmPer, b.rows[0].fixed], [1, 1, 5100000, true]);
  assert.equal(b.warnings.length, 2);
  assert.match(b.warnings[0], /vaste hoeveelheid per job/); assert.match(b.warnings[1], /eenheid "KG".*overgeslagen/);
  // REST rows (Table_Field names) give the same result
  const rest = T.slice(1).map(r => Object.fromEntries(BAQ_COLS.map((k, i) => [k, r[i]])));
  assert.deepEqual(jobsFromBaq(rest), jobsFromBaq(T));
  // wrong file
  assert.throws(() => jobsFromBaq([['Part', 'x'], ['a', 'b']]), /verwacht 18 of 21 kolommen met als eerste "Job"/);
}

// Weekly ordering (1.8.0): 21-column export with Firm, Required Date, Start Date; made-up jobs
{
  const { jobsFromBaq, orderLines, commitOrder, goneKeys, pruneRegister, mergeRegister, registerFile, readRegister, horizonEnd, isoWeek } = await import('./core.js');
  const H = ['Job', 'Part', 'Description', 'Prod. Qty', 'Resolution Comment', 'Firm', 'Asm', 'Required Qty', 'Mtl', 'Part', 'Desc',
    'Qty/Parent', 'Required Qty', 'Fixed Qty', 'U/M', 'MfgComment', 'Required Date', 'Operation', 'Start Date', 'CommentText', 'ClassID'];
  const row = (job, qty, mtl, date, { firm = 'True', fixed = 'False', qtyPer = 0.5, asm = 0 } = {}) =>
    [job, 'P', 'Frame', String(qty), '', firm, String(asm), String(qty), String(mtl), 'XK04004002', 'Koker 40x 40x 2', String(qtyPer),
      String(qty * qtyPer), fixed, 'M', '', `${date}T00:00:00`, '10', `${date}T00:00:00`, '', 'PMRM'];
  const today = '2026-12-03', opts = { until: horizonEnd(today, 3) }; // week 49 + 3 = t/m zondag 27 dec
  const lines = (rows, reg, o = opts) => orderLines(jobsFromBaq([H, ...rows]), reg, o);
  const counted = ls => ls.filter(l => l.n > 0).map(l => `${l.key}:${l.n}`);
  const wk1 = [row('91000001', 5, 10, '2026-12-08'), row('91000002', 2, 10, '2026-12-14'), row('91000003', 4, 10, '2026-12-21', { asm: 1 })];
  // week 1: three new jobs -> order
  const l1 = lines(wk1, {});
  assert.deepEqual(counted(l1), ['91000001|0|10:5', '91000002|0|10:2', '91000003|1|10:4']);
  assert.equal(jobsFromBaq([H, ...wk1])[0].start, '2026-12-08');
  const reg1 = commitOrder({}, l1, today);
  assert.deepEqual(reg1['91000001|0|10'], { date: today, qty: 5, mmPer: 500, part: 'XK04004002' });
  // week 2: same three + one new -> only the new one counts; a job moved to a later date stays "besteld"
  const wk2 = [row('91000001', 5, 10, '2027-02-01'), wk1[1], wk1[2], row('91000004', 3, 20, '2026-12-16')];
  const l2 = lines(wk2, reg1);
  assert.deepEqual(counted(l2), ['91000004|0|20:3']);
  assert.deepEqual(l2.map(l => l.st), ['besteld', 'besteld', 'besteld', 'nieuw']);
  // qty 5 -> 8: only 3 products extra; less than ordered: 0 with a message; longer pieces: the whole row again
  const up = lines([row('91000001', 8, 10, '2026-12-08')], reg1)[0];
  assert.deepEqual([up.st, up.n], ['gewijzigd', 3]);
  assert.deepEqual([lines([row('91000001', 4, 10, '2026-12-08')], reg1)[0].n, lines([row('91000001', 4, 10, '2026-12-08')], reg1)[0].msg], [0, 'minder nodig dan besteld']);
  assert.equal(lines([row('91000001', 5, 10, '2026-12-08', { qtyPer: 0.6 })], reg1)[0].n, 5);
  assert.equal(commitOrder(reg1, [up], today)['91000001|0|10'].qty, 8);
  // job gone from the export -> "vervallen"; pruned only after 26 weeks
  const jobs3 = jobsFromBaq([H, wk1[1], wk1[2]]);
  assert.deepEqual(goneKeys(jobs3, reg1), ['91000001|0|10']);
  assert.deepEqual(Object.keys(pruneRegister(reg1, jobs3, '2027-03-01')).length, 3);
  assert.deepEqual(Object.keys(pruneRegister(reg1, jobs3, '2027-06-10')), ['91000002|0|10', '91000003|1|10']);
  // horizon, unplanned jobs, fixed qty
  const [far, unf, fix] = lines([row('91000005', 1, 10, '2026-12-28'), row('91000006', 1, 10, '2026-12-08', { firm: 'False' }), row('91000007', 1, 10, '2026-12-08', { fixed: 'True' })], {});
  assert.deepEqual([far.st, unf.st, fix.st, far.n + unf.n + fix.n], ['later', 'ongepland', 'vast', 0]);
  assert.equal(lines([row('91000006', 1, 10, '2026-12-08', { firm: 'False' })], {}, { ...opts, unfirm: true })[0].n, 1);
  // register file: export, wipe, read back -> same result; merge keeps the newest date per key
  const back = mergeRegister({}, readRegister(registerFile(reg1, today)));
  assert.deepEqual(lines(wk2, back).map(l => [l.st, l.n]), l2.map(l => [l.st, l.n]));
  assert.equal(mergeRegister({ k: { date: '2026-12-10', qty: 9, mmPer: 1, part: '' } }, { k: { date: '2026-12-03', qty: 1, mmPer: 1, part: '' } }).k.qty, 9);
  assert.throws(() => readRegister('{"x":1}'), /geen registerbestand/);
  assert.deepEqual([isoWeek('2026-12-03'), isoWeek('2027-01-01')], [{ y: 2026, w: 49 }, { y: 2026, w: 53 }]);
}

// xlsx reader: a tiny workbook built in memory (deflated zip entries, shared + inline strings, gaps, entities)
{
  const { readXlsx } = await import('./xlsx.js');
  const zlib = await import('node:zlib');
  const zip = files => {
    const parts = [], dir = []; let off = 0;
    for (const [name, text] of Object.entries(files)) {
      const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(text));
      const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt16LE(n.length, 26);
      const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
      parts.push(lh, n, data); dir.push(ch, n); off += 30 + n.length + data.length;
    }
    const cd = Buffer.concat(dir), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(dir.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
    const b = Buffer.concat([...parts, cd, end]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const rows = await readXlsx(zip({
    'xl/sharedStrings.xml': '<sst><si><t>Job</t></si><si><r><t>2x 25° </t></r><r><t xml:space="preserve">ruit &amp; co</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>regel 1\nregel 2</t></is></c></row>'
      + '<row r="2"><c r="A2"><v>90000001</v></c><c r="B2" t="s"><v>1</v></c><c r="C2" t="b"><v>1</v></c><c r="D2"/></row></sheetData></worksheet>',
  }));
  assert.deepEqual(rows, [['Job', '', 'regel 1\nregel 2'], ['90000001', '2x 25° ruit & co', 'True', '']]);
}

// real PDFs, expected values per job number
// Expected values per job live in test-expect.local.json (customer data, not committed).
const expect = process.argv.length > 2 ? JSON.parse(fs.readFileSync(new URL('./test-expect.local.json', import.meta.url))) : {};
for (const f of process.argv.slice(2)) {
  const job = parseJob(await pdfLines(new Uint8Array(fs.readFileSync(f)), pdfjs), f);
  const exp = expect[job.job];
  assert.ok(exp, `no expectations for job ${job.job}`);
  assert.deepEqual(job.warnings, [], `${job.job} warnings`);
  assert.equal(job.rows.length, exp.length, `${job.job} row count`);
  exp.forEach((e, i) => {
    for (const k in e) assert.equal(job.rows[i][k], e[k], `${job.job} row ${i} ${k}`);
    assert.ok(job.rows[i].check, `${job.job} row ${i} mm x qty = m`);
  });
  console.log('ok', job.job, job.product, job.rows.length, 'rows');
}
console.log('all checks passed');
