import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import { delimiter, extname, isAbsolute, join, sep } from 'node:path';
import { createInterface } from 'node:readline';

export class CliFailure extends Error {
  constructor(stage, message) {
    super(message);
    this.stage = stage;
  }
}

// An npm global install puts only a wrapper (codex.cmd) on PATH. Derive the packaged native executable from
// the directory of that wrapper alone: never run the wrapper, search the home directory, or leave the package.
const npmNative = {
  codex: ({ arch }) => {
    const triple = { x64: 'x86_64-pc-windows-msvc', arm64: 'aarch64-pc-windows-msvc' }[arch];
    const platform = { x64: 'codex-win32-x64', arm64: 'codex-win32-arm64' }[arch];
    return triple ? [
      join('node_modules', '@openai', 'codex', 'node_modules', '@openai', platform, 'vendor', triple, 'bin', 'codex.exe'),
      join('node_modules', '@openai', platform, 'vendor', triple, 'bin', 'codex.exe'),
    ] : [];
  },
};

function npmWrapperNative(name, directories, platform = process.platform, arch = process.arch) {
  if (platform !== 'win32' || !npmNative[name]) return undefined;
  for (const directory of directories) {
    try {
      if (!statSync(join(directory, name + '.cmd')).isFile()) continue;
      const packages = realpathSync.native(join(directory, 'node_modules', '@openai')) + sep;
      for (const relative of npmNative[name]({ arch })) {
        let candidate;
        try {
          candidate = realpathSync.native(join(directory, relative));
        } catch (error) {
          if (['ENOENT', 'ENOTDIR'].includes(error.code)) continue;
          throw error;
        }
        if (!candidate.startsWith(packages) || !statSync(candidate).isFile()) continue;
        const version = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true, shell: false,
          timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] });
        if (version.status === 0 && new RegExp('^' + name + '(?:-cli)? [0-9]').test(version.stdout.trim())) return candidate;
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) throw error;
    }
  }
  return undefined;
}

export function resolveCli(name, explicit) {
  const windows = process.platform === 'win32';
  const executable = windows ? name + '.exe' : name;
  if (explicit !== undefined && (typeof explicit !== 'string' || !isAbsolute(explicit))) {
    throw new CliFailure('executable', 'Provide an absolute executable path.');
  }
  const directories = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  const paths = explicit ? [explicit] : directories.map((directory) => join(directory, executable));
  for (const candidate of paths) {
    try {
      const path = realpathSync.native(candidate);
      if (windows && extname(path).toLowerCase() !== '.exe') continue;
      if (!statSync(path).isFile()) continue;
      accessSync(path, constants.X_OK);
      return path;
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) throw error;
    }
  }
  const packaged = explicit ? undefined : npmWrapperNative(name, directories);
  if (packaged) return packaged;
  throw new CliFailure('executable', 'Native executable unavailable. Check PATH or provide its verified absolute path.');
}

export async function runJsonLines(executable, args, { cwd, env, begin, onEvent, input }) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd, env, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    let failure;
    const fail = (error) => {
      failure ??= error;
      child.kill();
    };
    const interrupt = () => fail(new CliFailure('process', 'Execution interrupted. Check the actual session before retrying.'));
    const send = (value) => child.stdin.write(JSON.stringify(value) + '\n', 'utf8');
    const end = () => child.stdin.end();
    const ready = () => clearTimeout(timer);
    const timer = setTimeout(() => fail(new CliFailure('initialization', 'CLI startup confirmation timed out.')), 45_000);

    child.on('error', () => fail(new CliFailure('process', 'The CLI process could not be started.')));
    child.stdin.on('error', () => {
      // The child may exit before reading its input. The event and exit checks decide the result.
      ready();
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, interrupt);

    lines.on('line', (line) => {
      if (failure || !line.trim()) return;
      try {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          throw new CliFailure('protocol', 'The CLI emitted invalid JSONL.');
        }
        onEvent(event, { send, end, ready });
      } catch (error) {
        fail(error);
      }
    });
    child.once('close', (code) => {
      ready();
      lines.close();
      for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, interrupt);
      if (failure) reject(failure);
      else if (code !== 0) reject(new CliFailure('process', 'The CLI exited unsuccessfully (' + (code ?? 'signal') + ').'));
      else resolve();
    });
    if (begin) begin({ send, end });
    else child.stdin.end(input, 'utf8');
  });
}
