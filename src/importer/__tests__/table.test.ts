import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseCsv, parseXlsx, readTable } from '../table';

/** Builds a tiny .xlsx in memory. The names and values in these tests are all made up. */
function makeXlsx(opts: { sheets?: { name: string; hidden?: boolean; xml: string }[]; shared?: string[] }): Uint8Array {
  const sheets = opts.sheets ?? [];
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
        .map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<?xml version="1.0"?><Relationships>${sheets
        .map((_s, i) => `<Relationship Id="rId${i + 1}" Type="x/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join('')}</Relationships>`,
    ),
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<?xml version="1.0"?><worksheet><sheetData>${s.xml}</sheetData></worksheet>`)));
  if (opts.shared) files['xl/sharedStrings.xml'] = strToU8(`<?xml version="1.0"?><sst>${opts.shared.map((s) => `<si>${s}</si>`).join('')}</sst>`);
  return zipSync(files);
}

describe('parseCsv', () => {
  it('reads plain rows, quotes, doubled quotes and line breaks inside quotes', () => {
    const t = parseCsv('a,b,c\r\n1,"two, with comma","say ""hi"""\r\n"line\nbreak",,x\r\n');
    expect(t).toEqual([
      ['a', 'b', 'c'],
      ['1', 'two, with comma', 'say "hi"'],
      ['line\nbreak', '', 'x'],
    ]);
  });
  it('ignores a leading byte-order mark and blank lines', () => {
    expect(parseCsv('﻿name,age\n\nTest Person,9\n')).toEqual([
      ['name', 'age'],
      ['Test Person', '9'],
    ]);
  });
});

describe('parseXlsx', () => {
  it('reads shared strings, inline strings, numbers, empty cells and gaps', () => {
    const data = makeXlsx({
      shared: ['<t>Last name</t>', '<t>First name</t>', '<t>Smith &amp; Sons</t>', '<r><t>Test</t></r><r><t> Person</t></r>'],
      sheets: [
        {
          name: 'Sheet1',
          xml:
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>Age</t></is></c></row>' +
            '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"/><c r="D2"><v>9</v></c></row>',
        },
      ],
    });
    expect(parseXlsx(data)).toEqual([
      ['Last name', 'First name', '', 'Age'],
      ['Smith & Sons', 'Test Person', '', '9'],
    ]);
  });

  it('skips a hidden first sheet and reads the first visible one', () => {
    const data = makeXlsx({
      sheets: [
        { name: 'Hidden', hidden: true, xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>secret</t></is></c></row>' },
        { name: 'Visible', xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>shown</t></is></c></row>' },
      ],
    });
    expect(parseXlsx(data)).toEqual([['shown']]);
  });

  it('places cells by their reference, so blank rows in the middle do not shift anything', () => {
    const data = makeXlsx({
      sheets: [
        {
          name: 'S',
          xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>h</t></is></c></row><row r="4"><c r="B4" t="inlineStr"><is><t>x</t></is></c></row>',
        },
      ],
    });
    expect(parseXlsx(data)).toEqual([
      ['h', ''],
      ['', 'x'],
    ]);
  });
});

describe('readTable', () => {
  it('chooses csv or xlsx by looking at the file', () => {
    const csv = new TextEncoder().encode('a,b\n1,2\n');
    expect(readTable('x.csv', csv.buffer as ArrayBuffer)).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    const x = makeXlsx({ sheets: [{ name: 'S', xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>ok</t></is></c></row>' }] });
    expect(readTable('x.xlsx', x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) as ArrayBuffer)).toEqual([['ok']]);
  });
  it('explains what to do with an older .xls file', () => {
    const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]);
    expect(() => readTable('x.xls', old.buffer as ArrayBuffer)).toThrow(/save it as \.xlsx or \.csv/);
  });
});
