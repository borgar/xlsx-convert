import { describe, it, expect } from 'vitest';
import type { Theme } from '@jsfkit/types';
import { THEMES } from '@jsfkit/utils';
import { findPresetThemeId, matchesPresetTheme } from './matchesPresetTheme.ts';

const copy = (id: string): Theme => structuredClone(THEMES[id]) as Theme;

describe('matchesPresetTheme', () => {
  it('matches a theme that is the same as its preset', () => {
    expect(matchesPresetTheme(copy('202300'), '202300')).toBe(true);
    expect(matchesPresetTheme(copy('166925'), '166925')).toBe(true);
  });

  it('ignores the names of the theme and its schemes', () => {
    const theme = copy('166925');
    theme.name = 'Renamed';
    theme.colorScheme.name = 'Office 2013 - 2022';
    theme.fontScheme.name = 'Other';
    theme.formatScheme!.name = 'Office 2013 - 2022';
    expect(matchesPresetTheme(theme, '166925')).toBe(true);
  });

  it('doesn\'t match another preset, or a missing or unknown key', () => {
    expect(matchesPresetTheme(copy('202300'), '166925')).toBe(false);
    expect(matchesPresetTheme(copy('202300'), undefined)).toBe(false);
    expect(matchesPresetTheme(copy('202300'), '999999')).toBe(false);
    expect(matchesPresetTheme(copy('202300'), 'toString')).toBe(false);
  });

  it('doesn\'t match a theme that differs in colors, fonts, format scheme, or custom colors', () => {
    const colors = copy('202300');
    colors.colorScheme.accent1 = { type: 'srgb', value: 'FF0000' };
    expect(matchesPresetTheme(colors, '202300')).toBe(false);

    const fonts = copy('202300');
    fonts.fontScheme.minor = { latin: { typeface: 'Arial' } };
    expect(matchesPresetTheme(fonts, '202300')).toBe(false);

    const format = copy('202300');
    format.formatScheme!.lines = [ ...format.formatScheme!.lines ].reverse();
    expect(matchesPresetTheme(format, '202300')).toBe(false);

    const noFormat = copy('202300');
    delete noFormat.formatScheme;
    expect(matchesPresetTheme(noFormat, '202300')).toBe(false);

    const custom = copy('202300');
    custom.customColors = [ { color: { type: 'srgb', value: '123456' } } ];
    expect(matchesPresetTheme(custom, '202300')).toBe(false);
  });
});

describe('findPresetThemeId', () => {
  it('finds the preset that a theme matches, whatever the preferred key', () => {
    expect(findPresetThemeId(copy('202300'))).toBe('202300');
    expect(findPresetThemeId(copy('202300'), '166925')).toBe('202300');
    expect(findPresetThemeId(copy('166925'), '0')).toBe('166925');
  });

  it('uses the preferred key when several identical presets match', () => {
    // the Office 2007 and 2010 presets are the same
    expect(findPresetThemeId(copy('123820'), '124226')).toBe('124226');
    expect(findPresetThemeId(copy('124226'))).toBe('123820');
  });

  it('finds nothing for a theme that matches no preset', () => {
    const theme = copy('202300');
    theme.colorScheme.accent1 = { type: 'srgb', value: 'FF0000' };
    expect(findPresetThemeId(theme, '202300')).toBeUndefined();
  });
});
