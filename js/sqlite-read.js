// Чтение файла базы SQLite прямо в телефоне (2.45, приём поездок из «Блокнота машиниста»).
// Только чтение таблиц, без чужих библиотек и WebAssembly (иначе пришлось бы ослабить CSP).
// Формат файла — https://www.sqlite.org/fileformat.html. Файл чужой и непроверенный: каждая страница
// и каждое смещение проверяются, круги в дереве страниц и слишком большие таблицы обрываются ошибкой.
const MAGIC = 'SQLite format 3\u0000';
export const ROWS_MAX = 50000;

export class SqliteError extends Error {}
const bad = (msg = 'Файл повреждён или это не база данных.') => { throw new SqliteError(msg); };

// Номер переменной длины (1–9 байт, старший бит — «дальше ещё байт»)
function varint(b, p) {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    if (p + i >= b.length) bad();
    const c = b[p + i];
    v = v * 128 + (c & 0x7f);
    if (c < 0x80) return [v, p + i + 1];
  }
  if (p + 8 >= b.length) bad();
  return [v * 256 + b[p + 8], p + 9];
}

export function openSqlite(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b.length < 512 || String.fromCharCode(...b.subarray(0, 16)) !== MAGIC) bad('Это не файл базы данных.');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pageSize = dv.getUint16(16);
  if (pageSize === 1) pageSize = 65536;
  if (pageSize < 512 || pageSize & (pageSize - 1)) bad();
  const usable = pageSize - b[20];
  if (usable < 480) bad();
  const enc = dv.getUint32(56);
  const td = new TextDecoder(enc === 2 ? 'utf-16le' : enc === 3 ? 'utf-16be' : 'utf-8');
  const pages = Math.floor(b.length / pageSize);
  const page = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > pages) bad();
    return (n - 1) * pageSize;
  };

  // Содержимое ячейки с учётом страниц переполнения
  function payload(off, size, cellEnd) {
    const X = usable - 35;
    if (size <= X) { if (off + size > cellEnd) bad(); return b.subarray(off, off + size); }
    const M = Math.floor((usable - 12) * 32 / 255) - 23;
    let K = M + ((size - M) % (usable - 4));
    if (K > X) K = M;
    if (off + K + 4 > b.length) bad();
    const out = new Uint8Array(size);
    out.set(b.subarray(off, off + K), 0);
    let got = K; let next = dv.getUint32(off + K); const seen = new Set();
    while (got < size) {
      if (!next || seen.has(next)) bad();
      seen.add(next);
      const po = page(next);
      const n = Math.min(usable - 4, size - got);
      out.set(b.subarray(po + 4, po + 4 + n), got);
      got += n; next = dv.getUint32(po);
    }
    return out;
  }

  function record(p) {
    const [hs, h0] = varint(p, 0);
    if (hs > p.length) bad();
    const types = []; let h = h0;
    while (h < hs) { const [t, n] = varint(p, h); types.push(t); h = n; }
    const vals = []; let o = hs;
    const pdv = new DataView(p.buffer, p.byteOffset, p.byteLength);
    const int = (len) => {
      if (o + len > p.length) bad();
      let u = 0; for (let i = 0; i < len; i++) u = u * 256 + p[o + i];
      const v = p[o] & 0x80 ? u - 2 ** (8 * len) : u; // знак — в старшем бите
      o += len; return v;
    };
    for (const t of types) {
      if (t === 0) vals.push(null);
      else if (t >= 1 && t <= 4) vals.push(int(t));
      else if (t === 5) vals.push(int(6));
      else if (t === 6) { if (o + 8 > p.length) bad(); vals.push(Number(pdv.getBigInt64(o))); o += 8; }
      else if (t === 7) { if (o + 8 > p.length) bad(); vals.push(pdv.getFloat64(o)); o += 8; }
      else if (t === 8) vals.push(0);
      else if (t === 9) vals.push(1);
      else if (t >= 12) {
        const len = Math.floor((t - 12) / 2);
        if (o + len > p.length) bad();
        const raw = p.subarray(o, o + len); o += len;
        vals.push(t % 2 ? td.decode(raw) : raw.slice());
      } else bad();
    }
    return vals;
  }

  // Все строки таблицы по номеру корневой страницы: [rowid, значения]
  function rows(root) {
    const out = []; const seen = new Set();
    const walk = (n, depth) => {
      if (depth > 40 || seen.has(n)) bad();
      seen.add(n);
      const base = page(n); const hdr = base + (n === 1 ? 100 : 0);
      const type = b[hdr];
      const cells = dv.getUint16(hdr + 3);
      const ptrs = hdr + (type === 0x05 ? 12 : 8);
      if (ptrs + cells * 2 > base + pageSize) bad();
      if (type === 0x05) {
        for (let i = 0; i < cells; i++) {
          const c = base + dv.getUint16(ptrs + i * 2);
          if (c + 4 > base + pageSize) bad();
          walk(dv.getUint32(c), depth + 1);
        }
        walk(dv.getUint32(hdr + 8), depth + 1);
      } else if (type === 0x0d) {
        for (let i = 0; i < cells; i++) {
          const c = base + dv.getUint16(ptrs + i * 2);
          if (c >= base + pageSize) bad();
          const [size, p1] = varint(b, c);
          const [rowid, p2] = varint(b, p1);
          out.push([rowid, record(payload(p2, size, base + pageSize))]);
          if (out.length > ROWS_MAX) bad('В файле слишком много записей.');
        }
      } else bad();
    };
    walk(root, 0);
    return out;
  }

  const master = rows(1).map(([, v]) => ({ type: v[0], name: v[1], root: v[3], sql: v[4] }));
  const tables = new Map(master.filter((m) => m.type === 'table' && typeof m.name === 'string').map((m) => [m.name.toLowerCase(), m]));

  return {
    has: (name) => tables.has(String(name).toLowerCase()),
    columns: (name) => columnsOf(tables.get(String(name).toLowerCase())?.sql),
    // Строки таблицы объектами { столбец: значение }; INTEGER PRIMARY KEY — это rowid
    all(name) {
      const m = tables.get(String(name).toLowerCase());
      if (!m) return [];
      const cols = columnsOf(m.sql);
      return rows(m.root).map(([rowid, v]) => {
        const o = {};
        cols.forEach((c, i) => { o[c.name] = c.rowid ? (v[i] ?? rowid) : (i < v.length ? v[i] : null); });
        return o;
      });
    },
  };
}

// Столбцы из текста CREATE TABLE: имя и «это rowid» (INTEGER PRIMARY KEY)
export function columnsOf(sql) {
  const s = String(sql || '');
  const a = s.indexOf('('); const z = s.lastIndexOf(')');
  if (a < 0 || z < a) return [];
  const parts = []; let depth = 0; let cur = '';
  for (const ch of s.slice(a + 1, z)) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts.map((x) => x.trim()).filter((x) => x && !/^(primary|foreign|unique|check|constraint)\b/i.test(x)).map((x) => {
    const m = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))\s*(.*)$/s.exec(x);
    const name = (m[1] || m[2] || m[3] || m[4]).toLowerCase();
    return { name, rowid: /^integer\s+primary\s+key/i.test(m[5].trim()) };
  });
}
