import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

interface ManifestIconEntry {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface WebAppManifest {
  id?: string;
  name?: string;
  short_name?: string;
  lang?: string;
  start_url?: string;
  scope?: string;
  display?: string;
  background_color?: string;
  theme_color?: string;
  icons?: ManifestIconEntry[];
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseManifest(raw: string): WebAppManifest {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error('manifest.webmanifest debe ser un objeto JSON');
  }
  const rawIcons = Array.isArray(parsed.icons) ? parsed.icons : [];
  const icons: ManifestIconEntry[] = [];
  for (const item of rawIcons) {
    if (
      isRecord(item) &&
      typeof item.src === 'string' &&
      typeof item.sizes === 'string' &&
      typeof item.type === 'string'
    ) {
      icons.push({
        src: item.src,
        sizes: item.sizes,
        type: item.type,
        purpose: typeof item.purpose === 'string' ? item.purpose : undefined,
      });
    }
  }
  return {
    id: typeof parsed.id === 'string' ? parsed.id : undefined,
    name: typeof parsed.name === 'string' ? parsed.name : undefined,
    short_name: typeof parsed.short_name === 'string' ? parsed.short_name : undefined,
    lang: typeof parsed.lang === 'string' ? parsed.lang : undefined,
    start_url: typeof parsed.start_url === 'string' ? parsed.start_url : undefined,
    scope: typeof parsed.scope === 'string' ? parsed.scope : undefined,
    display: typeof parsed.display === 'string' ? parsed.display : undefined,
    background_color:
      typeof parsed.background_color === 'string' ? parsed.background_color : undefined,
    theme_color: typeof parsed.theme_color === 'string' ? parsed.theme_color : undefined,
    icons,
  };
}

function readPngHeader(filePath: string): {
  width: number;
  height: number;
  colorType: number;
  sizeBytes: number;
} {
  const buf = fs.readFileSync(filePath);
  expect(buf.length).toBeGreaterThanOrEqual(33);
  expect(buf.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  expect(buf.subarray(12, 16).toString('ascii')).toBe('IHDR');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf.readUInt8(25);
  return { width, height, colorType, sizeBytes: buf.length };
}

describe('SPEC-09 RF-1 y Decisión 156: Manifest e íconos PWA definitivos', () => {
  const publicDir = path.resolve(__dirname, '../public');
  const manifestPath = path.resolve(publicDir, 'manifest.webmanifest');

  it('declara metadatos válidos, identidad estable y paleta #FDF6EA alineada al ícono', () => {
    expect(fs.existsSync(manifestPath)).toBe(true);
    const manifest = parseManifest(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('Upward English');
    expect(manifest.short_name).toBe('Upward English');
    expect(manifest.lang).toBe('es-CO');
    expect(manifest.start_url).toBe('/inicio');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.background_color).toBe('#FDF6EA');
    expect(manifest.theme_color).toBe('#FDF6EA');
    expect(manifest.icons).toBeDefined();
    expect(manifest.icons?.length).toBeGreaterThanOrEqual(3);

    const hasMaskable = manifest.icons?.some(
      (icon) => icon.sizes === '512x512' && icon.purpose === 'maskable',
    );
    expect(hasMaskable).toBe(true);
  });

  it('resuelve todos los PNG del manifest, apple-touch-icon y favicon con dimensiones y opacidad válidas', () => {
    const manifest = parseManifest(fs.readFileSync(manifestPath, 'utf8'));
    const icons = manifest.icons ?? [];

    for (const entry of icons) {
      const cleanSrc = entry.src.split('?')[0] ?? entry.src;
      const absPath = path.resolve(publicDir, cleanSrc.replace(/^\//, ''));
      expect(fs.existsSync(absPath)).toBe(true);

      const [expectedW, expectedH] = entry.sizes.split('x').map((part) => Number(part));
      const header = readPngHeader(absPath);
      expect(header.width).toBe(expectedW);
      expect(header.height).toBe(expectedH);
      expect(header.sizeBytes).toBeLessThan(80 * 1024);

      // Maskable icon must be opaque RGB (colorType 2) with solid edge-to-edge background
      if (entry.purpose === 'maskable') {
        expect(header.colorType).toBe(2);
      }
    }

    // Apple touch icon: 180x180 opaque RGB (no alpha channel for iOS/iPadOS)
    const appleIconPath = path.resolve(publicDir, 'icons/apple-touch-icon.png');
    expect(fs.existsSync(appleIconPath)).toBe(true);
    const appleHeader = readPngHeader(appleIconPath);
    expect(appleHeader.width).toBe(180);
    expect(appleHeader.height).toBe(180);
    expect(appleHeader.colorType).toBe(2);
    expect(appleHeader.sizeBytes).toBeLessThan(20 * 1024);

    // Classic favicon exists and is non-empty
    const faviconPath = path.resolve(publicDir, 'favicon.ico');
    expect(fs.existsSync(faviconPath)).toBe(true);
    expect(fs.statSync(faviconPath).size).toBeGreaterThan(0);
  });

  it('no mantiene el SVG legado de la brújula en src/app/icon.svg para evitar conflicto en pestañas', () => {
    const legacySvgPath = path.resolve(__dirname, '../src/app/icon.svg');
    expect(fs.existsSync(legacySvgPath)).toBe(false);
  });
});
