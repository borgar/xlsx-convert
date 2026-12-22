import { describe, expect, test, vi } from 'vitest';
import { convertBinary } from './convertBinary.ts';
import { readFile } from 'node:fs/promises';
import { ZipArchive } from '@borgar/zip';

async function readFileAsArrayBuffer (path: string): Promise<ArrayBuffer> {
  const buf = await readFile(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

describe('convertBinary', () => {
  test('convertBinary should be exported', () => {
    expect(typeof convertBinary).toBe('function');
  });

  test('convert "numbers.xlsx"', async () => {
    const bin = await readFile('./tests/excel/numbers.xlsx');
    expect(await convertBinary(bin, 'numbers.xlsx')).toEqual({
      name: 'numbers.xlsx',
      sheets: [
        {
          cells: {
            A1: { v: 0 },
            A2: { v: 1 },
            A3: { v: 2 },
            A4: { v: 10000000 },
            A5: { v: 1e-9 },
            A6: { s: 1, v: 1e-90 },
            A7: { v: 1234.567879 },
            A8: { s: 2, v: 0.123 },
          },
          columns: [ { end: 1, size: 73, start: 1 } ],
          defaults: { colWidth: 65, rowHeight: 16 },
          hidden: 0,
          merges: [],
          name: 'Sheet1',
          rows: [],
          views: [ { activeCell: 'A9', workbookView: 0 } ],
        },
      ],
      calculationProperties: {
        epoch: 1900,
        iterate: false,
        iterateCount: 100,
        iterateDelta: 0.001,
      },
      formulas: [],
      names: [],
      tables: [],
      views: [
        {
          pos: [ 1080, 342 ],
          size: [ 1292, 728 ],
        },
      ],
      namedStyles: {
        Normal: { builtinId: 0, name: 'Normal', fontScheme: 'minor', fontSize: 12 },
        Percent: { builtinId: 5, name: 'Percent', fontScheme: 'minor', fontSize: 12, numberFormat: '0%' },
      },
      styles: [
        { fontScheme: 'minor', fontSize: 12 },
        { fontScheme: 'minor', fontSize: 12, numberFormat: '0.00E+00' },
        { extendsStyle: 'Percent', fontScheme: 'minor', fontSize: 12, numberFormat: '0.0%' },
      ],
      meta: {
        app: {
          name: 'Microsoft Excel',
          variant: 'Macintosh',
          version: '16.0300',
        },
      },
      // the theme is the same as the preset Office 2013–2022 theme, so only its key is kept
      themeId: '166925',
    });
  });

  describe('convert "image-backgrounds-dimensions.xlsx"', async () => {
    const bin = await readFile('./tests/excel/image-backgrounds-dimensions.xlsx');
    const imgName = 'xl/media/image1.png';

    test('convert normally', async () => {
      const jsf = await convertBinary(bin, 'image-backgrounds-dimensions.xlsx');
      expect(Object.keys(jsf.images!)).toStrictEqual([ imgName ]);
      expect(jsf.images![imgName].length).toBe(462658);
      expect(jsf.images![imgName].slice(0, 32)).toBe('data:image/png;base64,iVBORw0KGg');
    });

    test('convert with altering image callback', async () => {
      const jsf = await convertBinary(bin, 'image-backgrounds-dimensions.xlsx', {
        imageCallback: (_, name?: string) => name,
      });
      expect(Object.keys(jsf.images!)).toStrictEqual([ imgName ]);
      expect(jsf.images![imgName].length).toBe(19);
      expect(jsf.images![imgName]).toBe(imgName);
    });

    test('convert with void image callback', async () => {
      const jsf = await convertBinary(bin, 'image-backgrounds-dimensions.xlsx', {
        imageCallback: () => {},
      });
      expect(Object.keys(jsf.images!)).toStrictEqual([ imgName ]);
      expect(jsf.images![imgName].length).toBe(462658);
      expect(jsf.images![imgName].slice(0, 32)).toBe('data:image/png;base64,iVBORw0KGg');
    });
  });

  describe('warn callback', () => {
    // Returns an xlsx ArrayBuffer with a bad uniqueCount in the shared
    // strings table, which triggers a warning from handlerSharedStrings.
    async function makeBadSharedStringsXlsx () {
      const bin = await readFileAsArrayBuffer('./tests/excel/strings.xlsx');
      const zip = new ZipArchive(bin);
      const sstXml = (await zip.readText('xl/sharedStrings.xml'))!;
      const modified = sstXml.replace(/uniqueCount="\d+"/, 'uniqueCount="0"');
      await zip.write('xl/sharedStrings.xml', modified);
      return zip.toArrayBuffer();
    }

    test('warn callback is not called when there are no warnings', async () => {
      const warn = vi.fn();
      const bin = await readFile('./tests/excel/numbers.xlsx');
      await convertBinary(bin, 'numbers.xlsx', { warn });
      expect(warn).not.toHaveBeenCalled();
    });

    test('warn callback receives shared-strings mismatch warning', async () => {
      const modifiedBin = await makeBadSharedStringsXlsx();
      const warn = vi.fn();
      await convertBinary(modifiedBin, 'strings.xlsx', { warn });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toMatch(/String table: got \d+ entries, but expected 0/);
    });

    test('without warn callback, warnings are silent', async () => {
      const modifiedBin = await makeBadSharedStringsXlsx();
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await convertBinary(modifiedBin, 'strings.xlsx');
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });

    test('leaves out a chart that can\'t be read, and converts the rest of the workbook', async () => {
      const bin = await readFileAsArrayBuffer('./tests/excel/charts/chart-pie.xlsx');
      const zip = new ZipArchive(bin);
      await zip.write('xl/charts/chart1.xml', '<c:chartSpace xmlns:c="x"><c:chart><broken');
      const warn = vi.fn();
      const wb = await convertBinary(zip.toArrayBuffer(), 'chart-pie.xlsx', { warn });
      expect(wb.sheets).toHaveLength(1);
      expect(wb.charts).toBeUndefined();
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toMatch(/Chart .*chart1\.xml could not be converted/);
    });

    test('reads a picture fill in a chart from the chart part\'s relationships', async () => {
      const bin = await readFileAsArrayBuffer('./tests/excel/charts/chart-bar.xlsx');
      const zip = new ZipArchive(bin);
      // a 1x1 PNG
      const png = Uint8Array.from(atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      ), c => c.charCodeAt(0));
      await zip.write('xl/media/chartFill.png', png);
      const rels = (await zip.readText('xl/charts/_rels/chart1.xml.rels'))!;
      await zip.write('xl/charts/_rels/chart1.xml.rels', rels.replace('</Relationships>',
        '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"' +
        ' Target="../media/chartFill.png"/></Relationships>'));
      const types = (await zip.readText('[Content_Types].xml'))!;
      if (!types.includes('Extension="png"')) {
        await zip.write('[Content_Types].xml', types.replace('<Default ', '<Default Extension="png" ContentType="image/png"/><Default '));
      }
      const chartXml = (await zip.readText('xl/charts/chart1.xml'))!;
      await zip.write('xl/charts/chart1.xml', chartXml.replace('<a:solidFill><a:schemeClr val="accent1"/></a:solidFill>',
        '<a:blipFill><a:blip r:embed="rId9"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>'));
      const wb = await convertBinary(zip.toArrayBuffer(), 'chart-bar.xlsx');
      const chart = Object.values(wb.charts!)[0];
      const fill = chart.plots[0].series[0].shape?.fill;
      expect(fill).toMatchObject({ type: 'blip', mediaId: 'xl/media/chartFill.png' });
      expect(Object.keys(wb.images ?? {})).toContain('xl/media/chartFill.png');
    });

    test('warns when pivot table cache definition is missing', async () => {
      const bin = await readFileAsArrayBuffer('./tests/excel/pivot-table.xlsx');
      const zip = new ZipArchive(bin);
      // Remove the pivot cache definition file so the cache can't be resolved
      zip.delete('xl/pivotCache/pivotCacheDefinition1.xml');
      const modifiedBin = zip.toArrayBuffer();
      const warn = vi.fn();
      const wb = await convertBinary(modifiedBin, 'pivot-table.xlsx', { warn });
      expect(warn).toHaveBeenCalledOnce();
      expect(warn.mock.calls[0][0]).toMatch(/Pivot table.*dropped.*cache definition/);
      expect(wb.pivotTables).toBeUndefined();
    });
  });

  test('images from all sheets are collected (not lost to concurrent processing)', async () => {
    // charts-and-images.xlsx has two sheets:
    //   Sheet1: background picture (image5.png) + drawing with 3 charts
    //   Sheet2: drawing containing image6.png
    // Both images should appear in wb.images. A race condition in the
    // Promise.all sheet processing loop can cause one sheet's images to
    // overwrite another's because context.images is shared mutable state.
    const bin = await readFile('./tests/excel/charts-and-images.xlsx');
    const jsf = await convertBinary(bin, 'charts-and-images.xlsx');
    const imageKeys = Object.keys(jsf.images ?? {}).sort();
    expect(imageKeys).toStrictEqual([
      'xl/media/image5.png',
      'xl/media/image6.png',
    ]);
  });

  describe('CSE vs dynamic array formula distinction', () => {
    // cse.xlsx has two array formulas:
    //   A3: dynamic array (cm="1" on cell element)
    //   A4: CSE array (no cm attribute)
    // The distinction matters for roundtrip: jsf2xlsx must emit cm="1"
    // only on dynamic arrays, not on CSE formulas.

    test('dynamic array formula does not get cse flag', async () => {
      const bin = await readFile('./tests/excel/cse.xlsx');
      const jsf = await convertBinary(bin, 'cse.xlsx');
      const a3 = jsf.sheets[0].cells.A3;
      expect(a3.F).toBe('A3:D3');
      expect(a3.cse).toBeUndefined();
    });

    test('CSE array formula gets cse: true', async () => {
      const bin = await readFile('./tests/excel/cse.xlsx');
      const jsf = await convertBinary(bin, 'cse.xlsx');
      const a4 = jsf.sheets[0].cells.A4;
      expect(a4.F).toBe('A4:D4');
      expect(a4.cse).toBe(true);
    });
  });

  describe('calcPr fullCalcOnLoad / forceFullCalc', () => {
    // Set or remove a single boolean attribute on <calcPr>. Returns a fresh xlsx ArrayBuffer.
    async function withCalcPrAttr (attr: string, value: string | null): Promise<ArrayBuffer> {
      const bin = await readFileAsArrayBuffer('./tests/excel/numbers.xlsx');
      const zip = new ZipArchive(bin);
      const wbXml = await zip.readText('xl/workbook.xml');
      const stripped = wbXml!.replace(new RegExp(`\\s+${attr}="[^"]*"`, 'g'), '');
      const modified = value == null
        ? stripped
        : stripped.replace(/<calcPr([^/]*)\/>/, (_, attrs) => `<calcPr${attrs} ${attr}="${value}"/>`);
      await zip.write('xl/workbook.xml', modified);
      return zip.toArrayBuffer();
    }

    test('fullCalcOnLoad="1" sets calculationProperties.fullCalcOnLoad: true', async () => {
      const wb = await convertBinary(await withCalcPrAttr('fullCalcOnLoad', '1'), 'numbers.xlsx');
      expect(wb.calculationProperties?.fullCalcOnLoad).toBe(true);
    });

    test('fullCalcOnLoad="0" omits the field', async () => {
      const wb = await convertBinary(await withCalcPrAttr('fullCalcOnLoad', '0'), 'numbers.xlsx');
      expect(wb.calculationProperties?.fullCalcOnLoad).toBeUndefined();
    });

    test('absent fullCalcOnLoad omits the field', async () => {
      const wb = await convertBinary(await withCalcPrAttr('fullCalcOnLoad', null), 'numbers.xlsx');
      expect(wb.calculationProperties?.fullCalcOnLoad).toBeUndefined();
    });

    test('forceFullCalc="1" also sets calculationProperties.fullCalcOnLoad: true', async () => {
      const wb = await convertBinary(await withCalcPrAttr('forceFullCalc', '1'), 'numbers.xlsx');
      expect(wb.calculationProperties?.fullCalcOnLoad).toBe(true);
    });
  });

  describe('skipStyledEmptyCells', () => {
    // Style 1 in numbers.xlsx is numFmt-only (no fill/border), i.e. not "visible".
    // Inject a value-less <c r="B1" s="1"/> to make a style-only cell.
    async function withStyleOnlyCell (): Promise<ArrayBuffer> {
      const bin = await readFileAsArrayBuffer('./tests/excel/numbers.xlsx');
      const zip = new ZipArchive(bin);
      const sheetXml = await zip.readText('xl/worksheets/sheet1.xml');
      const modified = sheetXml!.replace(
        '<c r="A1"><v>0</v></c></row>',
        '<c r="A1"><v>0</v></c><c r="B1" s="1"/></row>',
      );
      await zip.write('xl/worksheets/sheet1.xml', modified);
      return zip.toArrayBuffer();
    }

    test('style-only cell is retained by default', async () => {
      const wb = await convertBinary(await withStyleOnlyCell(), 'numbers.xlsx');
      expect(wb.sheets[0].cells.B1).toEqual({ s: 1 });
    });

    test('style-only cell is dropped with skipStyledEmptyCells: true', async () => {
      const wb = await convertBinary(await withStyleOnlyCell(), 'numbers.xlsx', { skipStyledEmptyCells: true });
      expect(wb.sheets[0].cells.B1).toBeUndefined();
    });
  });

  describe('[0]! before a name', () => {
    async function withNamesAndFormula (names: string, formula: string): Promise<ArrayBuffer> {
      const bin = await readFileAsArrayBuffer('./tests/excel/numbers.xlsx');
      const zip = new ZipArchive(bin);
      const wbXml = await zip.readText('xl/workbook.xml');
      await zip.write('xl/workbook.xml', wbXml!.replace('</sheets>', `</sheets><definedNames>${names}</definedNames>`));
      const sheetXml = await zip.readText('xl/worksheets/sheet1.xml');
      await zip.write('xl/worksheets/sheet1.xml', sheetXml!.replace(
        '<c r="A1"><v>0</v></c></row>',
        `<c r="A1"><v>0</v></c><c r="B1"><f>${formula}</f><v>0</v></c></row>`,
      ));
      return zip.toArrayBuffer();
    }

    test('prefers a workbook-scoped name, even a hidden one', async () => {
      for (const hidden of [ '', ' hidden="1"' ]) {
        const names = `<definedName name="x"${hidden}>7</definedName>` +
          '<definedName name="x" localSheetId="0">5</definedName>';
        const wb = await convertBinary(await withNamesAndFormula(names, '[0]!x'), 'numbers.xlsx');
        expect(wb.formulas?.[wb.sheets[0].cells.B1.f as number]).toBe('numbers.xlsx!x');
      }
    });

    test('in a defined name, never falls back to a sheet-scoped name', async () => {
      const names = '<definedName name="n">[0]!x</definedName>' +
        '<definedName name="x" localSheetId="0">5</definedName>';
      const wb = await convertBinary(await withNamesAndFormula(names, '[0]!x'), 'numbers.xlsx');
      expect(wb.names?.find(d => d.name === 'n')?.value).toBe('numbers.xlsx!x');
      expect(wb.formulas?.[wb.sheets[0].cells.B1.f as number]).toBe('Sheet1!x');
    });

    test('in a sheet-scoped defined name, never falls back either', async () => {
      const names = '<definedName name="x" localSheetId="0">Sheet1!$A$1</definedName>' +
        '<definedName name="n" localSheetId="0">[0]!x</definedName>';
      const wb = await convertBinary(await withNamesAndFormula(names, 'Sheet1!n'), 'numbers.xlsx');
      expect(wb.names?.find(d => d.name === 'n')?.value).toBe('numbers.xlsx!x');
    });

    test('in a defined name, reads a workbook-scoped name listed after a sheet-scoped one', async () => {
      const names = '<definedName name="x" localSheetId="0">Sheet1!$A$1</definedName>' +
        '<definedName name="n" localSheetId="0">[0]!x</definedName>' +
        '<definedName name="x">7</definedName>';
      const wb = await convertBinary(await withNamesAndFormula(names, 'Sheet1!n'), 'numbers.xlsx');
      expect(wb.names?.find(d => d.name === 'n')?.value).toBe('numbers.xlsx!x');
    });
  });

  describe('region maps', () => {
    const file = './tests/excel/charts/chart-map.xlsx';
    const part = 'xl/charts/chartEx1.xml';

    test('keep the hidden names their data references use', async () => {
      const wb = await convertBinary(await readFileAsArrayBuffer(file), 'chart-map.xlsx');
      expect(wb.names).toEqual([
        { name: '_xlchart.v5.1', value: 'Map!$A$2:$A$6', hidden: true },
        { name: '_xlchart.v5.2', value: 'Map!$B$1', hidden: true },
        { name: '_xlchart.v5.3', value: 'Map!$B$2:$B$6', hidden: true },
        { name: '_xlchart.v5.4', value: 'Map!$C$1', hidden: true },
        { name: '_xlchart.v5.5', value: 'Map!$C$2:$C$6', hidden: true },
      ]);
    });

    test('keep their part, with an empty geocache', async () => {
      const bin = await readFileAsArrayBuffer(file);
      const original = await new ZipArchive(bin).readText(part);
      const wb = await convertBinary(bin, 'chart-map.xlsx');
      const dataUri = wb.images?.[part] ?? '';
      const prefix = 'data:application/vnd.ms-office.chartex+xml;base64,';
      expect(dataUri.startsWith(prefix)).toBe(true);
      const kept = Buffer.from(dataUri.slice(prefix.length), 'base64').toString('utf8');
      expect(kept.match(/<cx:binary><\/cx:binary>/g)).toHaveLength(2);
      // apart from the geocache data, the part is unchanged
      const withoutCache = (xml: string) => xml.replace(/<cx:binary>[^<]*<\/cx:binary>/g, '');
      expect(withoutCache(kept)).toBe(withoutCache(original!));
    });
  });

  describe('external link value metadata', () => {
    test('resolves a cached external cell vm against host richData and metadata', async () => {
      const bin = await readFileAsArrayBuffer('./tests/excel/external-refs.xlsx');
      const zip = new ZipArchive(bin);
      await zip.write(
        'xl/richData/rdrichvaluestructure.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<rvStructures xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="1">' +
        '<s t="_error"><k n="errorType" t="i"/></s></rvStructures>',
      );
      await zip.write(
        'xl/richData/rdrichvalue.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<rvData xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata" count="1">' +
        '<rv s="0"><v>8</v></rv></rvData>',
      );
      await zip.write(
        'xl/metadata.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"' +
        ' xmlns:xlrd="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata"' +
        ' xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray">' +
        '<metadataTypes count="2"><metadataType name="XLDAPR" cellMeta="1"/>' +
        '<metadataType name="XLRICHVALUE"/></metadataTypes>' +
        '<futureMetadata name="XLDAPR" count="1"><bk><extLst>' +
        '<ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}">' +
        '<xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata>' +
        '<futureMetadata name="XLRICHVALUE" count="1"><bk><extLst>' +
        '<ext uri="{3e2802c4-a4d2-4d8b-9148-e3be6c30e623}"><xlrd:rvb i="0"/></ext></extLst></bk></futureMetadata>' +
        '<cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata>' +
        '<valueMetadata count="1"><bk><rc t="2" v="0"/></bk></valueMetadata></metadata>',
      );
      const rels = (await zip.readText('xl/_rels/workbook.xml.rels'))!;
      await zip.write(
        'xl/_rels/workbook.xml.rels',
        rels.replace(
          '</Relationships>',
          '<Relationship Id="rId90" Type="http://schemas.microsoft.com/office/2017/06/relationships/rdRichValueStructure"' +
          ' Target="richData/rdrichvaluestructure.xml"/>' +
          '<Relationship Id="rId91" Type="http://schemas.microsoft.com/office/2017/06/relationships/rdRichValue"' +
          ' Target="richData/rdrichvalue.xml"/></Relationships>',
        ),
      );
      const extXml = (await zip.readText('xl/externalLinks/externalLink1.xml'))!;
      await zip.write(
        'xl/externalLinks/externalLink1.xml',
        extXml.replace('<cell r="A1"><v>12</v></cell>', '<cell r="A1" t="e" vm="1"><v>#VALUE!</v></cell>'),
      );

      const wb = await convertBinary(zip.toArrayBuffer(), 'external-refs.xlsx');
      expect(wb.externals?.[0].sheets[0].cells.A1).toEqual({ t: 'e', v: '#SPILL!' });
    });

    test('converts a cached external cell whose vm points at XLMDX metadata', async () => {
      const bin = await readFileAsArrayBuffer('./tests/excel/external-refs.xlsx');
      const zip = new ZipArchive(bin);
      await zip.write(
        'xl/metadata.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"' +
        ' xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray">' +
        '<metadataTypes count="2"><metadataType name="XLDAPR" cellMeta="1"/>' +
        '<metadataType name="XLMDX"/></metadataTypes>' +
        '<metadataStrings count="1"><s v="[Measures].[Amount]"/></metadataStrings>' +
        '<mdxMetadata count="1"><mdx n="0" f="v"><t c="1"><n x="0"/></t></mdx></mdxMetadata>' +
        '<futureMetadata name="XLDAPR" count="1"><bk><extLst>' +
        '<ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}">' +
        '<xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata>' +
        '<cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata>' +
        '<valueMetadata count="1"><bk><rc t="2" v="0"/></bk></valueMetadata></metadata>',
      );
      const extXml = (await zip.readText('xl/externalLinks/externalLink1.xml'))!;
      await zip.write(
        'xl/externalLinks/externalLink1.xml',
        extXml.replace('<cell r="A1"><v>12</v></cell>', '<cell r="A1" vm="1"><v>12</v></cell>'),
      );

      const wb = await convertBinary(zip.toArrayBuffer(), 'external-refs.xlsx');
      expect(wb.externals?.[0].sheets[0].cells.A1).toEqual({ v: 12 });
      expect(wb.unsupported).toContain('cell-mdx');
    });
  });
});
