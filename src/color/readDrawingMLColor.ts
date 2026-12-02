import type { Element } from '@borgar/simple-xml';
import type { Color, ColorTransform } from '@jsfkit/types';
import { attr, dmlPercentAttr, numAttr } from '../utils/attr.ts';

/**
 * Reads colour transforms from a DrawingML colour element's children and returns them as a
 * ColorTransform array.
 */
function readTransforms (elm: Element): ColorTransform[] {
  const transforms: ColorTransform[] = [];
  elm.children.forEach(opElm => {
    const tagName = opElm?.tagName;
    // Booleans --- whole-colour operations.
    if (tagName === 'comp' || tagName === 'gamma' || tagName === 'invGamma' ||
        tagName === 'gray' || tagName === 'inv') {
      transforms.push({ type: tagName });
    }
    // Percentage-based operations
    else if (
      tagName === 'alpha' || tagName === 'alphaMod' || tagName === 'alphaOff' ||
      tagName === 'blue' || tagName === 'blueMod' || tagName === 'blueOff' ||
      tagName === 'green' || tagName === 'greenMod' || tagName === 'greenOff' ||
      tagName === 'red' || tagName === 'redMod' || tagName === 'redOff' ||
      tagName === 'hueMod' ||
      tagName === 'sat' || tagName === 'satMod' || tagName === 'satOff' ||
      tagName === 'lum' || tagName === 'lumMod' || tagName === 'lumOff' ||
      tagName === 'shade' || tagName === 'tint') {
      transforms.push({ type: tagName, value: dmlPercentAttr(opElm, 'val', 0) } as ColorTransform);
    }
    // Degree-based operations (OOXML stores as 1/60,000th of a degree)
    else if (tagName === 'hue' || tagName === 'hueOff') {
      transforms.push({ type: tagName, value: numAttr(opElm, 'val', 0) / 60000 } as ColorTransform);
    }
  });
  return transforms;
}

/**
 * Converts a DrawingML colour element to a JSF Color.
 */
export function readDrawingMLColor (elm: Element): Color | null {
  const tagName = elm?.tagName;
  let color: Color | null = null;

  if (tagName === 'sysClr') {
    const val = attr(elm, 'val');
    if (val) {
      color = { type: 'system', value: val } as Color;
    }
  }
  else if (tagName === 'srgbClr') {
    color = { type: 'srgb', value: attr(elm, 'val', '000000').toUpperCase() };
  }
  else if (tagName === 'scrgbClr') {
    // scRGB values are percentages
    color = {
      type: 'scrgb',
      red: dmlPercentAttr(elm, 'r', 0),
      green: dmlPercentAttr(elm, 'g', 0),
      blue: dmlPercentAttr(elm, 'b', 0),
    };
  }
  else if (tagName === 'hslClr') {
    // OOXML stores hue as 1/60,000th of a degree, and saturation and lightness as percentages
    color = {
      type: 'hsl',
      hue: numAttr(elm, 'hue', 0) / 60000,
      saturation: dmlPercentAttr(elm, 'sat', 0),
      lightness: dmlPercentAttr(elm, 'lum', 0),
    };
  }
  else if (tagName === 'prstClr') {
    const val = attr(elm, 'val');
    if (val) {
      color = { type: 'preset', value: val } as Color;
    }
  }
  else if (tagName === 'schemeClr') {
    const val = attr(elm, 'val');
    if (val) {
      color = { type: 'theme', value: val } as Color;
    }
  }

  if (color) {
    const transforms = readTransforms(elm);
    if (transforms.length) {
      color.transforms = transforms;
    }
  }

  return color;
}
