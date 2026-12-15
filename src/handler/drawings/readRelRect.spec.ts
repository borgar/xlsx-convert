import { describe, it, expect } from 'vitest';
import { parseXML } from '@borgar/simple-xml';
import { readRelRect } from './readRelRect.ts';

function parse (xml: string) {
  return readRelRect(parseXML(xml).root);
}

describe('readRelRect', () => {
  it('reads each side as an inset from its own edge, with a missing side as 0', () => {
    expect(parse('<srcRect t="5000"/>')).toEqual({ t: 5, l: 0, b: 0, r: 0 });
    expect(parse('<fillRect r="-25000"/>')).toEqual({ t: 0, l: 0, b: 0, r: -25 });
    expect(parse('<srcRect l="10000" t="20000" r="30000" b="40000"/>')).toEqual({ t: 20, l: 10, b: 40, r: 30 });
  });

  it('reads a rectangle with no sides as no rectangle', () => {
    expect(parse('<fillRect/>')).toBeUndefined();
  });
});
