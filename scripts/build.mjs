// Slices src/notamb.ts #region blocks into every copy-paste variant and writes
// dist/ (configurator site + variants.json). The source file is the single
// truth; nothing generated is checked in.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const SRC = readFileSync(root + 'src/notamb.ts', 'utf8');
// package.json is the only place the version lives; bumping it is the release.
const VERSION = JSON.parse(readFileSync(root + 'package.json', 'utf8')).version;
// Order fixes the variant keys, so it must match TRACKERS in src/site/main.js.
const TRACKERS = ['ga4', 'umami', 'umami-shopify', 'shopify-cart'];

function region(name) {
  const re = new RegExp(`// #region ${name}\\n([\\s\\S]*?)// #endregion`);
  const m = SRC.match(re);
  if (!m) throw new Error(`region "${name}" missing from src/notamb.ts`);
  return m[1].trimEnd();
}

// Non-empty subsets, order fixed by TRACKERS.
function subsets(list) {
  const out = [];
  for (let mask = 1; mask < 1 << list.length; mask++) {
    out.push(list.filter((_, i) => mask & (1 << i)));
  }
  return out;
}

function header({ format, lang, hook, trackers, min }) {
  const bits = [format === 'module' ? 'es module' : 'inline script', lang, trackers.join(' + ')];
  if (hook) bits.push('react hook');
  if (min) bits.push('minified');
  return [
    '/*!',
    ` * notamb v${VERSION} — sticky A/B bucketing (${bits.join(' · ')})`,
    ' * © 2026 NoTambourine — MIT license',
    ' * generated at https://notamb.notambourine.com · source: https://github.com/notambourine/notamb',
    ' */',
    '',
  ].join('\n');
}

function wrapIife(body) {
  const indented = body
    .split('\n')
    .map((line) => (line ? '  ' + line : line))
    .join('\n');
  return `(function () {\n${indented}\n\n  window.notamb = notamb;\n})();`;
}

function assemble(opt) {
  const parts = [];
  if (opt.hook) parts.push(region('import:hook'));
  parts.push(region('decl'));
  for (const t of opt.trackers) parts.push(region('emitter:' + t));
  parts.push(region('core'));
  if (opt.hook) parts.push(region('hook'));

  let code = parts.join('\n\n');
  if (opt.format === 'module') {
    code += `\n\nexport { notamb${opt.hook ? ', useNotamb' : ''} };`;
  } else {
    code = wrapIife(code);
  }
  return code + '\n';
}

// TypeScript 7 has no in-process transpile API, so every snippet goes through
// one tsc run. esbuild can't stand in: it drops the comments users read.
function transpile(sources) {
  const dir = mkdtempSync(join(tmpdir(), 'notamb-'));
  try {
    const files = sources.map((code, i) => {
      writeFileSync(join(dir, `${i}.ts`), code);
      return `${i}.ts`;
    });
    execFileSync(
      process.execPath,
      [
        root + 'node_modules/typescript/bin/tsc',
        '--noCheck',
        '--target',
        'es2020',
        '--module',
        'esnext',
        '--rootDir',
        '.',
        '--outDir',
        'out',
        ...files,
      ],
      { cwd: dir, stdio: 'inherit' },
    );
    return sources.map((_, i) => readFileSync(join(dir, 'out', `${i}.js`), 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function finish(opt, code) {
  if (opt.min) {
    code = (await transform(code, { loader: 'js', minify: true, legalComments: 'none' })).code;
  }

  code = header(opt) + code;
  if (opt.format === 'inline') code = `<script>\n${code}</script>\n`;
  return code;
}

const options = [];
for (const format of ['module', 'inline']) {
  for (const lang of format === 'inline' ? ['js'] : ['js', 'ts']) {
    for (const hook of format === 'inline' ? [false] : [false, true]) {
      for (const trackers of subsets(TRACKERS)) {
        for (const min of lang === 'ts' ? [false] : [false, true]) {
          options.push({ format, lang, hook, trackers, min });
        }
      }
    }
  }
}

const jsOptions = options.filter((opt) => opt.lang === 'js');
const js = transpile(jsOptions.map(assemble));
const transpiled = new Map(jsOptions.map((opt, i) => [opt, js[i]]));

const variants = {};
for (const opt of options) {
  const { format, lang, hook, trackers, min } = opt;
  const key = [
    format,
    lang,
    hook ? 'hook' : 'plain',
    trackers.join('+'),
    min ? 'min' : 'pretty',
  ].join('.');
  variants[key] = await finish(opt, transpiled.get(opt) ?? assemble(opt));
}

rmSync(root + 'dist', { recursive: true, force: true });
mkdirSync(root + 'dist', { recursive: true });
cpSync(root + 'src/site', root + 'dist', { recursive: true });
const KIT = root + 'node_modules/@notambourine/brand-kit/';
for (const path of ['fonts.css', 'vars.css', 'logo-vars.css', 'elements.css', 'components.css', 'fonts', 'logo']) {
  cpSync(KIT + path, root + 'dist/brand/' + path, { recursive: true });
}
const json = JSON.stringify({ version: VERSION, variants });
writeFileSync(root + 'dist/variants.json', json);
console.log(
  `built ${Object.keys(variants).length} variants of v${VERSION} (${(json.length / 1024).toFixed(0)} KB) → dist/`,
);
