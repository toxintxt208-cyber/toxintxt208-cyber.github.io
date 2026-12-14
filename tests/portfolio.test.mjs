import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8');
const html = read('index.html');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);

test('La introducción se omite al volver, abrir una ficha o reducir el movimiento', () => {
  const init = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  function starts({ hash = '', back = false, reduced = false, saved = null } = {}) {
    let loading = false;
    runInNewContext(init, {
      document: { documentElement: { dataset: {}, classList: { add() { loading = true; } } } },
      location: { hash },
      performance: { getEntriesByType: () => [{ type: back ? 'back_forward' : 'navigate' }] },
      localStorage: { getItem: () => saved },
      matchMedia: () => ({ matches: reduced }),
      window: { addEventListener() {} },
      setTimeout() {}
    });
    return loading;
  }
  assert.equal(starts(), true);
  assert.equal(starts({ hash: '#inicio' }), true);
  for (const option of [{ back: true }, { hash: '#pulse' }, { reduced: true }, { saved: 'reduce' }]) {
    assert.equal(starts(option), false);
  }
});

function checkFile(source, url) {
  if (/^(?:https?:|mailto:|data:|#)/.test(url)) return;
  const absolute = resolve(root, dirname(source), url.split(/[?#]/)[0]);
  const parts = relative(root, absolute).split(/[\\/]/);
  let dir = root;
  for (const part of parts) {
    assert.ok(readdirSync(dir).includes(part), `${source}: ${url} (nombre exacto: ${part})`);
    dir = join(dir, part);
  }
  assert.ok(statSync(absolute).isFile());
}

test('GitHub Pages: archivos locales y variantes srcset con mayúsculas exactas', () => {
  assert.equal(statSync(join(root, '.nojekyll')).size, 0);
  for (const [, value] of html.matchAll(/(?:href|src)="([^"]+)"/g)) checkFile('index.html', value);
  for (const [, value] of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const item of value.split(',')) checkFile('index.html', item.trim().split(/\s+/)[0]);
  }
  for (const [, value] of read('css/style.css').matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    checkFile('css/style.css', value);
  }
});

test('Las anclas son únicas y los controles apuntan a elementos existentes', () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const [, value] of html.matchAll(/(?:href="#|aria-(?:labelledby|describedby|controls)=")([^"]+)"/g)) {
    for (const id of value.split(' ')) assert.ok(ids.includes(id), id);
  }
});

test('Cinco proyectos, cuatro demos comerciales y ocho enlaces de vuelta', () => {
  const articles = [...html.matchAll(/<article [^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  const routes = { pulse: 'dashboard', nova: 'ecommerce', northline: 'landing', forma: 'creative',
    brasa: 'brasa', origen: 'origen', distrito: 'distrito', nexo: 'nexo' };
  assert.equal(articles.length, 9);
  assert.deepEqual([...html.matchAll(/class="ticker">(\d+)/g)].map(m => Number(m[1])), [5, 4]);
  for (const [, id, content] of articles) {
    if (id === 'smart-file-organizer') {
      assert.match(content, /github\.com\/toxintxt208-cyber\/Smart-File-Organizer/);
      assert.ok(content.includes('id="organizer-toggle"'));
      continue;
    }
    const demo = 'demos/' + routes[id] + '.html';
    assert.equal(content.split(`href="${demo}"`).length - 1, 2, id);
    assert.ok(read(demo).includes('../index.html#' + id), demo);
  }
});

test('Todas las traducciones del índice existen en ambos idiomas', () => {
  const dict = JSON.parse(read('js/script.js').split('const translations = ')[1].split(/;\s*const DEFAULT_LANG/)[0]);
  for (const [, key] of html.matchAll(/data-i18n(?:-alt|-aria-label)?="([^"]+)"/g)) {
    for (const lang of ['es', 'en']) assert.ok(dict[lang][key], lang + ': ' + key);
  }
});

