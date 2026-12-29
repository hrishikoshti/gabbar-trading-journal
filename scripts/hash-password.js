import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { hashPassword } from '../src/services/authService.js';

async function generateHash() {
  if (!process.stdin.isTTY) return hashPassword(process.env.OWNER_PASSWORD);
  // Keep readline's editing and raw-mode cleanup, but suppress all input echo.
  const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const controller = new AbortController();
  rl.once('SIGINT', () => controller.abort());
  rl.once('close', () => controller.abort());
  process.stderr.write('Owner password (hidden): ');
  try {
    const password = await rl.question('', { signal: controller.signal });
    return await hashPassword(password);
  } finally {
    rl.close();
    process.stderr.write('\n');
  }
}

try {
  const hash = await generateHash();
  console.log('OWNER_PASSWORD_HASH=' + hash);
} catch (error) {
  console.error(error.name === 'AbortError' ? 'Cancelled.' : error.message);
  process.exitCode = 1;
}
