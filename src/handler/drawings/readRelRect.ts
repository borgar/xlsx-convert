import type { Element } from '@borgar/simple-xml';
import { dmlPercentAttr } from '../../utils/attr.ts';

/**
 * Reads a relative rectangle (`srcRect` or `fillRect`). Each side is an inset from the matching
 * edge, so a missing side is 0, not 100.
 */
export function readRelRect (elm?: Element | null) {
  if (elm) {
    const l = dmlPercentAttr(elm, 'l');
    const t = dmlPercentAttr(elm, 't');
    const r = dmlPercentAttr(elm, 'r');
    const b = dmlPercentAttr(elm, 'b');
    if (l != null || t != null || r != null || b != null) {
      return {
        t: t ?? 0,
        l: l ?? 0,
        b: b ?? 0,
        r: r ?? 0,
      };
    }
  }
}
