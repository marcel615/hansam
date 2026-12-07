import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function readYaml(path) {
  const source = readFileSync(path, 'utf8');
  const { parseDocument } = await import('yaml').catch((error) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    throw new Error('Install the cycle tools with npm ci --prefix tools/cycle --ignore-scripts');
  });
  const document = parseDocument(source, { stringKeys: true, uniqueKeys: true });
  const problem = document.errors[0] ?? document.warnings[0];
  if (problem) throw new Error(`Invalid YAML in ${path}: ${problem.code}`);

  const value = document.toJS();
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error(`Expected a YAML mapping in ${path}`);
  }
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const [path] = process.argv.slice(2);
    if (!path || process.argv.length !== 3) throw new Error('Usage: node read-yaml.mjs <yaml-file>');
    console.log(JSON.stringify(await readYaml(path)));
  } catch (error) {
    console.error(`read-yaml: ${error.message}`);
    process.exitCode = 1;
  }
}
