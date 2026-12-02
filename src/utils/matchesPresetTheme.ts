import type { Theme } from '@jsfkit/types';
import { THEMES } from '@jsfkit/utils';
import { isEqual } from './isEqual.ts';

/** A theme without the names of the theme and of its schemes. */
function withoutNames (theme: Theme) {
  const { colorScheme, fontScheme, formatScheme } = theme;
  return {
    ...theme,
    name: undefined,
    colorScheme: { ...colorScheme, name: undefined },
    fontScheme: { ...fontScheme, name: undefined },
    formatScheme: formatScheme && { ...formatScheme, name: undefined },
  };
}

/**
 * Whether a theme is the same as the preset Office theme with the given key (see `THEMES` in
 * `@jsfkit/utils`). Names are ignored: a default theme that has been renamed still matches.
 */
export function matchesPresetTheme (theme: Theme, themeId: string | undefined): boolean {
  const preset = themeId != null && Object.hasOwn(THEMES, themeId) ? THEMES[themeId] : undefined;
  return !!preset && isEqual(withoutNames(theme), withoutNames(preset));
}

/**
 * Find the key of the preset Office theme (see `THEMES` in `@jsfkit/utils`) that a theme is the
 * same as, ignoring names. Some presets are identical, so when the preferred key matches, it's
 * used. Otherwise, the first matching key is.
 *
 * @param theme - The theme.
 * @param preferred - The key to use when several match, such as the workbook's `defaultThemeVersion`.
 * @returns The key, or `undefined` when the theme matches no preset.
 */
export function findPresetThemeId (theme: Theme, preferred?: string): string | undefined {
  if (matchesPresetTheme(theme, preferred)) {
    return preferred;
  }
  return Object.keys(THEMES).find(key => key !== 'default' && matchesPresetTheme(theme, key));
}
