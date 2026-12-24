import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const totalRuns = 80;
const pauseMs = 1000;

console.log(
  `คำสั่งนี้จะรัน Playwright ${totalRuns} ครั้ง โดยแต่ละครั้งอ่าน matches และ players ` +
  'จาก Firestore และอาจใช้โควตาหรือมีค่าใช้จ่าย'
);

const readline = createInterface({ input: process.stdin, output: process.stdout });
const answer = await readline.question('พิมพ์ RUN เพื่อยืนยัน: ');
readline.close();

if (answer.trim() !== 'RUN') {
  console.log('ยกเลิกแล้ว ไม่มีการอ่าน Firestore');
  process.exit(0);
}

for (let run = 1; run <= totalRuns; run++) {
  console.log(`\n[${run}/${totalRuns}]`);
  const result = await new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', 'test:matches'], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });

  if (result.signal || result.code !== 0) {
    console.error(
      `หยุดที่รอบ ${run}/${totalRuns}` +
      (result.signal ? ` (ได้รับสัญญาณ ${result.signal})` : ` (exit code ${result.code})`)
    );
    process.exitCode = result.code || 1;
    break;
  }

  if (run < totalRuns) {
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
}

if (!process.exitCode) {
  console.log(`\nผ่านครบ ${totalRuns} รอบ`);
}
