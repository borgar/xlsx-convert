import { isFunction, tokenTypes, type Token } from '@borgar/fx/xlsx';

/**
 * Removes Excel's internal prefixes from function names (`_xlfn.`, `_xlws.`) and from LET and
 * LAMBDA names (`_xlpm.`, `_xlnm.`), in place. A formula must be without them before it's
 * translated to R1C1, as fx only recognizes LET and LAMBDA by their plain names, and inside them
 * writes the current row or column as `R[0]` or `C[0]` rather than a lone `R` or `C`, which would
 * read as a name there.
 *
 * Overridden functions keep their `_xludf.` prefix, which is what sets them apart.
 */
export function removeInternalPrefixes (tokens: Token[]): Token[] {
  for (const t of tokens) {
    if (isFunction(t)) {
      t.value = t.value.replace(/^(?:_xlfn\.|_xlws\.)+/i, '');
    }
    else if (t.type === tokenTypes.REF_NAMED) {
      t.value = t.value.replace(/^(?:_xl[pn]m\.)/i, '');
    }
  }
  return tokens;
}
