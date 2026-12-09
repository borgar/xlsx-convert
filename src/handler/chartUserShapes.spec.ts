import { describe, it, expect } from 'vitest';
import { parseXML } from '@borgar/simple-xml';
import { handlerChartUserShapes } from './chartUserShapes.ts';
import { ConversionContext } from '../ConversionContext.ts';

const NS = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ' +
  'xmlns:cdr="http://schemas.openxmlformats.org/drawingml/2006/chartDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';

function rect (id: number) {
  return `<cdr:sp><cdr:nvSpPr><cdr:cNvPr id="${id}" name="Shape ${id}"/><cdr:cNvSpPr/></cdr:nvSpPr>` +
    '<cdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></cdr:spPr></cdr:sp>';
}

const chartFrame = '<cdr:graphicFrame><cdr:nvGraphicFramePr><cdr:cNvPr id="9" name="Chart 9"/></cdr:nvGraphicFramePr>' +
  '<a:graphic><a:graphicData><c:chart r:id="rId1" xmlns:r="r"/></a:graphicData></a:graphic></cdr:graphicFrame>';

describe('handlerChartUserShapes', () => {
  it('reads shapes anchored by both corners, or by a corner and a size', () => {
    const shapes = handlerChartUserShapes(parseXML(
      `<c:userShapes ${NS}>` +
        '<cdr:relSizeAnchor><cdr:from><cdr:x>0.1</cdr:x><cdr:y>0.2</cdr:y></cdr:from>' +
        `<cdr:to><cdr:x>0.5</cdr:x><cdr:y>0.6</cdr:y></cdr:to>${rect(2)}</cdr:relSizeAnchor>` +
        '<cdr:absSizeAnchor><cdr:from><cdr:x>0.3</cdr:x><cdr:y>0.4</cdr:y></cdr:from>' +
        `<cdr:ext cx="914400" cy="457200"/>${rect(3)}</cdr:absSizeAnchor>` +
      '</c:userShapes>',
    ), new ConversionContext());

    expect(shapes.map(s => s.anchor)).toEqual([
      { type: 'relative', from: { x: 0.1, y: 0.2 }, to: { x: 0.5, y: 0.6 } },
      { type: 'absoluteSize', from: { x: 0.3, y: 0.4 }, ext: { cx: 914400, cy: 457200 } },
    ]);
    expect(shapes.map(s => s.content.type)).toEqual([ 'shape', 'shape' ]);
    expect(shapes[0].content).toMatchObject({ id: '2', name: 'Shape 2' });
  });

  it('skips anchors without a position, and leaves out charts', () => {
    const context = new ConversionContext();
    context.drawingRels = [ { id: 'rId1', type: 'chart', target: 'xl/charts/chart9.xml' } ];
    const shapes = handlerChartUserShapes(parseXML(
      `<c:userShapes ${NS}>` +
        `<cdr:relSizeAnchor><cdr:to><cdr:x>1</cdr:x><cdr:y>1</cdr:y></cdr:to>${rect(2)}</cdr:relSizeAnchor>` +
        '<cdr:relSizeAnchor><cdr:from><cdr:x>0</cdr:x><cdr:y>0</cdr:y></cdr:from>' +
        `<cdr:to><cdr:x>1</cdr:x><cdr:y>1</cdr:y></cdr:to>${chartFrame}</cdr:relSizeAnchor>` +
      '</c:userShapes>',
    ), context);

    expect(shapes).toEqual([]);
    expect(context.charts).toEqual([]);
  });
});
