import { Document } from '@borgar/simple-xml';
import { ConversionContext } from '../ConversionContext.ts';
import { attr, boolAttr, numAttr, xstringAttr } from '../utils/attr.ts';
import { unescape } from '../utils/unescape.ts';
import { normalizeFormula } from '../utils/normalizeFormula.ts';
import { toInt } from '../utils/typecast.ts';
import type { DefinedName, Workbook, WorkbookView } from '@jsfkit/types';
import { getFirstChild } from '../utils/getFirstChild.ts';
import {
  MISSING_CALC_PRECISION, MISSING_VIEW_CUSTOM, MISSING_WORKBOOK_LOCK,
} from '../constants.ts';

function isSafeInt (n: number | null | undefined): n is number {
  return Number.isSafeInteger(n);
}

const HIDDEN: Record<string, 0 | 1 | 2> = {
  visible: 0,
  hidden: 1,
  veryHidden: 2,
};

/**
 * Converts twips to points.
 */
function twipsToPoints (twips: number): number {
  return twips / 20;
}

export function handlerWorkbook (dom: Document, context: ConversionContext): Workbook {
  const wb: Workbook = {
    name: context.filename,
    sheets: [],
    names: [],
    // charts: [],
    calculationProperties: {
      iterate: false,
      iterateCount: 100,
      iterateDelta: 0.001,
      epoch: 1900,
    },
    styles: [],
    tables: [],
    // externals: [],
  };

  dom.querySelectorAll('sheets > sheet')
    .forEach(d => {
      context.sheetLinks.push({
        name: xstringAttr(d, 'name'),
        index: numAttr(d, 'sheetId'),
        rId: attr(d, 'r:id'),
        hidden: HIDDEN[attr(d, 'state', 'visible')] ?? 0,
      });
    });

  // Names are unique per scope and case-insensitive: keep the first of any duplicates.
  const seen = new Set<string>();
  const formulas = new Map<DefinedName, string>();
  dom.getElementsByTagName('definedName')
    .forEach(d => {
      const name: DefinedName = {
        name: xstringAttr(d, 'name'),
        value: '',
      };
      if (boolAttr(d, 'hidden')) {
        name.hidden = true;
      }
      const localSheetId = attr(d, 'localSheetId');
      if (localSheetId) {
        name.scope = context.sheetLinks[+localSheetId].name;
      }
      const key = ((name.scope ?? '') + '\0' + name.name).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        context.definedNames.push(name);
        formulas.set(name, unescape(d.textContent));
        if (!(name.hidden && /^(_xlnm|_xlchart)\./.test(name.name))) {
          wb.names!.push(name);
        }
      }
    });
  // In a defined name's formula, [0]!x means only a workbook-scoped x: unlike in a cell, it never
  // falls back to a sheet-scoped x. So the names are left out of the context here.
  const nameContext = { externalLinks: context.externalLinks, filename: context.filename };
  for (const [ name, formula ] of formulas) {
    name.value = normalizeFormula(formula, nameContext);
  }

  const pr = dom.querySelectorAll('workbook > workbookPr')[0];
  const epoch = (pr && numAttr(pr, 'date1904')) ? 1904 : 1900;

  // if theme is missing later, we can use this to determine which defaults to use
  context.defaultThemeVersion = pr?.getAttribute('defaultThemeVersion') || '0';

  const calcPr = dom.getElementsByTagName('calcPr')[0];
  if (calcPr) {
    if (boolAttr(calcPr, 'iterate')) {
      wb.calculationProperties = {
        iterate: true,
        iterateCount: toInt(numAttr(calcPr, 'iterateCount', 100)),
        iterateDelta: numAttr(calcPr, 'iterateDelta', 0.001),
        epoch: epoch,
      };
    }
    const calcMode = attr(calcPr, 'calcMode');
    if (calcMode === 'autoNoTable' || calcMode === 'manual') {
      wb.calculationProperties!.calcMode = calcMode;
    }
    // ECMA-376 §18.2.2: `fullCalcOnLoad` is the writer's request to recalc on load;
    // `forceFullCalc` is the same prescriptive signal (Excel sets it after a calc-engine version
    // bump, distinct from fullCalcOnLoad). Either translates to the same consumer action, so
    // collapse both onto the JSF's single `fullCalcOnLoad` flag.
    if (boolAttr(calcPr, 'fullCalcOnLoad') || boolAttr(calcPr, 'forceFullCalc')) {
      wb.calculationProperties!.fullCalcOnLoad = true;
    }
    // precision as displayed is still unsupported
    if (!boolAttr(calcPr, 'fullPrecision', true)) {
      context.unsupported.add(MISSING_CALC_PRECISION);
    }
  }

  wb.calculationProperties!.epoch = epoch;

  const workbookProtection = getFirstChild(dom.root, 'workbookProtection');
  if (workbookProtection) {
    context.unsupported.add(MISSING_WORKBOOK_LOCK);
  }
  const customWorkbookViews = getFirstChild(dom.root, 'customWorkbookViews');
  if (customWorkbookViews) {
    context.unsupported.add(MISSING_VIEW_CUSTOM);
  }

  // Store "active sheet" (the last-used sheet at save) for each workbook view. Excel supports
  // multiple workbook views (window arrangements), though most files only have one.
  const workbookViews = dom.querySelectorAll('bookViews > workbookView');
  const views: WorkbookView[] = workbookViews.map(view => {
    const jsfView: WorkbookView = {};
    const activeSheet = toInt(numAttr(view, 'activeTab'));
    if (isSafeInt(activeSheet) && activeSheet >= 0) {
      jsfView.activeSheet = activeSheet;
    }

    const x = toInt(numAttr(view, 'xWindow'));
    const y = toInt(numAttr(view, 'yWindow'));
    if (isSafeInt(x) && isSafeInt(y)) {
      jsfView.pos = [ twipsToPoints(x), twipsToPoints(y) ];
    }

    const w = toInt(numAttr(view, 'windowWidth'));
    const h = toInt(numAttr(view, 'windowHeight'));
    // Excel won't let you create a window smaller than 10000x5700 twips on a Mac (500x285px), so
    // these minimum values are those with a ~10% buffer.
    if (isSafeInt(w) && w >= 9000 && isSafeInt(h) && h >= 5000) {
      jsfView.size = [ twipsToPoints(w), twipsToPoints(h) ];
    }

    return jsfView;
  });
  // Workbook views can store many settings, not all supported by JSF. This means we may produce
  // views with no useful data (empty objects). We still store the array so that the indices
  // continue to align with worksheet view references.
  if (views.length) {
    wb.views = views;
  }

  return wb;
}
