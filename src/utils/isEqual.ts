type PlainObject = Record<string, unknown>;

/** Check if a value is a regular JS object. */
export function isObject (a: unknown): a is PlainObject {
  return !!a && typeof a === 'object' && !Array.isArray(a);
}

/** Check is two JSON-like values are equal, comparing objects and arrays by their content. */
export function isEqual (a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => isEqual(v, b[i]))
    );
  }
  if (isObject(a) && isObject(b)) {
    const keysA = Object.keys(a).filter(k => a[k] !== undefined);
    const keysB = Object.keys(b).filter(k => b[k] !== undefined);
    return keysA.length === keysB.length && keysA.every(k => isEqual(a[k], b[k]));
  }
  return false;
}
