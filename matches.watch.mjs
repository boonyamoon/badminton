import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = 8000;
const allowedFiles = new Set([
  'matches.html',
  'matches.js',
  'matches.css',
  'members.css',
  'signups.css',
  'firebase-config.js'
]);
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};

const server = createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch (error) {
    response.writeHead(400).end('Bad request');
    return;
  }

  const filename = pathname === '/' ? 'matches.html' : pathname.slice(1);
  if (request.method !== 'GET' || !allowedFiles.has(filename)) {
    response.writeHead(404).end('Not found');
    return;
  }

  readFile(resolve(root, filename)).then((contents) => {
    response.writeHead(200, { 'content-type': contentTypes[extname(filename)] });
    response.end(contents);
  }).catch((error) => {
    console.error(`เสิร์ฟ ${filename} ไม่สำเร็จ:`, error);
    response.writeHead(500).end('Internal server error');
  });
});

await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', resolveListen);
});

console.log(`เริ่มทดสอบ matches ต่อเนื่อง ทุกครั้งที่รอบก่อนหน้าจบจะเว้น 1 วินาที`);
console.log(`หยุดด้วย docker compose down`);

let stopping = false;
let activeTest;

function requestStop(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`ได้รับ ${signal}; กำลังหยุดหลังจบรอบปัจจุบัน`);
  if (activeTest) activeTest.kill(signal);
}

process.once('SIGINT', () => requestStop('SIGINT'));
process.once('SIGTERM', () => requestStop('SIGTERM'));

function runTest() {
  return new Promise((resolveRun, rejectRun) => {
    activeTest = spawn(process.execPath, [resolve(root, 'matches.playwright.mjs')], {
      stdio: 'inherit',
      env: { ...process.env, BASE_URL: `http://127.0.0.1:${port}` }
    });
    activeTest.once('error', rejectRun);
    activeTest.once('exit', (code, signal) => {
      activeTest = undefined;
      resolveRun({ code, signal });
    });
  });
}

function wait(milliseconds) {
  return new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));
}

let run = 0;
while (!stopping) {
  run++;
  console.log(`\nเริ่มรอบ ${run}`);
  const result = await runTest();
  if (result.signal) {
    console.log(`รอบ ${run} หยุดด้วย ${result.signal}`);
  } else if (result.code === 0) {
    console.log(`รอบ ${run} ผ่าน`);
  } else {
    console.error(`รอบ ${run} ไม่ผ่าน (exit code ${result.code}); พัก 60 วินาทีก่อนลองใหม่`);
  }

  if (!stopping) await wait(result.code === 0 ? 1000 : 60000);
}

await new Promise((resolveClose) => server.close(resolveClose));
