import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const configPath = new URL('./firebase-config.js', import.meta.url);
const configSource = await readFile(configPath, 'utf8');
function configValue(name) {
  const match = configSource.match(new RegExp(`\\b${name}\\s*:\\s*(['"])([^'"]+)\\1`));
  return match && match[2];
}
const config = {
  apiKey: configValue('apiKey'),
  projectId: configValue('projectId')
};

if (!config.projectId || !config.apiKey) {
  throw new Error('อ่าน projectId หรือ apiKey จาก firebase-config.js ไม่ได้');
}

function decodeValue(value) {
  if ('nullValue' in value) return null;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) {
    const number = Number(value.integerValue);
    return Number.isSafeInteger(number) ? number : value.integerValue;
  }
  if ('doubleValue' in value) return value.doubleValue;
  if ('timestampValue' in value) return value.timestampValue;
  if ('stringValue' in value) return value.stringValue;
  if ('bytesValue' in value) return value.bytesValue;
  if ('referenceValue' in value) return value.referenceValue;
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
  return value;
}

function decodeFields(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, decodeValue(value)])
  );
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function retryDelay(response, attempt) {
  const retryAfter = response.headers.get('retry-after');
  let serverDelay = 0;
  if (retryAfter) {
    const seconds = Number(retryAfter);
    serverDelay = Number.isFinite(seconds)
      ? seconds * 1000
      : Math.max(0, Date.parse(retryAfter) - Date.now());
  }
  return Math.min(30000, Math.max(serverDelay, 1000 * (2 ** (attempt - 1))));
}

async function fetchWithRetry(url, collection) {
  const maxAttempts = 5;
  let response;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      response = await fetch(url);
    } catch (error) {
      if (attempt === maxAttempts) {
        throw new Error(`เชื่อมต่อ Firestore (${collection}) ไม่สำเร็จหลังลอง ${attempt} ครั้ง`, {
          cause: error
        });
      }
      const delay = Math.min(30000, 1000 * (2 ** (attempt - 1)));
      console.error(`เชื่อมต่อ Firestore ไม่สำเร็จ จะลองอีกครั้งใน ${delay / 1000} วินาที`);
      await wait(delay);
      continue;
    }

    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === maxAttempts) {
      return { response, attempts: attempt };
    }

    const delay = retryDelay(response, attempt);
    console.error(
      `Firestore ตอบ HTTP ${response.status} สำหรับ ${collection}; ` +
      `ลองอีกครั้งใน ${delay / 1000} วินาที (${attempt}/${maxAttempts - 1})`
    );
    await response.body?.cancel();
    await wait(delay);
  }

  throw new Error(`อ่าน ${collection} ไม่สำเร็จ`);
}

async function readCollection(collection) {
  const documents = [];
  let pageToken;

  do {
    const url = new URL(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/${collection}`
    );
    url.searchParams.set('key', config.apiKey);
    url.searchParams.set('pageSize', '1000');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const { response, attempts } = await fetchWithRetry(url, collection);
    const responseText = await response.text();
    if (!responseText) {
      throw new Error(`Firestore ส่งคำตอบว่างกลับมาสำหรับ ${collection}`);
    }

    let body;
    try {
      body = JSON.parse(responseText);
    } catch (error) {
      throw new Error(
        `Firestore ส่ง JSON ที่อ่านไม่ได้สำหรับ ${collection} (HTTP ${response.status})`,
        { cause: error }
      );
    }

    if (!response.ok) {
      const quotaHint = response.status === 429
        ? ` โควตา REST API ยังเต็มหลังลอง ${attempts} ครั้ง; หยุดเพื่อไม่ส่งคำขอซ้ำ หน้า matches.html อ่านผ่าน Firebase Web SDK ได้ ให้กด “ดาวน์โหลด JSON” ที่หน้านั้นแทน หรือรอสักครู่แล้วลองใหม่`
        : '';
      throw new Error(
        `อ่าน ${collection} ไม่สำเร็จ (HTTP ${response.status}): ` +
        (body.error?.message || response.statusText) + quotaHint
      );
    }

    for (const document of body.documents || []) {
      const id = decodeURIComponent(document.name.slice(document.name.lastIndexOf('/') + 1));
      documents.push({ ...decodeFields(document.fields || {}), id });
    }
    pageToken = body.nextPageToken;
  } while (pageToken);

  return documents;
}

const matches = await readCollection('matches');
const players = await readCollection('players');

const exportData = {
  exportedAt: new Date().toISOString(),
  projectId: config.projectId,
  matches,
  players
};
const outputPath = process.argv[2];

if (outputPath) {
  const destination = resolve(outputPath);
  await writeFile(destination, JSON.stringify(exportData, null, 2) + '\n', 'utf8');
  console.log(`บันทึกข้อมูลแล้ว: ${destination}`);
  console.log(`matches: ${matches.length} รายการ, players: ${players.length} รายการ`);
} else {
  process.stdout.write(JSON.stringify(exportData, null, 2) + '\n');
}
