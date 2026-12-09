import type { Document, Element } from '@borgar/simple-xml';
import type { ChartDrawing, ChartDrawingAnchor, Graphic, RelativePoint } from '@jsfkit/types';
import type { ConversionContext } from '../ConversionContext.ts';
import { getFirstChild } from '../utils/getFirstChild.ts';
import { readExtent } from './drawings/readExtent.ts';
import { readGraphicContent } from './drawings/readGraphicContent.ts';

/**
 * Read a point in a chart drawing (`cdr:from` or `cdr:to`): its `cdr:x` and `cdr:y` are fractions
 * of the chart area's width and height.
 */
function readRelativePoint (elm: Element | undefined): RelativePoint | undefined {
  if (!elm) { return; }
  const x = Number(getFirstChild(elm, 'x')?.textContent);
  const y = Number(getFirstChild(elm, 'y')?.textContent);
  if (!Number.isFinite(x) || !Number.isFinite(y)) { return; }
  return { x, y };
}

/**
 * Read the anchor of a shape drawn on a chart: by both corners (`cdr:relSizeAnchor`), or by its
 * top-left corner with a size in EMUs (`cdr:absSizeAnchor`).
 */
function readChartAnchor (elm: Element): ChartDrawingAnchor | undefined {
  const from = readRelativePoint(getFirstChild(elm, 'from'));
  if (!from) { return; }
  if (elm.tagName === 'relSizeAnchor') {
    const to = readRelativePoint(getFirstChild(elm, 'to'));
    return to && { type: 'relative', from, to };
  }
  if (elm.tagName === 'absSizeAnchor') {
    const ext = readExtent(getFirstChild(elm, 'ext') ?? null);
    return ext && { type: 'absoluteSize', from, ext };
  }
}

/** A graphic without the charts in it, or nothing when it's a chart or a group of only charts. */
function withoutCharts (graphic: Graphic): Graphic | undefined {
  if (graphic.type === 'chart') { return; }
  if (graphic.type === 'group') {
    const content = graphic.content.map(withoutCharts).filter(g => g != null);
    return content.length ? { ...graphic, content } : undefined;
  }
  return graphic;
}

/**
 * Parse the shapes drawn on a chart: the chart drawing part (`c:userShapes`) that a chart refers
 * to. Each anchor holds one graphic, read as in a sheet's drawings. Pictures refer to the part's
 * own relationships, so `context.drawingRels` must hold them.
 *
 * Charts aren't kept: a chart drawn on a chart is left out.
 */
export function handlerChartUserShapes (dom: Document | null | undefined, context: ConversionContext): ChartDrawing[] {
  const shapes: ChartDrawing[] = [];
  for (const anchorElm of dom?.root?.children ?? []) {
    const anchor = readChartAnchor(anchorElm);
    if (!anchor) { continue; }
    // a chart in the drawing would be added to the charts being converted, so it's taken out again
    const chartsBefore = context.charts.length;
    const content = readGraphicContent(anchorElm, context)
      .map(withoutCharts)
      .filter(graphic => graphic != null);
    context.charts.length = chartsBefore;
    if (content.length) {
      shapes.push({ anchor, content: content[0] });
    }
  }
  return shapes;
}
