// Minimal .xlsx reader for the Epicor BAQ export: first worksheet -> array of rows (array of strings).
// No library: an .xlsx is a zip of XML files; DecompressionStream (browser and Node 18+) inflates them.

async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = {};
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; // end of central directory
  if (e < 0) throw new Error('Geen geldig xlsx-bestand (geen zip).');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method, size, local };
    p += 46 + nameLen + extra + comment;
  }
  return async name => {
    const f = files[name];
    if (!f) return null;
    const start = f.local + 30 + v.getUint16(f.local + 26, true) + v.getUint16(f.local + 28, true);
    const data = u8.subarray(start, start + f.size);
    if (f.method === 0) return new TextDecoder().decode(data);
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
  };
}

const xml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const texts = s => [...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => xml(m[1])).join('');
const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

export async function readXlsx(buf) {
  const get = await unzip(buf);
  // shortcut: takes sheet1 (the BAQ export has one sheet); read workbook rels if exports get more sheets
  const sheet = await get('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('Geen werkblad gevonden in het xlsx-bestand.');
  const shared = [...((await get('xl/sharedStrings.xml')) || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const rows = [];
  for (const r of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (c[1].match(/\br="([A-Z]+\d+)"/) || [])[1], t = (c[1].match(/\bt="(\w+)"/) || [])[1], body = c[2] || '';
      const raw = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const val = t === 's' ? shared[+raw] : t === 'inlineStr' ? texts(body) : t === 'b' ? (raw === '1' ? 'True' : 'False') : raw === undefined ? '' : xml(raw);
      row[ref ? colIndex(ref) : row.length] = val ?? '';
    }
    rows.push(Array.from(row, x => x ?? ''));
  }
  return rows;
}
