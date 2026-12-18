import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('SPEC-11 RF-7, SPEC-09 RF-3, RF-4, Decisión 118, 135: Serwist Service Worker Build Output', () => {
  const distClientDir = path.resolve(__dirname, '../dist/client');
  const swPath = path.resolve(distClientDir, 'sw.js');

  it('generates dist/client/sw.js build artifact', () => {
    expect(fs.existsSync(swPath)).toBe(true);
  });

  it('QA-03: keeps the client Service Worker below its independent 100 KiB budget', () => {
    const stats = fs.statSync(swPath);
    // Real build is ~41 KB
    expect(stats.size).toBeLessThan(100 * 1024);
  });

  it('does NOT contain legacy manual public/sw.js code (upward-english-static-v1)', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).not.toContain('upward-english-static-v1');
    expect(content).not.toContain('CACHE_VERSION');
  });

  it('does NOT precache sw.js itself', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content.includes('url:`sw.js`') || content.includes('url:"sw.js"')).toBe(false);
  });

  it('contains Serwist precache manifest with /offline, manifest, favicon, PWA icons, and chunks without email/brand bloat', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).toContain('/offline');
    expect(content).toContain('manifest.webmanifest');
    expect(content).toContain('favicon.ico');
    expect(content).toContain('icons/icon-192.png');
    expect(content).toContain('icons/icon-512.png');
    expect(content).toContain('icons/icon-512-maskable.png');
    expect(content).toContain('icons/apple-touch-icon.png');
    expect(content).toContain('_next/static');
    expect(content).not.toContain('email/logo-upward.png');
    expect(content).not.toContain('brand/upward-english-logo');
  });

  it('does NOT precache static email illustrations under email/', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).not.toContain('email/signup-received-fox.jpg');
    expect(content).not.toContain('email/account-approved-fox.jpg');
  });

  it('implements NetworkOnly for API requests and media / R2 signed URLs', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).toContain('/api/');
    expect(content).toContain('r2.cloudflarestorage.com');
    expect(content).toContain('X-Amz-Signature');
    expect(content).toContain('X-Amz-Algorithm');
  });

  it('implements NetworkOnly for React Server Component (RSC) requests and never caches them', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).toContain('_rsc');
    expect(content).toContain('RSC');
    // Must NOT contain catch-all others or apis caches that could cache RSC or authenticated responses
    expect(content).not.toContain('cacheName:`others`');
    expect(content).not.toContain('cacheName:"others"');
    expect(content).not.toContain('cacheName:`apis`');
    expect(content).not.toContain('cacheName:"apis"');
    expect(content).not.toContain('cacheName:`static-data-assets`');
    expect(content).not.toContain('cacheName:"static-data-assets"');
  });

  it('implements navigation fallback to cached /offline page', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).toContain('matchPrecache');
    expect(content).toContain('/offline');
  });

  it('implements manual SKIP_WAITING message listener for PwaUpdateBanner cycle', () => {
    const content = fs.readFileSync(swPath, 'utf8');
    expect(content).toContain('SKIP_WAITING');
    expect(content).toContain('skipWaiting');
  });

  it('B1-02: dist/client/_headers declara no-cache y Service-Worker-Allowed para /sw.js conservando /_next/static/* y /manifest.webmanifest', () => {
    const headersPath = path.resolve(distClientDir, '_headers');
    expect(fs.existsSync(headersPath)).toBe(true);
    const headersContent = fs.readFileSync(headersPath, 'utf8');
    expect(headersContent).toContain('/_next/static/*');
    expect(headersContent).toContain('/sw.js');
    expect(headersContent).toContain('Cache-Control: no-cache, no-store, must-revalidate');
    expect(headersContent).toContain('Service-Worker-Allowed: /');
    expect(headersContent).toContain('/manifest.webmanifest');
    expect(headersContent).toContain('Cache-Control: public, max-age=3600, must-revalidate');
  });
});
