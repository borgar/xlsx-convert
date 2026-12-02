import { describe, it, expect } from 'vitest';
import { parseXML } from '@borgar/simple-xml';
import { readShapeStyle } from './readShapeStyle.ts';
import type { ConversionContext } from '../../ConversionContext.ts';

const context = { theme: {} } as unknown as ConversionContext;

const ref = (tagName: string, idx: number | string) => `<${tagName} idx="${idx}"><schemeClr val="accent1"/></${tagName}>`;

function parse (...refs: string[]) {
  return readShapeStyle(parseXML(`<style>${refs.join('')}</style>`).root, context);
}

const accent1 = { type: 'theme', value: 'accent1' };

describe('readShapeStyle', () => {
  it('turns OOXML\'s 1-based indexes into 0-based ones', () => {
    expect(parse(ref('lnRef', 2), ref('fillRef', 1), ref('effectRef', 3), ref('fontRef', 'minor'))).toEqual({
      line: { index: 1, color: accent1 },
      fill: { index: 0, color: accent1 },
      effect: { index: 2, color: accent1 },
      font: { index: 'minor', color: accent1 },
    });
  });

  it('marks a fill index from 1001 as a background fill', () => {
    expect(parse(ref('fillRef', 1001))).toEqual({ fill: { index: 0, color: accent1, background: true } });
    expect(parse(ref('fillRef', 1003))).toEqual({ fill: { index: 2, color: accent1, background: true } });
  });

  it('leaves out references to no style, and a style left empty', () => {
    expect(parse(ref('lnRef', 0), ref('fillRef', 0), ref('effectRef', 0))).toBeUndefined();
    expect(parse(ref('fillRef', 1000))).toBeUndefined();
  });
});
