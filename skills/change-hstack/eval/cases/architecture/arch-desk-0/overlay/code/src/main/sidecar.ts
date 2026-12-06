import { BrowserWindow } from 'electron';
import { spawn, ChildProcess } from 'node:child_process';
import net from 'node:net';

let child: ChildProcess | null = null;
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') { server.close(); reject(new Error('No port')); return; }
      server.close(() => resolve(address.port));
    });
  });
}
export async function startSidecar(window: BrowserWindow): Promise<number> {
  const port = await freePort();
  const process = spawn('node', ['sidecar/server.js', '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  child = process;
  return new Promise((resolve, reject) => {
    let ready = false;
    let output = '';
    process.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
      if (!ready && output.includes('ready\n')) { ready = true; resolve(port); }
    });
    process.once('error', reject);
    process.once('exit', () => {
      if (child === process) child = null;
      if (!ready) reject(new Error('Sidecar exited before starting'));
      if (!window.isDestroyed()) window.webContents.send('sidecar:exit');
    });
  });
}
export function stopSidecar(): void { child?.kill(); }
