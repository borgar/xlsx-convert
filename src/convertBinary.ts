import { attr } from './utils/attr.ts';
import { convertStyles } from './utils/convertStyles.ts';
import { resolveColumnMdw } from './utils/mdw.ts';
import { ConversionContext } from './ConversionContext.ts';
import type { Rel } from './handler/rels.ts';
import { handlerWorkbook } from './handler/workbook.ts';
import { handlerSharedStrings } from './handler/sharedstrings.ts';
import { handlerPersons } from './handler/persons.ts';
import { handlerTheme } from './handler/theme.ts';
import { findPresetThemeId } from './utils/matchesPresetTheme.ts';
import { handlerAppdata } from './handler/appdata.ts';
import { handlerStyles } from './handler/styles.ts';
import { handlerRDStruct } from './handler/rdstuct.ts';
import { handlerRDValue } from './handler/rdvalue.ts';
import { handlerMetaData } from './handler/metadata.ts';
import { handlerComments } from './handler/comments.ts';
import { handlerNotes } from './handler/notes.ts';
import { handlerWorksheet } from './handler/worksheet.ts';
import { handlerExternal } from './handler/external.ts';
import { handlerTable } from './handler/table.ts';
import { handlerPivotCacheDefinition } from './handler/pivotTables/pivotCacheDefinition.ts';
import { handlerPivotCacheRecords } from './handler/pivotTables/pivotCacheRecords.ts';
import { handlerPivotTable } from './handler/pivotTable.ts';
import type { Chart, Workbook as JSFWorkbook, PivotTable, PivotCache } from '@jsfkit/types';
import type { ConversionOptions } from './index.ts';
import { InvalidFileError, MissingSheetError } from './errors.ts';
import { handlerDrawing } from './handler/drawing.ts';
import { arrayBufferToDataUri } from './utils/arrayBufferToDataUri.ts';
import { getMimeType } from './utils/getMimeType.ts';
import { isLikelyGSExport } from './utils/isLikelyGSExport.ts';
import { handlerChart } from './handler/chart.ts';
import { handlerChartUserShapes } from './handler/chartUserShapes.ts';
import { emptyGeoCache } from './handler/charts/emptyGeoCache.ts';
import { dropMissingCharts } from './handler/drawings/dropMissingCharts.ts';
import { convertChartSpace } from './handler/charts/convertChartSpace.ts';
import { convertChartSpaceEx } from './handler/charts/convertChartSpaceEx.ts';
import { XlsxArchive } from './XlsxArchive.ts';
import { cleanWorkbookName } from './utils/cleanWorkbookName.ts';
import { getFirstChild } from './utils/getFirstChild.ts';
import { handlerCustomdata } from './handler/customdata.ts';
import {
  CHARTEX_MIME, MISSING_ASSET_EXT, MISSING_ASSET_PQ, MISSING_ASSET_PY, MISSING_ASSET_VBA, MISSING_CHART,
  MISSING_CHART_CHARTEX, MISSING_CHART_PIVOT, MISSING_VIEW_TABSELECTED, type UnsupportedTag,
} from './constants.ts';

/**
 * This is the same structure as a {@link https://jsfkit.github.io/types/Workbook/ JSF Workbook} but
 * with a property added: `unsupported`. It is a list of tags for feature that the converter encountered
 * during the reading process but did not handle.
 *
 * The tags emitted are as follows:
 *
 * | Tag | Feature
 * |--- |---
 * | `asset-3d` | 3D image
 * | `asset-ext` | Extension object (likely Office Script)
 * | `asset-oo` | Office Object
 * | `asset-pq` | Power Query
 * | `asset-py` | Python
 * | `asset-svg` | SVG image
 * | `asset-vba` | VBA project
 * | `asset-vml` | VML drawing
 * | `border-diagonal` | Diagonal border
 * | `calc-precision` | "Set precision as displayed" setting
 * | `cell-checkbox` | Cell checkbox
 * | `cell-hide` | Hidden cell (formula)
 * | `cell-indent` | Cell indentation
 * | `cell-lock` | Protected cells
 * | `cell-mdx` | OLAP cube (MDX) metadata on cell values
 * | `cell-rtf` | Rich text in cells
 * | `chart` | Charts that can't be converted, such as a stock chart without three or four series
 * | `chart-chartex` | Extended (ChartEx) charts that aren't converted yet, such as region maps (see below)
 * | `chart-pivot` | Pivot charts
 * | `col-group` | Grouped columns
 * | `data-validation` | Data validation
 * | `note-rtf` | Rich text in notes
 * | `print-gridlines` | Print sheet gridlines
 * | `print-headings` | Print sheet headings
 * | `print-setup` | Print page setup
 * | `row-group` | Grouped rows
 * | `scenario` | Scenarios
 * | `shape-diagram` | Diagram / SmartArt
 * | `shape-effect` | Shadow, Reflection, 3D effects, ...
 * | `shape-math` | Equations
 * | `shape-texteffect` | Shadow, Reflection, 3D effects, ...
 * | `sheet-autofilter` | Sheet autofilter
 * | `sheet-background` | Sheet background image
 * | `sheet-lock` | Protected sheets
 * | `sheet-rtl` | Right-to-left sheet view
 * | `sheet-tabcolor` | Sheet tab color
 * | `sparkline` | Sparklines
 * | `table-filter-button` | Hide/show table filter buttons
 * | `table-insertrow` | Table insert row
 * | `table-slicer` | Table slicer
 * | `table-sortstate` | Table sort-state
 * | `table-style-custom` | Custom table style
 * | `time-slicer` | Time slicer
 * | `view-custom` | Custom views
 * | `view-formulas` | Show formulas in a sheet
 * | `view-gridlines-color` | Changed gridlines color
 * | `view-headings` | Hide/show headings on sheet
 * | `view-outline-symbols` | Hide/Show grouped row/col UI
 * | `view-pane-split` | Split panes
 * | `view-tabselected` | Selected tabs
 * | `view-zeros` | Hide zero results
 * | `workbook-lock` | Protected workbook
 * | `workbook-meta` | Workbook properties
 * | `workbook-meta-custom` | Workbook custom properties
 *
 * A region map isn't converted, but its ChartEx part is kept as it is: it's stored as a data URI in
 * `Workbook.images`, under its part path (for example `xl/charts/chartEx1.xml`), and its drawing
 * frame's `chartId` refers to it. Renderers find no chart under that ID, and writers can write the
 * part back.
 *
 * As the capabilities of xlsx-convert grow, this list is expected to get smaller and eventually disappear.
 */
export type Workbook = JSFWorkbook & {
  /**
   * A list of tags idenifying xlsx features that the converter encountered in a workbook
   * but did not handle.
   */
  unsupported?: UnsupportedTag[]
};

/**
 * Default conversion options
 */
const DEFAULT_OPTIONS: ConversionOptions = {
  skipMerged: true,
  cellFormulas: false,
  preferHyperlinkFormulas: false,
  skipStyledEmptyCells: false,
  reportUnsupported: true,
};

/**
 * Convert an XLSX binary into a JSON format.
 *
 * The returned JSF structure contains most of the data from the original file, although some details
 * may be lost in the conversion process.
 *
 * @param buffer Buffer containing the file to convert
 * @param filename Name of the file being converted
 * @param [options] Conversion options
 * @return A JSON spreadsheet formatted object.
 */
export async function convertBinary (
  buffer: Buffer | ArrayBuffer,
  filename: string,
  options?: ConversionOptions,
): Promise<Workbook> {
  options = Object.assign({}, DEFAULT_OPTIONS, options);
  const xlsx = new XlsxArchive(buffer);

  // manifest
  const baseRels = await xlsx.readRels();
  const wbRel = baseRels.find(d => d.type === 'officeDocument');
  if (!wbRel) {
    throw new InvalidFileError('Input is missing a workbook definition');
  }

  const context = new ConversionContext();
  context.rels = await xlsx.readRels(wbRel.target);
  context.options = options;
  context.filename = cleanWorkbookName(filename, false) || 'Untitled.xlsx';
  context.isLikelyGSExport = isLikelyGSExport(xlsx.zip);

  // workbook - read DOM first to get externalReferences order
  const wbDom = await xlsx.readXML(wbRel.target);
  if (!wbDom) {
    throw new InvalidFileError('Input is missing a workbook');
  }

  // external links - use order from <externalReferences> in workbook.xml,
  // not the document order in workbook.xml.rels (which can differ)
  const extRefRIds = wbDom?.getElementsByTagName('externalReference').map(d => attr(d, 'r:id')) ?? [];
  for (const rId of extRefRIds) {
    const rel = context.rels.find(d => d.id === rId);
    if (rel) {
      const extRels = await xlsx.readRels(rel.target);
      const targetRel = extRels.find(d => d.id === 'rId1');
      const target = targetRel?.target && cleanWorkbookName(targetRel?.target);
      if (target) {
        const exDoc = await xlsx.readXML(rel.target);
        if (exDoc) {
          const exlink = handlerExternal(exDoc, target, extRels);
          context.externalLinks.push(exlink);
          if (targetRel.type.endsWith('xlPathMissing')) {
            exlink.pathMissing = true;
          }
        }
      }
      else {
        // TODO: Throw in strict mode?
      }
    }
  }

  // workbook
  const wb: Workbook = handlerWorkbook(wbDom, context);
  context.workbook = wb;
  // copy external links in
  if (context.externalLinks.length) {
    wb.externals = context.externalLinks;
  }

  // strings
  context.sst = await xlsx.readRel(context, 'sharedStrings', handlerSharedStrings, []);

  // persons
  const people = await xlsx.readRel(context, 'person', handlerPersons, []);

  // richData
  context.richStruct = await xlsx.readRel(context, 'rdRichValueStructure', handlerRDStruct, []);
  context.richValues = await xlsx.readRel(context, 'rdRichValue', handlerRDValue, []);

  // metadata
  context.metadata = await xlsx.readRel(context, 'sheetMetadata', handlerMetaData, { cells: [], values: [] });

  // styles — read early so numFmts are available for pivot cache/table parsing
  const styleDefs = await xlsx.readRel(context, 'styles', handlerStyles);

  // pivot caches (workbook-level) — prefer order from <pivotCaches> in workbook.xml
  // over the document order in workbook.xml.rels (which can differ)
  const pivotCacheRIds = wbDom.querySelectorAll('pivotCaches > pivotCache')
    .map(d => attr(d, 'r:id'));
  const pivotCacheRels = pivotCacheRIds.length > 0
    ? pivotCacheRIds.map(rId => context.rels.find(d => d.id === rId)).filter((d): d is Rel => d != null)
    : context.rels.filter(d => d.type === 'pivotCacheDefinition');

  const cacheResults = await Promise.all(pivotCacheRels.map(async cacheRel => {
    const [ cacheDom, cacheDefRels ] = await Promise.all([
      xlsx.readXML(cacheRel.target),
      xlsx.readRels(cacheRel.target),
    ]);
    if (!cacheDom) { return null; }
    const cache = handlerPivotCacheDefinition(cacheDom, styleDefs?.numFmts);
    if (!cache) { return null; }
    // read the cache records via the cache definition's rels
    const recordsRel = cacheDefRels.find(d => d.type === 'pivotCacheRecords');
    if (recordsRel) {
      const recordsDom = await xlsx.readXML(recordsRel.target);
      if (recordsDom) {
        const records = handlerPivotCacheRecords(recordsDom);
        if (records.length > 0) {
          cache.records = records;
        }
      }
    }
    return { cache, target: cacheRel.target };
  }));
  const cachePathToCache = new Map<string, PivotCache>();
  for (const result of cacheResults) {
    if (result) {
      cachePathToCache.set(result.target, result.cache);
    }
  }

  // theme: a theme that is the same as a preset Office theme is left out, and only the preset's key
  // is kept. The key comes from the theme itself, because `defaultThemeVersion` may not match it.
  const theme = await xlsx.readRel(context, 'theme', handlerTheme);
  if (theme) {
    context.theme = theme;
    const themeId = findPresetThemeId(theme, context.defaultThemeVersion);
    if (themeId) {
      wb.themeId = themeId;
    }
    else {
      wb.theme = theme;
    }
  }

  // convert styles to JSF format (styleDefs was read earlier for pivot numFmtId resolution)
  const { styles, namedStyles } = convertStyles(styleDefs);
  wb.styles = styles;
  if (styleDefs?.diffStyles.length) {
    wb.diffStyles = styleDefs.diffStyles;
  }
  if (Object.keys(namedStyles).length > 0) {
    wb.namedStyles = namedStyles;
  }

  // The Normal font (cellStyleXfs[0], defaulting to the theme minor typeface) sets the MDW that every
  // column width is recorded against; resolve it once for the worksheet handlers.
  const normalFont = styleDefs?.cellStyleXfs[0]?.font ?? styleDefs?.font[0];
  const fontScheme = context.theme?.fontScheme;
  const normalFamily = (normalFont?.name ||
    (normalFont?.scheme === 'major'
      ? fontScheme?.major.latin.typeface
      : fontScheme?.minor.latin.typeface) ||
    'Aptos Narrow');
  context.normalMdw = resolveColumnMdw(normalFamily, normalFont?.size ?? 11, context.options);

  const pivotTables: PivotTable[] = [];

  // the hidden names that kept region map parts use, in lower case
  const keptChartNames = new Set<string>();

  // worksheets — processed sequentially to avoid shared-state races
  for (const [ index, sheetLink ] of context.sheetLinks.entries()) {
    const sheetRel = context.rels.find(d => d.id === sheetLink.rId);
    if (sheetRel) {
      const sheetName = sheetLink.name || `Sheet${sheetLink.index}`;
      const sheetRels = await xlsx.readRels(sheetRel.target);

      // tables are accessed when external refs are normalized, so they have
      // to be read before that happens
      const tableRels = sheetRels.filter(rel => rel.type === 'table');
      for (const tableRel of tableRels) {
        const tableDom = await xlsx.readXML(tableRel.target);
        const table = handlerTable(tableDom, context);
        if (table) {
          table.sheet = sheetName;
          wb.tables!.push(table);
        }
      }

      const pivotTableRels = sheetRels.filter(rel => rel.type === 'pivotTable');
      await Promise.all(pivotTableRels.map(async ptRel => {
        const [ ptDom, ptRels ] = await Promise.all([
          xlsx.readXML(ptRel.target),
          xlsx.readRels(ptRel.target),
        ]);
        if (ptDom) {
          const pt = handlerPivotTable(ptDom, styleDefs?.numFmts);
          if (pt) {
            pt.sheet = sheetName;
            // resolve cache from pivot table's rels -> pivotCacheDefinition
            const ptCacheRel = ptRels.find(d => d.type === 'pivotCacheDefinition');
            if (ptCacheRel) {
              const cache = cachePathToCache.get(ptCacheRel.target);
              if (cache) { pt.cache = cache; }
            }
            // Only include pivot tables whose cache was successfully parsed
            if (pt.cache != null) {
              pivotTables.push(pt as PivotTable);
            }
            else {
              context.warn(`Pivot table "${pt.name}" on sheet "${sheetName}" dropped: cache definition not found (rel target: ${ptCacheRel?.target ?? 'none'})`);
            }
          }
        }
      }));

      // convert the sheet
      const sheetFile = await xlsx.readXML(sheetRel.target);
      if (!sheetFile) {
        throw new MissingSheetError('Missing sheet file: ' + sheetRel.target);
      }

      context.images = [];
      context.charts = [];
      const sh = handlerWorksheet(sheetFile, context, sheetRels, sheetName);

      // Notes (old school, 90s, sticky notes).
      const notes = await xlsx.readRel(context, 'comments', handlerNotes, [], sheetRels);
      if (notes.length > 0) {
        sh.notes = notes;
      }

      // Threaded comments (since Excel 2019).
      const comments = await xlsx.readRel(context, 'threadedComment', handlerComments, [], sheetRels);
      if (comments.length > 0) {
        sh.comments = comments;
      }

      wb.sheets[index] = sh;

      if (context.images.length) {
        // process drawings (these may contain either charts or images)
        for (const img of context.images) {
          if (img.type === 'drawing') {
            const drawingDom = await xlsx.readXML(img.rel.target);
            context.drawingRels = await xlsx.readRels(img.rel.target);
            sh.drawings = handlerDrawing(drawingDom, context);
          }
        }
        // process charts
        const keptChartParts: Record<string, string> = {};
        for (const part of context.charts) {
          if (part.type !== 'chart' && part.type !== 'chartEx') { continue; }
          const isChartEx = part.type === 'chartEx';
          const tagsBefore = new Set(context.unsupported);
          const keep = isChartEx ? MISSING_CHART_CHARTEX : MISSING_CHART;
          let chart: Chart | undefined;
          // whether this is a region map, whose part is kept as it is (see below)
          let isRegionMap = false;
          // the hidden names that a region map's data references use
          let regionMapNames: string[] = [];
          const drawingRels = context.drawingRels;
          const imagesBefore = context.images.length;
          try {
            const chartDom = await xlsx.readXML(part.rel.target);
            if (!chartDom) { continue; }
            if (!isChartEx && getFirstChild(chartDom.root, 'pivotSource')) {
              context.unsupported.add(MISSING_CHART_PIVOT);
              tagsBefore.add(MISSING_CHART_PIVOT);
            }
            // A picture fill in a chart refers to the chart part's own relationships.
            context.drawingRels = await xlsx.readRels(part.rel.target);
            if (isChartEx) {
              const chartSpace = handlerChart(chartDom, context, true);
              isRegionMap = !!chartSpace.chart.plotArea?.series.some(s => s.layoutId === 'regionMap');
              if (isRegionMap) {
                regionMapNames = chartDom.getElementsByTagName('f')
                  .map(f => f.textContent.trim().toLowerCase())
                  .filter(name => name.startsWith('_xlchart.'));
              }
              chart = convertChartSpaceEx(chartSpace, context);
            }
            else {
              chart = convertChartSpace(handlerChart(chartDom, context), context);
              // the shapes drawn on the chart are in a part of their own, with its own relationships
              const userShapesId = getFirstChild(chartDom.root, 'userShapes')?.getAttribute('r:id');
              const userShapesRel = userShapesId ? context.drawingRels.find(r => r.id === userShapesId) : undefined;
              if (chart && userShapesRel) {
                context.drawingRels = await xlsx.readRels(userShapesRel.target);
                const userShapes = handlerChartUserShapes(await xlsx.readXML(userShapesRel.target), context);
                if (userShapes.length) {
                  chart.userShapes = userShapes;
                }
              }
            }
          }
          catch (err) {
            // A chart that can't be read is left out, rather than failing the whole workbook.
            context.unsupported.add(keep);
            context.warn(`Chart ${part.rel.target} could not be converted: ${(err as Error).message}`);
          }
          finally {
            context.drawingRels = drawingRels;
          }
          if (!chart && isRegionMap) {
            // JSF can't express a region map, so its part is kept, in `Workbook.images` under its
            // part path, and its drawing frame refers to it. Its data references are Excel's hidden
            // names, which are kept in `Workbook.names` so engines can update them. Its geocache is
            // emptied, because Excel rebuilds it.
            const partText = await xlsx.readText(part.rel.target);
            if (partText) {
              const bytes = new TextEncoder().encode(emptyGeoCache(partText));
              const partData = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
              keptChartParts[part.rel.target] = await arrayBufferToDataUri(partData, CHARTEX_MIME);
              regionMapNames.forEach(name => keptChartNames.add(name));
            }
          }
          if (!chart) {
            // so are the pictures it uses
            context.images.length = imagesBefore;
            // A chart that isn't converted only reports that, not the details the parser met.
            for (const tag of context.unsupported) {
              if (!tagsBefore.has(tag) && tag !== keep) {
                context.unsupported.delete(tag);
              }
            }
          }
          else {
            wb.charts ??= {};
            wb.charts[part.rel.target] = chart;
          }
        }
        if (sh.drawings) {
          sh.drawings = dropMissingCharts(sh.drawings, { ...wb.charts, ...keptChartParts });
        }

        // process images
        let imageCount = 0;
        const images: Record<string, string> = {};
        for (const img of context.images) {
          if (img.type === 'picture') {
            // sheet.background = ...

            // only do this once per image file
            if (!images[img.rel.target]) {
              // img.rel.type should be "image"
              const fileData = await xlsx.readBinary(img.rel.target);
              if (fileData) {
                let imageValue: string | null = null;
                if (options.imageCallback) {
                  const ret = await options.imageCallback(fileData, img.rel.target);
                  if (typeof ret === 'string') { imageValue = ret; }
                }
                if (typeof imageValue !== 'string') {
                  const mime = getMimeType(img.rel.target);
                  imageValue = await arrayBufferToDataUri(fileData, mime);
                }
                images[img.rel.target] = imageValue;
                imageCount++;
              }
            }
          }
        }
        if (imageCount) {
          wb.images ??= {};
          Object.assign(wb.images, images);
        }
        if (Object.keys(keptChartParts).length) {
          wb.images ??= {};
          Object.assign(wb.images, keptChartParts);
        }
      }
    }
    else {
      // TODO: add strict mode that: throw new Error('No rel found for sheet ' + sheetLink.rId);
    }
  }

  // Kept region map parts refer to their data through Excel's hidden names, which the workbook
  // handler leaves out. Add back the ones they use.
  if (keptChartNames.size) {
    const names = new Set(wb.names);
    wb.names = context.definedNames.filter(d => (
      names.has(d) || (d.scope == null && keptChartNames.has(d.name.toLowerCase()))
    ));
  }

  // Sort pivot tables by sheet position, then by name within each sheet.
  // Sheet order is already guaranteed by sequential processing, but rels
  // order within a sheet is not deterministic by name.
  if (pivotTables.length > 1) {
    const sheetOrder = new Map(context.sheetLinks.map((sl, i) => [ sl.name || `Sheet${sl.index}`, i ]));
    pivotTables.sort((a, b) => {
      const si = (sheetOrder.get(a.sheet) ?? Infinity) - (sheetOrder.get(b.sheet) ?? Infinity);
      return si !== 0 ? si : a.name.localeCompare(b.name);
    });
  }

  if (pivotTables.length > 0) {
    wb.pivotTables = pivotTables;
  }

  // Store people from the workbook.
  if (people.length > 0) {
    wb.people = people;
  }

  if (!options.cellFormulas) {
    wb.formulas = [ ...context._formulasR1C1.list() ];
  }

  // appdata/meta
  const appMeta = handlerAppdata(await xlsx.readXML('docProps/app.xml'), context);
  if (appMeta) {
    wb.meta = appMeta;
  }
  handlerCustomdata(await xlsx.readXML('docProps/custom.xml'), context);

  // custom XML -- JS or PQ most likely
  const fileList = xlsx.zip.files.filter(d => /^customXml\//i.test(d));
  if (fileList.length) {
    // load content types
    const ctypes = await xlsx.readXML('[Content_Types].xml');
    if (ctypes?.root) {
      for (const child of ctypes.root.children) {
        const ct = child.getAttribute('ContentType');
        if (ct === 'application/vnd.openxmlformats-officedocument.customXmlProperties+xml') {
          const part = child.getAttribute('PartName');
          if (part) {
            const itemProps = await xlsx.readXML(part.replace(/^\//, ''));
            if (itemProps) {
              const schemaRef = itemProps.querySelector('schemaRef');
              const uri = schemaRef ? attr(schemaRef, 'uri') ?? attr(schemaRef, 'ds:uri') : null;
              if (uri === 'http://schemas.microsoft.com/DataMashup') {
                context.unsupported.add(MISSING_ASSET_PQ);
              }
              else {
                // Best guess is that this is an Office Script, but we'd have to look in the accompanying
                // item file, which is a bunch of steps for something we don't support.
                context.unsupported.add(MISSING_ASSET_EXT);
              }
            }
          }
        }
      }
    }
  }

  // list any unsupported things found in this workbook
  if (options.reportUnsupported) {
    if (context.rels.find(d => d.type === 'Python')) {
      context.unsupported.add(MISSING_ASSET_PY);
    }
    if (context.rels.find(d => d.type === 'vbaProject')) {
      context.unsupported.add(MISSING_ASSET_VBA);
    }
    // this really only matters when there are 2+ tabs selected
    if (context.selectedTabs.size > 1) {
      context.unsupported.add(MISSING_VIEW_TABSELECTED);
    }
    const taglist: UnsupportedTag[] = Array.from(context.unsupported).sort();
    if (taglist.length) { wb.unsupported = taglist; }
  }

  return wb;
}
