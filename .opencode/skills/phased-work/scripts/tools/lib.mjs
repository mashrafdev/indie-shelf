import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const AUDIT_DIR = path.join(ROOT, 'audit');
export const BASE_URL =
  process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_PORT || '4399'}`;

export async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(ROOT, relativePath), 'utf8'));
}

export async function ensureDir(directory) {
  await mkdir(directory, { recursive: true });
  return directory;
}

export async function writeText(relativePath, contents) {
  const target = path.join(AUDIT_DIR, relativePath);
  await ensureDir(path.dirname(target));
  await writeFile(target, contents);
  return target;
}

export async function writeJson(relativePath, value) {
  return writeText(relativePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function findChromium() {
  return [
    process.env.PLAYWRIGHT_CHROMIUM_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ]
    .filter(Boolean)
    .find((candidate) => existsSync(candidate));
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export async function directorySize(directory) {
  if (!existsSync(directory)) return 0;

  let total = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    total += entry.isDirectory()
      ? await directorySize(target)
      : (await stat(target)).size;
  }
  return total;
}

export async function listFiles(directory, extension) {
  if (!existsSync(directory)) return [];

  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(target, extension)));
    } else if (target.endsWith(extension)) {
      files.push(target);
    }
  }
  return files;
}

export async function countLines(directory, extensions) {
  let lines = 0;
  let files = 0;

  for (const extension of extensions) {
    for (const file of await listFiles(directory, extension)) {
      const contents = await readFile(file, 'utf8');
      lines += contents.split('\n').length - 1;
      files += 1;
    }
  }

  return { lines, files };
}

export function parseArgs(argv) {
  const args = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) continue;

    const key = token.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }

  return args;
}

export function table(rows, headers) {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => String(row[index]).length))
  );
  const line = (cells) =>
    `| ${cells.map((cell, index) => String(cell).padEnd(widths[index])).join(' | ')} |`;

  return [line(headers), `| ${widths.map((width) => '-'.repeat(width)).join(' | ')} |`, ...rows.map(line)].join(
    '\n'
  );
}
