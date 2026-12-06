import { strFromU8, unzipSync } from 'fflate';

/** A sheet as rows of text cells. The first row is normally the headings. */
export type Table = string[][];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e.toLowerCase()] ?? '';
  });
}

/** Comma separated text (also copes with quotes, doubled quotes, line breaks inside quotes and a leading byte-order mark). */
export function parseCsv(text: string): Table {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: Table = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function columnNumber(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function textOf(xml: string): string {
  const parts: string[] = [];
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) parts.push(m[1] ?? '');
  return decodeEntities(parts.join(''));
}

/** The first visible worksheet of an .xlsx file, read without any spreadsheet library. */
export function parseXlsx(data: Uint8Array): Table {
  const files = unzipSync(data, {
    filter: (f) => f.name === 'xl/workbook.xml' || f.name === 'xl/_rels/workbook.xml.rels' || f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/[^/]+\.xml$/.test(f.name),
  });
  const read = (name: string): string | null => (files[name] ? strFromU8(files[name]) : null);

  // Which worksheet file is the first visible sheet?
  let sheetPath: string | null = null;
  const wb = read('xl/workbook.xml');
  const rels = read('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const sheetRe = /<sheet\b([^>]*?)\/?>/g;
    let m: RegExpExecArray | null;
    while ((m = sheetRe.exec(wb))) {
      if (/\bstate="(hidden|veryHidden)"/.test(m[1])) continue;
      const rid = /\br:id="([^"]+)"/.exec(m[1])?.[1];
      if (!rid) continue;
      const relRe = /<Relationship\b([^>]*?)\/?>/g;
      let r: RegExpExecArray | null;
      while ((r = relRe.exec(rels))) {
        if (new RegExp(`\\bId="${rid}"`).test(r[1])) {
          const target = /\bTarget="([^"]+)"/.exec(r[1])?.[1];
          if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
        }
      }
      break;
    }
  }
  if (!sheetPath || !files[sheetPath]) {
    sheetPath = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0] ?? null;
  }
  const sheetXml = sheetPath ? read(sheetPath) : null;
  if (!sheetXml) throw new Error('That file does not look like an Excel workbook with a sheet in it.');

  const shared: string[] = [];
  const sst = read('xl/sharedStrings.xml');
  if (sst) {
    const siRe = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
    let m: RegExpExecArray | null;
    while ((m = siRe.exec(sst))) shared.push(textOf((m[1] ?? '').replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')));
  }

  const grid = new Map<number, Map<number, string>>();
  let maxRow = -1;
  let maxCol = -1;
  let autoRow = -1;
  const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let m: RegExpExecArray | null;
  while ((m = cellRe.exec(sheetXml))) {
    const attrs = m[1];
    const body = m[2] ?? '';
    const ref = /\br="([A-Za-z]+)(\d+)"/.exec(attrs);
    const col = ref ? columnNumber(ref[1]) : 0;
    const row = ref ? parseInt(ref[2], 10) - 1 : ++autoRow;
    autoRow = Math.max(autoRow, row);
    const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? 'n';
    let value = '';
    if (type === 'inlineStr') value = textOf(body);
    else {
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1];
      if (v !== undefined) {
        if (type === 's') value = shared[parseInt(v, 10)] ?? '';
        else if (type === 'b') value = v.trim() === '1' ? 'TRUE' : 'FALSE';
        else value = decodeEntities(v);
      }
    }
    if (value === '') continue;
    let r = grid.get(row);
    if (!r) grid.set(row, (r = new Map()));
    r.set(col, value);
    maxRow = Math.max(maxRow, row);
    maxCol = Math.max(maxCol, col);
  }

  const table: Table = [];
  for (let r = 0; r <= maxRow; r++) {
    const cells = grid.get(r);
    if (!cells) continue;
    const out: string[] = new Array<string>(maxCol + 1).fill('');
    for (const [c, v] of cells) out[c] = v;
    table.push(out);
  }
  return table;
}

/** Read an uploaded .xlsx or .csv file into rows of text. */
export function readTable(fileName: string, data: ArrayBuffer): Table {
  const bytes = new Uint8Array(data);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isOldExcel = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (isOldExcel || /\.xls$/i.test(fileName)) {
    throw new Error('That is an older Excel file (.xls). Open it in Excel or Google Sheets and save it as .xlsx or .csv, then choose it again.');
  }
  if (isZip) return parseXlsx(bytes);
  return parseCsv(new TextDecoder('utf-8').decode(bytes));
}
