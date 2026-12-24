/* Dukdik Badminton: หน้าเว็บจัดคิวก๊วน (Firebase Auth + Firestore) */
(function () {
'use strict';
var IMG = { logo: 'logo.webp', mascot: 14 };
var DEF = { day: '', courts: 4, courtFee: 100, shuttleFee: 25, warnMin: 20, redMin: 30, maxGap: 1, levels: ['BG', 'N', 'S', 'P-', 'P', 'P+', 'P++'], shareUrl: '' };
// S.matches = รวม S.mday (เกมของวันนี้ ฟังสด) กับ S.mhist (ประวัติ โหลดครั้งเดียวตอนเปิดหน้าผลและอันดับ)
var CLUB = { name: 'Dukdik Badminton', tagline: '', playDay: 'ทุกวันพุธและศุกร์', playTime: '20.00 – 00.00 น.', venue: '', mapUrl: '', levelNote: 'รับทุกระดับมือ', priceLine: '', note: '', lineUrl: '', qrUrl: 'line-qr.webp' };
var S = { requests: {}, wfail: null, mdayLoaded: false, club: null, signups: {}, signupDays: {}, finance: {}, finErr: false, playersLoaded: false, config: null, players: {}, checkins: {}, matches: {}, mday: {}, mhist: {}, histAt: 0, histLoading: false, mode: 'loading', canEdit: false, authReady: false, user: null, slow: false, err: '', loginMsg: '' };
var ui = { cm: null, qm: null, qd: null, pk: null, suq: {}, suT: {}, bq: '', pq: '', rkq: '', rqq: '', suPick: {}, msearch: '', score: {}, editor: null, search: '', hv: 'matches', lb: 'today', drafts: {}, sound: false, confirm: null, histN: 40 };
var db = null, auth = null, audio = null, alerted = {}, alertInit = false;
var $page = document.getElementById('page'), $navbar = document.getElementById('navbar'), $tabbar = document.getElementById('tabbar'), $sheet = document.getElementById('sheetroot');
var STL = { waiting: 'รอเล่น', queued: 'รอเล่น · คิวถัดไป', playing: 'กำลังเล่น', rest: 'พักอยู่', done: 'จบเกมแล้ว', none: 'ยังไม่เช็กอิน' };

/* ---------- helpers ---------- */
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var pad = function (n) { return String(n).padStart(2, '0'); };
function hash(s) { var h = 0; for (var ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; }
function fmtDur(ms) { var t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s); }
var fmtT = function (ts) { return new Date(ts).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false }); };
var fmtD = function (ts) { return new Date(ts).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }); };
var money = function (n) { return Number(n).toLocaleString('th-TH'); };
function todayKey() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function cfg() { return Object.assign({}, DEF, { day: todayKey() }, S.config || {}); }
function toast(t, o) {
  var el = document.getElementById('toast'), sp = document.createElement('span'); o = o || {};
  el.textContent = ''; sp.textContent = t; el.appendChild(sp);
  if (o.label) { var b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.setAttribute('data-act', o.act); b.textContent = o.label; el.appendChild(b); }
  el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, o.ms || 4000);
}
function hideToast() { clearTimeout(toast.t); document.getElementById('toast').hidden = true; }
function copy(text, msg) {
  var fb = function () { toast('คัดลอกอัตโนมัติไม่ได้ ข้อความ: ' + text); };
  try { navigator.clipboard.writeText(text).then(function () { toast(msg || 'คัดลอกแล้ว'); }, fb); } catch (e) { fb(); }
}
var wq = Promise.resolve();
// เขียนทีละคิว · ถ้าพังจะขึ้นแถบแดงค้างพร้อมปุ่ม "ลองอีกครั้ง" (ไม่หายเองเหมือน toast) · คืนค่า true/false ว่าสำเร็จไหม
function failMsg(e) { return e && e.code === 'permission-denied' ? 'ไม่มีสิทธิ์ทำรายการนี้ (เข้าสู่ระบบหมดอายุ ลองเข้าสู่ระบบใหม่)' : ((e && e.message) || String(e)); }
function W(fn) { wq = wq.then(fn).then(function () { return true; }, function (e) { S.wfail = { fn: fn, msg: failMsg(e) }; hideToast(); undo = null; sched(); return false; }); return wq; }
function need() { if (!db || !S.canEdit) { toast('ต้องเป็นผู้จัดและเข้าสู่ระบบก่อนจึงแก้ไขได้'); return false; } return true; }

/* ---------- levels & people ---------- */
function lvIdx(name) { var i = cfg().levels.indexOf(name); return i < 0 ? 0 : i; }
function lvHue(name) { var n = cfg().levels.length; return Math.round(195 - (n > 1 ? lvIdx(name) * (195 / (n - 1)) : 0)); }
function lvChip(name) { return '<span class="lv" style="--h:' + lvHue(name) + '">' + esc(name) + '</span>'; }
function pname(id) { var p = S.players[id]; return p ? (p.nick || p.name) : '(ลบแล้ว)'; }
function byName(a, b) { return pname(a).localeCompare(pname(b), 'th'); }
// ค้นหาชื่อ: ตรงกับชื่อหรือชื่อเล่น ไม่สนตัวพิมพ์เล็ก/ใหญ่ ใช้ได้ทันทีที่พิมพ์ (ภาษาไทยไม่ต้องกดค้นหา)
function nq(s) { return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim(); }
function hasQ(id, q) { q = nq(q); if (!q) return true; var p = S.players[id]; return !!p && nq((p.name || '') + ' ' + (p.nick || '')).indexOf(q) >= 0; }
// ชื่อจริงที่ถูกชื่อเล่นบังอยู่ (ไว้แยกคนชื่อซ้ำ)
function realName(id) { var p = S.players[id]; return p && p.nick && p.nick !== p.name ? p.name : ''; }
function sBox(id, act, val, ph, extra) { return '<input type="search" id="' + id + '" data-act="' + act + '" ' + (extra || '') + ' placeholder="' + ph + '" value="' + esc(val) + '" autocomplete="off" autocapitalize="off" enterkeyhint="search" aria-label="' + ph + '">'; }
function mascotOf(p) { var n = +(p && p.mascot); return n >= 1 && n <= IMG.mascot ? n : hash(String((p && p.name) || '')) % IMG.mascot + 1; }
function mascotSrc(n) { return 'm' + n + '.webp'; }
function avatar(id, size) {
  var p = S.players[id], s = size || 56;
  if (!p) return '<span class="av" style="--s:' + s + 'px"></span>';
  if (p.photo) return '<span class="av" style="--s:' + s + 'px"><img src="' + esc(p.photo) + '" alt="" referrerpolicy="no-referrer"></span>';
  return '<span class="av mc" style="--s:' + s + 'px"><img src="' + mascotSrc(mascotOf(p)) + '" alt="" loading="lazy"></span>';
}

/* ---------- derived state ---------- */
var isQ = function (m) { return m.status === 'queued'; };
var counted = function (m) { return m.status !== 'cancelled' && m.status !== 'queued'; };
function dayMatches() { var d = cfg().day; return Object.values(S.matches).filter(function (m) { return m.day === d && counted(m); }); }
// คิวเกมถัดไป: เกมสถานะ queued ของวันนี้ เรียงตาม order ในแต่ละสนาม
function queuedFor(n) { var d = cfg().day; return Object.values(S.matches).filter(function (m) { return isQ(m) && m.day === d && m.court === n; }).sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); }
function qInfo(id) {
  var d = cfg().day, ms = Object.values(S.matches).filter(function (m) { return isQ(m) && m.day === d && (m.teamA.includes(id) || m.teamB.includes(id)); }).sort(function (a, b) { return (a.court - b.court) || ((a.order || 0) - (b.order || 0)); });
  if (!ms.length) return null;
  var m = ms[0]; return { m: m, court: m.court, pos: queuedFor(m.court).indexOf(m) + 1 };
}
function lastDone(n) { var d = cfg().day, a = Object.values(S.matches).filter(function (m) { return m.status === 'done' && m.court === n && m.day === d; }).sort(function (x, y) { return (y.endedAt || 0) - (x.endedAt || 0); }); return a[0] || null; }
function gamesOf(id) { return dayMatches().filter(function (m) { return m.teamA.includes(id) || m.teamB.includes(id); }).length; }
function courtMatch(n) { var d = cfg().day; return Object.values(S.matches).find(function (m) { return m.status === 'playing' && m.court === n && m.day === d; }); }
function matchOf(id) { var d = cfg().day; return Object.values(S.matches).find(function (m) { return m.status === 'playing' && m.day === d && (m.teamA.includes(id) || m.teamB.includes(id)); }); }
function statusOf(id) { var c = S.checkins[id]; if (!c) return 'none'; if (matchOf(id)) return 'playing'; if (c.status === 'playing') return 'waiting'; if (c.status === 'waiting' && qInfo(id)) return 'queued'; return c.status; }
function waitList() { return Object.keys(S.checkins).filter(function (id) { return S.players[id] && statusOf(id) === 'waiting'; }).sort(function (a, b) { return S.checkins[a].waitingSince - S.checkins[b].waitingSince || suAt(a) - suAt(b); }); }
function suAt(id) { var x = S.signups[cfg().day + '_' + id]; return x && x.at ? x.at : Infinity; }
function idsBy(st) { return Object.keys(S.checkins).filter(function (id) { return S.players[id] && statusOf(id) === st; }).sort(byName); }
function waitLv(ms) { var m = ms / 60000, c = cfg(); return m >= c.redMin ? 'crit' : m >= c.warnMin ? 'warn' : 'ok'; }
function bill(id) { var c = cfg(), g = gamesOf(id), ck = S.checkins[id], free = !!(ck && ck.free); return { g: g, free: free, total: free ? 0 : c.courtFee + g * c.shuttleFee }; }
function billText(id) { var p = S.players[id], b = bill(id), c = cfg(); return p.name + ' (' + p.level + ') ค่าสนาม ' + c.courtFee + ' + ค่าลูก ' + b.g + ' เกม × ' + c.shuttleFee + ' = ' + b.total + ' บาท'; }
function boardText() {
  var c = cfg(), L = ['Dukdik Badminton · ' + fmtD(Date.now()), ''];
  for (var n = 1; n <= c.courts; n++) {
    var m = courtMatch(n);
    L.push('สนาม ' + n + ': ' + (m ? m.teamA.map(function (x) { return pname(x); }).join(' + ') + ' vs ' + m.teamB.map(function (x) { return pname(x); }).join(' + ') + ' (เริ่ม ' + fmtT(m.startedAt) + ')' : 'ว่าง'));
    queuedFor(n).forEach(function (q, i) { L.push('   คิวที่ ' + (i + 1) + ': ' + q.teamA.map(function (x) { return pname(x); }).join(' + ') + ' vs ' + q.teamB.map(function (x) { return pname(x); }).join(' + ')); });
  }
  var wl = waitList();
  L.push('', 'คิวรอ ' + wl.length + ' คน' + (wl.length ? ':' : ''));
  wl.forEach(function (id, i) { L.push((i + 1) + '. ' + pname(id)); });
  return L.join('\n');
}
function playerLink(id) { var b = String(cfg().shareUrl || '').trim(); if (b) return b.replace(/#.*$/, '') + '#me-' + id; return location.origin + location.pathname + '#me-' + id; }

/* ---------- ฉัน: หน้าส่วนตัวที่เปิดล่าสุด (เก็บในเครื่องนี้เท่านั้น) ---------- */
function rememberedId() { try { return localStorage.getItem('dd_me') || ''; } catch (e) { return ''; } }
function setRemembered(id) { try { if (id) localStorage.setItem('dd_me', id); else localStorage.removeItem('dd_me'); } catch (e) {} }
function myRef() {   // ผู้จัดก็มี "ชื่อของฉัน" ได้ เพราะบางวันผู้จัดลงเล่นด้วย
  var r = rememberedId();
  if (r && (!S.playersLoaded || S.players[r])) return { id: r, own: false };
  return null;
}
function isLoading() { return !S.err && !(S.playersLoaded && S.mdayLoaded); }
function isPlayDay() { var c = cfg(); return openDays().indexOf(todayKey()) >= 0 || (c.day === todayKey() && Object.keys(S.checkins).length > 0); }
// สถานะของผู้เล่นหนึ่งคนแบบพร้อมแสดง: ป้าย + บรรทัดรอง + ตัวจับเวลา
function statusInfo(id) {
  var st = statusOf(id), c = S.checkins[id], o = { st: st, label: STL[st], sub: '', timer: '' };
  if (st === 'queued') { var qi = qInfo(id); o.label = 'สนาม ' + qi.court + ' · คิวที่ ' + qi.pos; o.sub = qi.pos === 1 ? 'เกมถัดไป' : ''; }
  else if (st === 'waiting') { var wl = waitList(); o.label = 'รอจัดสนาม · ลำดับ ' + (wl.indexOf(id) + 1); o.timer = '<span class="wt" data-since="' + c.waitingSince + '" data-kind="wait"></span>'; }
  else if (st === 'playing') { var m = matchOf(id); o.label = 'กำลังเล่น · สนาม ' + m.court; o.timer = '<span class="tm" data-since="' + m.startedAt + '" data-kind="play"></span>'; }
  else if (st === 'none') { var su0 = S.signups[todayKey() + '_' + id]; o.label = su0 ? 'ลงชื่อแล้ว' + (su0.time ? ' · มา ' + su0.time : '') : 'ยังไม่ลงชื่อ'; }
  return o;
}
var CHEV = '<svg class="mc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
function meCard() {
  var me = myRef(); if (!me) return '';
  var id = me.id, p = S.players[id];
  if (!p) return S.playersLoaded ? '' : '<div class="skel sm" data-key="mecard"></div>';
  var i = statusInfo(id), c = S.checkins[id], meta = c ? ' · เล่น ' + gamesOf(id) + ' เกม · ' + money(bill(id).total) + ' บาท' : '';
  return '<div class="mecard" data-key="mecard" data-s="' + i.st + '"><a class="mc-main" href="#me" aria-label="หน้าของฉัน ' + esc(i.label) + '">' + avatar(id, 56) + '<div class="mc-t"><b class="mc-st">' + esc(i.label) + '</b><span><b>คุณ' + esc(pname(id)) + '</b>' + meta + '</span>' + (i.sub ? '<small>' + esc(i.sub) + '</small>' : '') + '</div>' + i.timer + CHEV + '</a>' +
    selfActs(id) + reqBox(id) + '<button class="btn sm ghost mc-x" data-act="me-clear">ไม่ใช่ฉัน</button></div>';
}
// ผู้เล่นลงชื่อเอง (วันที่ผู้จัดเปิด) และเช็กอินเองได้ตั้งแต่ 19.50 ของวันที่ลงชื่อไว้
var CI_H = 19, CI_M = 50;
function ciOpen() { var d = new Date(); return d.getHours() > CI_H || (d.getHours() === CI_H && d.getMinutes() >= CI_M); }
function selfActs(id) {
  var t = todayKey(); if (S.checkins[id]) return '';
  if (S.signups[t + '_' + id]) return '<div class="mc-act">' + (ciOpen() ? '<button class="btn primary" data-act="ci-self">เช็กอิน</button>' : '<span class="pill">เช็กอินได้ 19.50</span>') + '</div>';
  if (openDays().indexOf(t) >= 0) return '<div class="mc-act"><span class="mc-l">ลงชื่อวันนี้</span>' + SU_TIMES.map(function (x) { return '<button class="btn primary" data-act="su-self" data-d="' + t + '" data-t="' + x + '">' + x + '</button>'; }).join('') + '</div>';
  return '';
}
function suBtn(day) {
  var me = myRef(); if (!me) return '<a class="btn sm" href="#me">เลือกชื่อ</a>';
  var su = S.signups[day + '_' + me.id];
  if (!su) return '<span class="tpick">' + SU_TIMES.map(function (t) { return '<button class="btn sm primary" data-act="su-self" data-d="' + day + '" data-t="' + t + '">' + t + '</button>'; }).join('') + '</span>';
  var future = day > todayKey(), checkedIn = S.checkins[me.id] && S.checkins[me.id].day === day;
  var precheck = future ? (su.precheckedAt
    ? '<span class="pill" data-s="in">ยืนยันมาแล้ว</span><button class="btn sm ghost" data-act="su-precheck-cancel" data-d="' + day + '">ยกเลิกยืนยัน</button>'
    : '<button class="btn sm" data-act="su-precheck" data-d="' + day + '">ยืนยันมาล่วงหน้า</button>') : '';
  return '<span class="pill" data-s="in">ลงชื่อ ' + esc(su.time || '') + '</span>' + precheck + (su.by === 'self' && !checkedIn ? '<button class="btn sm ghost" data-act="su-unself" data-d="' + day + '">ยกเลิก</button>' : '');
}
// ลูกก๊วนขอเกม: เลือกคนที่อยากตีด้วย 1–3 คน ผู้จัดเป็นคนจัดคิว (requests/<วัน>_<ผู้เล่น>)
function reqsToday() { var t = todayKey(); return Object.values(S.requests).filter(function (r) { return r.day === t && S.players[r.pid]; }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); }); }
function reqBox(id) {
  var t = todayKey(), c = S.checkins[id]; if (!c || c.status === 'done') return '';
  var r = S.requests[t + '_' + id];
  if (r) return '<div class="rqbox" data-key="rq-mine"><span>ขอเกมกับ <b>' + r.with.filter(function (x) { return S.players[x]; }).map(function (x) { return esc(pname(x)); }).join(', ') + '</b> · รอผู้จัด</span><button class="btn sm ghost" data-act="rq-cancel">ยกเลิก</button></div>';
  if (!ui.rq) return '<div class="rqbox" data-key="rq-mine"><button class="btn sm" data-act="rq-open">ขอเกม · อยากตีกับใคร</button></div>';
  var others = Object.keys(S.checkins).filter(function (x) { return x !== id && S.players[x] && S.checkins[x].status !== 'done'; }).sort(byName);
  var shownO = others.filter(function (x) { return ui.rq.indexOf(x) >= 0 || hasQ(x, ui.rqq); });
  return '<div class="rqbox open" data-key="rq-mine"><p>เลือกคนที่อยากตีด้วย สูงสุด 3 คน</p>' + (others.length > 6 ? sBox('rqq', 'rqq', ui.rqq, 'ค้นหาชื่อ หรือชื่อเล่น') : '') + '<div class="chips">' +
    (shownO.map(function (x) { var on = ui.rq.indexOf(x) >= 0; return '<button class="chip pick" data-act="rq-pick" data-id="' + x + '" aria-pressed="' + on + '" data-key="rp' + x + '">' + avatar(x, 28) + esc(pname(x)) + '</button>'; }).join('') || '<small>' + (others.length ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีคนอื่นเช็กอิน') + '</small>') +
    '</div><div class="row end"><button class="btn sm ghost" data-act="rq-close">ปิด</button><button class="btn sm primary" data-act="rq-send"' + (ui.rq.length ? '' : ' disabled') + '>ส่งคำขอ</button></div></div>';
}
function reqAdmin() {
  var list = reqsToday(); if (!list.length) return '';
  return '<section class="sec"><h2>คำขอเกม <span class="cnt">' + list.length + '</span></h2><div class="card rqlist">' + list.map(function (r) {
    return '<div class="rqrow" data-key="ra' + r.id + '">' + avatar(r.pid, 36) + '<span><b>' + esc(pname(r.pid)) + '</b> อยากตีกับ ' + r.with.filter(function (x) { return S.players[x]; }).map(function (x) { return esc(pname(x)); }).join(', ') + '</span>' +
      '<button class="btn sm primary" data-act="rq-q" data-id="' + r.id + '">จัดคิว</button><button class="btn sm ghost" data-act="rq-del" data-id="' + r.id + '">ลบ</button></div>';
  }).join('') + '</div></section>';
}
// สนามที่คิวสั้นสุด (ว่างก่อน)
function bestCourt() { var c = cfg(), best = 1, bs = 1e9; for (var n = 1; n <= c.courts; n++) { var s = queuedFor(n).length * 2 + (courtMatch(n) ? 1 : 0); if (s < bs) { bs = s; best = n; } } return best; }
function findMeCard() {
  if (myRef()) return '';
  return '<div class="mecard find" data-key="mecard"><a class="mc-main" href="#me"><div class="mc-t"><b class="mc-st">ดูสถานะของคุณ</b><small>แตะชื่อของคุณครั้งเดียว แล้วสถานะจะปักไว้ตรงนี้</small></div>' + CHEV + '</a></div>';
}

/* ---------- matchmaking ---------- */
function pairCount(a, b, same) {
  return dayMatches().filter(function (m) {
    if (same) return (m.teamA.includes(a) && m.teamA.includes(b)) || (m.teamB.includes(a) && m.teamB.includes(b));
    return (m.teamA.includes(a) && m.teamB.includes(b)) || (m.teamB.includes(a) && m.teamA.includes(b));
  }).length;
}
// คู่ประจำ: players/{id}.partner ต้องตั้งตรงกันทั้งสองฝั่ง
function ptn(id) { var p = S.players[id], q = p && p.partner; return q && S.players[q] && S.players[q].partner === id ? q : null; }
function combosK(arr, k) { if (k === 0) return [[]]; var r = []; for (var i = 0; i <= arr.length - k; i++) combosK(arr.slice(i + 1), k - 1).forEach(function (t) { r.push([arr[i]].concat(t)); }); return r; }
function combos3(arr) { var r = []; for (var i = 0; i < arr.length; i++) for (var j = i + 1; j < arr.length; j++) for (var k = j + 1; k < arr.length; k++) r.push([arr[i], arr[j], arr[k]]); return r; }
function splitTeams(g) {
  var L = function (id) { return lvIdx(S.players[id].level); };
  var opts = [[[g[0], g[1]], [g[2], g[3]]], [[g[0], g[2]], [g[1], g[3]]], [[g[0], g[3]], [g[1], g[2]]]];
  var mates = function (a, b) { return ptn(a) === b; };
  var keep = opts.filter(function (o) { return o.every(function (T) { return T.every(function (id) { var q = ptn(id); return !q || g.indexOf(q) < 0 || T.indexOf(q) >= 0; }); }); });
  if (keep.length) opts = keep;   // คู่ประจำอยู่ทีมเดียวกันเสมอ
  var best = null, bs = 1e9;
  opts.forEach(function (o) {
    var A = o[0], B = o[1];
    var s = Math.abs(L(A[0]) + L(A[1]) - L(B[0]) - L(B[1])) * 100 + ((mates(A[0], A[1]) ? 0 : pairCount(A[0], A[1], true)) + (mates(B[0], B[1]) ? 0 : pairCount(B[0], B[1], true))) * 30 + Math.random() * 5;
    A.forEach(function (a) { B.forEach(function (b) { s += pairCount(a, b, false) * 4; }); });
    if (s < bs) { bs = s; best = o; }
  });
  return best;
}
function proposeGroup(pool) {
  var c = cfg(), now = Date.now(), L0 = function (id) { return lvIdx(S.players[id].level); };
  // คู่ประจำที่อีกคนกำลังเล่นหรืออยู่ในคิว: รอคู่ก่อน ไม่จับแยก
  pool = pool.filter(function (id) { var q = ptn(id); if (!q || pool.indexOf(q) >= 0) return true; var st = statusOf(q); return st !== 'playing' && st !== 'queued' && st !== 'waiting'; });
  var mate = function (id) { var q = ptn(id); return q && pool.indexOf(q) >= 0 ? q : null; };
  var L = function (id) { var q = mate(id); return q ? (L0(id) + L0(q)) / 2 : L0(id); };   // คู่ประจำใช้ระดับเฉลี่ยของคู่
  var whole = function (g) { return g.every(function (id) { var q = mate(id); return !q || g.indexOf(q) >= 0; }); };
  for (var si = 0; si < pool.length; si++) {
    var seed = pool[si], req = mate(seed) ? [seed, mate(seed)] : [seed];
    var cands = pool.filter(function (id) { return req.indexOf(id) < 0 && Math.abs(L(id) - L(seed)) <= c.maxGap; }).slice(0, 14);
    cands.slice().forEach(function (id) { var q = mate(id); if (q && req.indexOf(q) < 0 && cands.indexOf(q) < 0) cands.push(q); });
    if (cands.length < 4 - req.length) continue;
    var best = null, bs = 1e9;
    combosK(cands, 4 - req.length).forEach(function (t) {
      var g = req.concat(t); if (!whole(g)) return;
      var ls = g.map(L), spread = Math.max.apply(null, ls) - Math.min.apply(null, ls);
      if (spread > c.maxGap) return;
      var mean = ls.reduce(function (a, b) { return a + b; }, 0) / 4;
      var s = spread * 1000 + ls.reduce(function (a, l) { return a + Math.abs(l - mean); }, 0) * 20;
      t.forEach(function (id) { s -= (now - S.checkins[id].waitingSince) / 60000; });
      for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) if (ptn(g[i]) !== g[j]) s += pairCount(g[i], g[j], true) * 15 + pairCount(g[i], g[j], false) * 3;
      s += Math.random() * 4;
      if (s < bs) { bs = s; best = g; }
    });
    if (best) { var sp = splitTeams(best); return { A: sp[0], B: sp[1] }; }
  }
  return null;
}
function draftIds(except) { var s = new Set(); Object.keys(ui.drafts).forEach(function (n) { if (+n !== except) ui.drafts[n].A.concat(ui.drafts[n].B).forEach(function (x) { s.add(x); }); }); return s; }
function autoDraft(n, quiet) {
  var used = draftIds(n), pool = waitList().filter(function (id) { return !used.has(id); });
  var g = proposeGroup(pool);
  if (!g) { if (!quiet) toast('ยังจัดไม่ได้ ต้องมีคนรอ 4 คนที่มือต่างกันไม่เกิน ' + cfg().maxGap + ' ขั้น (ปรับได้ที่ตั้งค่า)'); return false; }
  ui.drafts[n] = g; return true;
}
function cleanDrafts() {
  var wl = new Set(waitList());
  Object.keys(ui.drafts).forEach(function (n) {
    var d = ui.drafts[n];
    if (!S.canEdit || courtMatch(+n) || d.A.concat(d.B).some(function (id) { return !wl.has(id); })) delete ui.drafts[n];
  });
}


/* ---------- writes (batch = สำเร็จทั้งชุดหรือไม่เลย) ---------- */
function startMatch(n) {
  if (!need()) return;
  var d = ui.drafts[n]; if (!d) return;
  var ids = d.A.concat(d.B);
  if (new Set(ids).size !== 4 || ids.some(function (x) { return !x; })) { toast('เลือกผู้เล่นให้ครบ 4 คน ไม่ซ้ำกัน'); return; }
  if (courtMatch(n)) { toast('สนามนี้มีเกมอยู่แล้ว'); return; }
  var id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  var m = { id: id, day: cfg().day, court: n, startedAt: Date.now(), endedAt: null, status: 'playing', teamA: d.A, teamB: d.B, scoreA: null, scoreB: null };
  delete ui.drafts[n];
  W(function () {
    var b = db.batch();
    b.set(db.doc('matches/' + id), m);
    ids.forEach(function (pid) { if (S.checkins[pid]) b.update(db.doc('checkins/' + pid), { status: 'playing' }); });
    return b.commit();
  });
}
var undo = null;
// จบเกม (startNext = จบแล้วเริ่มคิวถัดไปของสนามนี้ในครั้งเดียว) · เก็บสถานะก่อนหน้าไว้ให้กด "ย้อนกลับ" ได้ใน 6 วินาที
function endMatch(id, startNext) {
  if (!need()) return;
  var m = S.matches[id]; if (!m || m.status !== 'playing') return;
  var sc = ui.score[id] || {}, rs = readSets(sc), a = null, b2 = null;
  // ตรวจแต้มรายเซตก่อนปิดเกม ถ้าไม่ผ่านเกมยังอยู่ในสนามตามเดิม · เซตเดียว = เก็บแต้มแบบเดิม · หลายเซต = scoreA/B เป็นจำนวนเซตที่ชนะ
  if (rs.err) { toast(rs.err); return; }
  if (rs.sets.length === 1) { a = rs.sets[0].a; b2 = rs.sets[0].b; }
  else if (rs.sets.length) { a = rs.wa; b2 = rs.wb; }
  var t = Date.now(), shut = sc.s == null ? 1 : Math.max(0, Math.round(+sc.s) || 0), ids = m.teamA.concat(m.teamB);
  var next = queuedFor(m.court)[0], started = null, why = '';
  if (startNext && next) {
    var busy = next.teamA.concat(next.teamB).filter(function (x) { var mm = matchOf(x); return mm && mm.id !== id; }).map(pname), bad = qNotReady(next).map(pname);
    if (busy.length) why = busy.join(', ') + ' ยังเล่นอยู่อีกสนาม';
    else if (bad.length) why = bad.join(', ') + ' ยังไม่เช็กอินหรือกำลังพัก';
    else started = next;
  }
  var nids = started ? started.teamA.concat(started.teamB) : [], prior = {}, fin = {};
  ids.concat(nids).forEach(function (pid) { var c = S.checkins[pid]; if (c && !prior[pid]) prior[pid] = { status: c.status, waitingSince: c.waitingSince }; });
  ids.forEach(function (pid) { fin[pid] = 'waiting'; }); nids.forEach(function (pid) { fin[pid] = 'playing'; });
  undo = { id: id, court: m.court, nextId: started ? started.id : null, nextStart: started ? started.startedAt : null, prior: prior, sc: sc, at: t };
  delete ui.score[id];
  W(function () {
    var b = db.batch();
    var upd = { status: 'done', endedAt: t, scoreA: a, scoreB: b2, shuttles: shut };
    if (rs.sets.length === 1) upd.scoreMode = 'pts';   // เกมเดียวเก็บเป็นแต้ม · เกมเก่าไม่มีฟิลด์นี้ = สกอร์นับเกม
    else if (rs.sets.length) { upd.scoreMode = 'sets'; upd.sets = rs.sets; }   // หลายเซต: sets = [{a, b}, ...]
    b.update(db.doc('matches/' + id), upd);
    if (started) b.update(db.doc('matches/' + started.id), { status: 'playing', startedAt: t });
    Object.keys(fin).forEach(function (pid) { if (S.checkins[pid]) b.update(db.doc('checkins/' + pid), fin[pid] === 'waiting' ? { status: 'waiting', waitingSince: t } : { status: 'playing' }); });
    return b.commit();
  });
  toast(started ? 'จบเกมสนาม ' + m.court + ' แล้ว เริ่มคิวถัดไปลงสนามแล้ว' : (why ? 'จบเกมแล้ว แต่เริ่มคิวถัดไปไม่ได้: ' + why : 'จบเกมสนาม ' + m.court + ' แล้ว' + (next ? ' · ยังมีคิวถัดไป' : '')), { label: 'ย้อนกลับ', act: 'undo-end', ms: 6000 });
}
// ย้อนการจบเกม: เกมกลับเป็น playing, คิวที่เพิ่งเริ่มกลับเป็น queued, ผู้เล่นกลับสถานะ/เวลารอเดิม (แมตช์ไม่ถูกลบ rules จึงเข้ากันได้)
function undoEnd() {
  hideToast(); var u = undo; undo = null;
  if (!u || !need()) return;
  var m = S.matches[u.id], nm = u.nextId && S.matches[u.nextId];
  if (Date.now() - u.at > 20000 || !m || m.status !== 'done') { toast('ย้อนกลับไม่ได้ เกมนี้ถูกเปลี่ยนไปแล้ว'); return; }
  if (u.nextId ? (!nm || nm.status !== 'playing') : !!courtMatch(u.court)) { toast('ย้อนกลับไม่ได้ สนาม ' + u.court + ' เริ่มเกมใหม่แล้ว'); return; }
  W(function () {
    var b = db.batch();
    b.update(db.doc('matches/' + u.id), { status: 'playing', endedAt: null, scoreA: null, scoreB: null, scoreMode: firebase.firestore.FieldValue.delete(), sets: firebase.firestore.FieldValue.delete(), shuttles: firebase.firestore.FieldValue.delete() });
    if (u.nextId) b.update(db.doc('matches/' + u.nextId), { status: 'queued', startedAt: u.nextStart == null ? Date.now() : u.nextStart });
    Object.keys(u.prior).forEach(function (pid) { if (!S.checkins[pid]) return; var p = u.prior[pid], patch = { status: p.status }; if (p.waitingSince != null) patch.waitingSince = p.waitingSince; b.update(db.doc('checkins/' + pid), patch); });
    return b.commit();
  }).then(function (ok) { if (ok) { ui.score[u.id] = u.sc; toast('ย้อนกลับแล้ว เกมกลับมากำลังเล่น'); sched(); } });
}
// ยกเลิกเกม = เปลี่ยนสถานะเป็น cancelled (ไม่ลบเอกสาร ประวัติเก็บถาวร)
function cancelMatch(id) {
  if (!need()) return;
  var m = S.matches[id]; if (!m) return;
  W(function () {
    var b = db.batch();
    b.update(db.doc('matches/' + id), { status: 'cancelled', endedAt: Date.now() });
    m.teamA.concat(m.teamB).forEach(function (pid) { if (S.checkins[pid]) b.update(db.doc('checkins/' + pid), { status: 'waiting' }); });
    return b.commit();
  });
}
function setStatus(id, st) {
  if (!need()) return;
  var patch = { status: st }; if (st === 'waiting') patch.waitingSince = Date.now();
  W(function () { return db.doc('checkins/' + id).update(patch); });
}
function checkIn(id) {
  if (!need()) return; var t = Date.now();
  W(function () { return db.doc('checkins/' + id).set({ id: id, status: 'waiting', since: t, waitingSince: t, paid: false, day: todayKey() }); });
}
function cfgSet(k, v) {
  if (!need()) return;
  var next = Object.assign({}, cfg(), S.config || {}); next[k] = v; if (!next.day) next.day = todayKey();
  W(function () { return db.doc('config/main').set(next); });
}
function readPhoto(file) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var s = Math.min(img.width, img.height), c = document.createElement('canvas');
        c.width = c.height = 200;
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 200, 200);
        res(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = rej; img.src = fr.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}


/* ---------- คิวเกมถัดไป (status = queued, มี court + order) ---------- */
function newQd(n) { return { id: null, court: n, A: ['', ''], B: ['', ''] }; }
function qdIds(q) { return q.A.concat(q.B); }
// คนที่อยู่ในคิวอื่นหรือกำลังเล่นอยู่ (ไม่นับเกมที่กำลังแก้) เพื่อเตือน ไม่ห้าม
function qConflicts(q) {
  var out = [];
  qdIds(q).forEach(function (id) {
    if (!id) return;
    var other = Object.values(S.matches).find(function (m) { return isQ(m) && m.day === cfg().day && m.id !== q.id && (m.teamA.includes(id) || m.teamB.includes(id)); });
    if (other) out.push(pname(id) + ' (อยู่ในคิวสนาม ' + other.court + ')');
    else if (matchOf(id)) out.push(pname(id) + ' (กำลังเล่นสนาม ' + matchOf(id).court + ')');
  });
  return out;
}
function qNotReady(m) { return m.teamA.concat(m.teamB).filter(function (id) { var c = S.checkins[id]; return !S.players[id] || !c || c.status === 'rest' || c.status === 'done'; }); }
function saveQd() {
  var q = ui.qd; if (!q || !need()) return;
  var ids = qdIds(q);
  if (new Set(ids).size !== 4 || ids.some(function (x) { return !x; })) { toast('เลือกผู้เล่นให้ครบ 4 คน ไม่ซ้ำกัน'); return; }
  var old = q.id ? S.matches[q.id] : null, t = Date.now();
  ui.qd = null;
  if (q.rq) W(function () { return db.doc('requests/' + q.rq).delete(); });
  W(function () {
    if (old) {
      var patch = { teamA: q.A, teamB: q.B };
      if (old.court !== q.court) { patch.court = q.court; patch.order = t; }
      return db.doc('matches/' + old.id).update(patch);
    }
    var id = 'm' + t.toString(36) + Math.random().toString(36).slice(2, 5);
    return db.doc('matches/' + id).set({ id: id, day: cfg().day, court: q.court, order: t, status: 'queued', teamA: q.A, teamB: q.B, createdAt: t, startedAt: t, endedAt: null, scoreA: null, scoreB: null });
  });
}
function moveQueue(id, dir) {
  if (!need()) return;
  var m = S.matches[id]; if (!m) return;
  var list = queuedFor(m.court), i = list.indexOf(m), o = list[i + dir]; if (!o) return;
  var a = m.order || 0, b = o.order || 0; if (a === b) b = a + dir;
  W(function () { var bt = db.batch(); bt.update(db.doc('matches/' + m.id), { order: b }); bt.update(db.doc('matches/' + o.id), { order: a }); return bt.commit(); });
}
// เอาคิวออก = cancelled (rules ห้ามลบเอกสารแมตช์)
function removeQueue(id) { if (need()) W(function () { return db.doc('matches/' + id).update({ status: 'cancelled', endedAt: Date.now() }); }); }
function startQueued(id) {
  if (!need()) return;
  var m = S.matches[id]; if (!m || !isQ(m)) return;
  if (courtMatch(m.court)) { toast('สนาม ' + m.court + ' ยังมีเกมอยู่ กดจบเกมก่อน'); return; }
  var ids = m.teamA.concat(m.teamB), busy = ids.filter(function (x) { return matchOf(x); }).map(pname), bad = qNotReady(m).map(pname);
  if (busy.length) { toast('เริ่มไม่ได้ ' + busy.join(', ') + ' ยังเล่นอยู่อีกสนาม'); return; }
  if (bad.length) { toast('เริ่มไม่ได้ ' + bad.join(', ') + ' ยังไม่เช็กอินหรือกำลังพัก แก้คิวนี้ก่อน'); return; }
  W(function () {
    var b = db.batch();
    b.update(db.doc('matches/' + id), { status: 'playing', startedAt: Date.now() });
    ids.forEach(function (pid) { if (S.checkins[pid]) b.update(db.doc('checkins/' + pid), { status: 'playing' }); });
    return b.commit();
  });
}

/* ---------- การเงินผู้จัด (finance/{วัน} เฉพาะ admin) ---------- */
function finRows() { return Object.values(S.finance).sort(function (a, b) { return a.day < b.day ? 1 : -1; }); }
function finCalc(day) {
  var d = S.finance[day] || {}, ms = dayMatches().filter(function (m) { return m.status === 'done'; }), sh = 0, rev = 0, col = 0;
  // เกมที่จบโดยไม่มีค่า shuttles (เกมเก่าก่อนมีช่องนี้) นับเป็น 1 ลูกต่อเกม
  ms.forEach(function (m) { sh += m.shuttles == null ? 1 : m.shuttles; });
  Object.keys(S.checkins).forEach(function (id) { if (!S.players[id]) return; var t = bill(id).total; rev += t; if (S.checkins[id].paid) col += t; });
  var last = finRows().find(function (r) { return r.day !== day && r.tubeCost != null; });
  var courtCost = +d.courtCost || 0, tubeCost = d.tubeCost != null ? +d.tubeCost : (last ? +last.tubeCost : 0), per = tubeCost / 12;
  return { day: day, doneGames: ms.length, players: Object.keys(S.checkins).filter(function (id) { return S.players[id]; }).length, shuttles: sh, revenue: rev, collected: col, courtCost: courtCost, tubeCost: tubeCost, perShuttle: per, shuttleCost: sh * per, profit: rev - courtCost - sh * per, tubeFromLast: d.tubeCost == null && !!last };
}
function tubesText(n) { var t = Math.floor(n / 12), r = n % 12; return (t ? t + ' หลอด' : '') + (t && r ? ' ' : '') + (r || !t ? r + ' ลูก' : ''); }
var r2 = function (n) { return Math.round(n * 100) / 100; };
function finSnap(f) { return { day: f.day, courtCost: f.courtCost, tubeCost: f.tubeCost, revenue: f.revenue, collected: f.collected, shuttles: f.shuttles, games: f.doneGames, players: f.players, profit: r2(f.profit), updatedAt: Date.now() }; }
// แก้ยอดวันที่ปิดไปแล้ว: หักคนที่ไม่ได้มาแต่ถูกคิดค่าสนาม (เก็บยอดเดิมไว้ใน rev0/players0)
function fixNoShow(day, dv) {
  if (!need()) return;
  var r = S.finance[day]; if (!r) return;
  var rev0 = r.rev0 != null ? +r.rev0 : +r.revenue || 0, pl0 = r.players0 != null ? +r.players0 : +r.players || 0, fee = r.noShowFee != null ? +r.noShowFee : cfg().courtFee;
  var ns = Math.max(0, Math.min(pl0, (+r.noShow || 0) + dv)), rev = rev0 - ns * fee;
  var sc = (+r.shuttles || 0) * (+r.tubeCost || 0) / 12;
  W(function () { return db.doc('finance/' + day).set({ rev0: rev0, players0: pl0, noShowFee: fee, noShow: ns, revenue: rev, players: pl0 - ns, profit: r2(rev - (+r.courtCost || 0) - sc), updatedAt: Date.now() }, { merge: true }); });
}
function fixBox(r) {
  var ns = +r.noShow || 0, fee = r.noShowFee != null ? +r.noShowFee : cfg().courtFee;
  return '<div class="fixbox" data-key="fx' + r.day + '"><div class="lines"><div><span>รายได้</span><span>' + money(r2(+r.revenue || 0)) + ' บาท</span></div><div><span>ผู้เล่น</span><span>' + (+r.players || 0) + ' คน</span></div></div>' +
    '<div class="nsrow"><span>คนไม่ได้มาแต่ถูกคิดเงิน</span><span class="step"><button class="btn sm" data-act="fh-ns" data-d="' + r.day + '" data-v="-1" aria-label="ลด"' + (ns ? '' : ' disabled') + '>−</button><b>' + ns + '</b><button class="btn sm" data-act="fh-ns" data-d="' + r.day + '" data-v="1" aria-label="เพิ่ม">+</button></span></div>' +
    (ns ? '<p class="hint">หักแล้ว ' + ns + ' × ' + money(fee) + ' = ' + money(ns * fee) + ' บาท</p>' : '') + '</div>';
}
function finSave(k, v) {
  if (!need()) return;
  var f = finCalc(cfg().day); f[k] = v;
  f.perShuttle = f.tubeCost / 12; f.shuttleCost = f.shuttles * f.perShuttle; f.profit = f.revenue - f.courtCost - f.shuttleCost;
  W(function () { return db.doc('finance/' + f.day).set(finSnap(f), { merge: true }); });
}

/* ---------- ตัวเลือกผู้เล่น (แทน <select>: มีรูป ชื่อเล่น/ชื่อจริง ระดับมือ และช่องค้นหา) ---------- */
// แถวผู้เล่นแบบมีรูป: ใช้ในตัวเลือกผู้เล่นและรายการลงชื่อแทน · แยกคนชื่อซ้ำด้วย รูป + ชื่อจริง + ระดับมือ + สถานะ
function pkRow(id, tag, act, attrs, tail, cur) {
  var p = S.players[id], rn = realName(id), sub = [rn, tag].filter(Boolean).map(esc).join(' · ');
  return '<button type="button" class="pkrow' + (cur ? ' cur' : '') + '" data-act="' + act + '" data-id="' + id + '" ' + (attrs || '') + ' data-key="pk' + act + (attrs || '').replace(/\W/g, '') + id + '">' + avatar(id, 46) +
    '<span class="pkn"><b>' + esc(pname(id)) + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + lvChip(p.level) + (tail || '') + '</button>';
}
function qdCands(q) {
  var ids = qdIds(q);
  return Object.keys(S.checkins).filter(function (id) { return S.players[id] && (['waiting', 'queued', 'playing'].indexOf(statusOf(id)) >= 0 || ids.indexOf(id) >= 0); });
}
function qdTag(q, id) { var qi = qInfo(id), mm = matchOf(id); if (qi && qi.m.id !== q.id) return 'คิวสนาม ' + qi.court; if (mm) return 'กำลังเล่นสนาม ' + mm.court; return ''; }
function pkCands(pk) {
  if (pk.ctx === 'draft') {
    var d = ui.drafts[pk.n], used = draftIds(pk.n), cur = d ? d[pk.t][pk.i] : '';
    return { ids: waitList().filter(function (x) { return !used.has(x); }), cur: cur, none: '', tag: function (x) { return d && x !== cur && d.A.concat(d.B).indexOf(x) >= 0 ? 'อยู่ในเกมนี้แล้ว · เลือกเพื่อสลับที่' : ''; } };
  }
  if (pk.ctx === 'qd') {
    var q = ui.qd || newQd(1), cq = q[pk.t][pk.i];
    return { ids: qdCands(q), cur: cq, none: 'ยังไม่เลือก (ล้างช่องนี้)', tag: function (x) { return x !== cq && qdIds(q).indexOf(x) >= 0 ? 'อยู่ในคิวนี้แล้ว · เลือกเพื่อสลับที่' : qdTag(q, x); } };
  }
  return { ids: Object.keys(S.players).filter(function (x) { return x !== pk.id; }), cur: ptn(pk.id) || '', none: 'ไม่มีคู่ประจำ', tag: function () { return ''; } };
}
function pkTitle(pk) {
  if (pk.ctx === 'partner') return 'คู่ประจำของ ' + esc(pname(pk.id));
  return 'เลือกผู้เล่น · ทีม' + (pk.t === 'A' ? 'บน' : 'ล่าง') + ' คนที่ ' + (pk.i + 1);
}
function pkHtml() {
  var pk = ui.pk, c = pkCands(pk), q = pk.q || '';
  var ids = c.ids.filter(function (x) { return S.players[x] && hasQ(x, q); }).sort(byName);
  var rows = ids.map(function (x) { return pkRow(x, c.tag(x), 'pk-pick', '', x === c.cur ? '<span class="pkgo ok">เลือกอยู่</span>' : '', x === c.cur); }).join('');
  var none = c.none && !q ? '<button type="button" class="pkrow none" data-act="pk-pick" data-id="" data-key="pknone"><span class="pkn"><b>' + esc(c.none) + '</b></span></button>' : '';
  return '<div class="grab"></div><div class="sh-head"><h2>' + pkTitle(pk) + '</h2><button class="btn sm ghost" data-act="pk-close">ปิด</button></div><div class="sh-body">' +
    sBox('pk-q', 'pkq', q, 'ค้นหาชื่อ หรือชื่อเล่น') +
    '<div class="pklist tall">' + none + (rows || '<p class="empty">' + (c.ids.length ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีผู้เล่นให้เลือก') + '</p>') + '</div></div>';
}
function setDraftSlot(n, t, i, val) {
  var dr = ui.drafts[n]; if (!dr || !val) return; var old = dr[t][i];
  ['A', 'B'].forEach(function (tm) { [0, 1].forEach(function (ix) { if (dr[tm][ix] === val) dr[tm][ix] = old; }); });
  dr[t][i] = val;
}
function setQdSlot(t, i, val) {
  var q = ui.qd; if (!q) return; var old = q[t][i];
  if (val) ['A', 'B'].forEach(function (tm) { [0, 1].forEach(function (ix) { if (q[tm][ix] === val) q[tm][ix] = old; }); });
  q[t][i] = val;
}
function setPartner(me3, to) {
  if (!need()) return;
  to = to || null; var old1 = ptn(me3), old2 = to ? ptn(to) : null;
  W(function () {
    var b = db.batch();
    if (old1 && old1 !== to) b.update(db.doc('players/' + old1), { partner: null });
    if (old2 && old2 !== me3) b.update(db.doc('players/' + old2), { partner: null });
    b.update(db.doc('players/' + me3), { partner: to });
    if (to) b.update(db.doc('players/' + to), { partner: me3 });
    return b.commit();
  });
  toast(to ? 'ตั้งคู่ประจำแล้ว ระบบจะจับคู่นี้อยู่ทีมเดียวกัน' : 'ยกเลิกคู่ประจำแล้ว');
}
function pkApply(val) {
  var pk = ui.pk; if (!pk) return; ui.pk = null;
  if (pk.ctx === 'draft') setDraftSlot(pk.n, pk.t, pk.i, val);
  else if (pk.ctx === 'qd') setQdSlot(pk.t, pk.i, val);
  else if (pk.ctx === 'partner') setPartner(pk.id, val);
  render();
}
// ปุ่มช่องผู้เล่น (รูป + ชื่อ + ระดับมือ) กดแล้วเปิดตัวเลือกผู้เล่น
function slotBtn(ctx, id, size, data) {
  var p = S.players[id];
  return '<button type="button" class="slotbtn" data-act="pk-open" data-ctx="' + ctx + '" ' + data + ' aria-haspopup="dialog" aria-label="' + (p ? 'เปลี่ยนผู้เล่น ตอนนี้คือ ' + esc(pname(id)) : 'เลือกผู้เล่น') + '">' +
    avatar(id, size) + (p ? '<b>' + esc(pname(id)) + '</b>' + (realName(id) ? '<small>' + esc(realName(id)) + '</small>' : '') + lvChip(p.level) : '<b class="ph">เลือกผู้เล่น</b>') + '<i class="chg">' + (p ? 'เปลี่ยน' : '') + '</i></button>';
}

/* ---------- ลงชื่อมาตี ---------- */
function minSuDay() { var t = todayKey(), d = cfg().day; return d < t ? d : t; }
function signupsOf(day) { return Object.values(S.signups).filter(function (x) { return x.day === day && S.players[x.pid]; }).sort(function (a, b) { return (a.at || 0) - (b.at || 0); }); }
function openDays() { var t = todayKey(); return Object.values(S.signupDays).filter(function (d) { return d.open && d.date >= t; }).map(function (d) { return d.date; }).sort(); }
var SU_TIMES = ['20.00', '20.30'];
function tmChip(x) { return x && x.time ? '<span class="tchip">' + esc(x.time) + '</span>' : ''; }
function suCounts(list) { var c = {}; list.forEach(function (x) { if (x.time) c[x.time] = (c[x.time] || 0) + 1; }); return SU_TIMES.filter(function (k) { return c[k]; }).map(function (k) { return k + ' · ' + c[k] + ' คน'; }).join('  '); }
// รายชื่อคนลงชื่อของวันหนึ่ง (หน้าแรกผู้เล่น): ชื่อ + เวลามา
function suNames(day, title) {
  var list = signupsOf(day); if (!list.length) return '';
  return '<section class="sec"><h2>' + title + ' <span class="cnt">' + list.length + ' คน</span></h2><ol class="nlist">' + list.map(function (x, i) { return '<li data-key="sn' + day + x.pid + '"><span class="ni">' + (i + 1) + '</span>' + avatar(x.pid, 34) + '<b>' + esc(pname(x.pid)) + '</b>' + tmChip(x) + (x.precheckedAt ? '<span class="pill">ยืนยันล่วงหน้า</span>' : '') + '</li>'; }).join('') + '</ol></section>';
}
function mySignedUp(day) { var me = myRef(); return me && S.signups[day + '_' + me.id]; }
function fmtDay(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' }); }
// เช็กอินหลายคนพร้อมกัน: เวลารอห่างกันคนละ 1 ms ตามลำดับรายชื่อ (ลำดับส่งชื่อ) คิวรอจึงเรียงตามคนส่งชื่อก่อน
function checkInMany(ids) {
  if (!need()) return;
  var t = Date.now(), todo = ids.filter(function (id) { return !S.checkins[id] && S.players[id]; });
  if (!todo.length) { toast('ทุกคนที่ลงชื่อเช็กอินแล้ว'); return; }
  W(function () { var b = db.batch(); todo.forEach(function (id, i) { b.set(db.doc('checkins/' + id), { id: id, status: 'waiting', since: t + i, waitingSince: t + i, paid: false, day: todayKey() }); }); return b.commit(); });
}

/* ---------- ข้อมูลหน้าแรก (config/club แยกจาก config/main เพราะมีรูป QR) ---------- */
function club() { return Object.assign({}, CLUB, S.club || {}); }
function clubSet(k, v) {
  if (!need()) return;
  var o = {}; o[k] = v; S.club = Object.assign({}, S.club || {}, o);
  W(function () { return db.doc('config/club').set(o, { merge: true }); });
}
// รูป QR: ย่อให้ไม่เกิน ~200KB (เก็บเป็น data URL ใน Firestore เพราะยังไม่ได้ตั้ง Storage)
function readQr(file) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var sc = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas'), g;
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        var out = c.toDataURL('image/png');
        if (out.length > 270000) out = c.toDataURL('image/jpeg', 0.85);
        if (out.length > 270000) rej(new Error('big')); else res(out);
      };
      img.onerror = rej; img.src = fr.result;
    };
    fr.onerror = rej; fr.readAsDataURL(file);
  });
}

/* ---------- views ---------- */
function team(ids, size, win) {
  return '<div class="team' + (win ? ' win' : '') + '">' + ids.map(function (id) {
    return '<div class="pl">' + avatar(id, size) + '<b>' + esc(pname(id)) + '</b>' + (S.players[id] ? lvChip(S.players[id].level) : '') + '</div>';
  }).join('') + '</div>';
}
function draftBody(n, d) {
  var c = cfg();
  var slot = function (t, i) { return '<div class="slot">' + slotBtn('draft', d[t][i], 52, 'data-n="' + n + '" data-t="' + t + '" data-i="' + i + '"') + '</div>'; };
  var L = function (id) { return lvIdx(S.players[id].level); };
  var ls = d.A.concat(d.B).map(L), spread = Math.max.apply(null, ls) - Math.min.apply(null, ls);
  var sa = L(d.A[0]) + L(d.A[1]), sb = L(d.B[0]) + L(d.B[1]);
  return '<div class="draft"><div class="dcols"><div>' + slot('A', 0) + slot('A', 1) + '</div><span class="vs">VS</span><div>' + slot('B', 0) + slot('B', 1) + '</div></div>' +
    '<p class="hint' + (spread > c.maxGap ? ' bad' : '') + '">' + (spread > c.maxGap ? 'ต่างมือ ' + spread + ' ขั้น เกินเกณฑ์ ' + c.maxGap : 'มือใกล้กัน') + ' · ผลรวมระดับ ' + sa + ' : ' + sb + '</p>' +
    '<div class="row"><button class="btn primary" data-act="send" data-n="' + n + '">ส่งลงสนาม</button><button class="btn sm" data-act="reroll" data-n="' + n + '">สุ่มใหม่</button><button class="btn sm ghost" data-act="draft-cancel" data-n="' + n + '">ยกเลิก</button></div></div>';
}

/* ---------- คิวถัดไปบนการ์ดสนาม ---------- */
function namesOf(ids) { return ids.map(function (x) { return esc(pname(x)); }).join(' + '); }
function queueBlock(n, edit) {
  var qs = queuedFor(n);
  if (!qs.length && !edit) return '';
  var rows = qs.map(function (m, i) {
    var bad = edit ? qNotReady(m) : [];
    return '<li class="qm" data-key="qm' + m.id + '"><span class="qn">' + (i + 1) + '</span><div class="qt">' + (i === 0 ? '<span class="pill" data-s="queued">เกมถัดไป</span>' : '') +
      '<b>' + namesOf(m.teamA) + '</b><i>vs</i><b>' + namesOf(m.teamB) + '</b>' +
      (bad.length ? '<small class="bad">' + esc(bad.map(pname).join(', ')) + ' ยังไม่พร้อม (ไม่ได้เช็กอินหรือพักอยู่)</small>' : '') + '</div>' +
      (edit ? '<div class="qa"><button class="btn ghost ico" data-act="qup" data-m="' + m.id + '" aria-label="เลื่อนคิวขึ้น"' + (i ? '' : ' disabled') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button><button class="btn ghost ico" data-act="qdown" data-m="' + m.id + '" aria-label="เลื่อนคิวลง"' + (i < qs.length - 1 ? '' : ' disabled') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<button class="btn" data-act="qmenu" data-m="' + m.id + '" aria-haspopup="dialog">จัดการ</button></div>' : '') + '</li>';
  }).join('');
  return '<div class="qblk" data-key="qb' + n + '"><p class="qh">คิวถัดไป <span class="cnt">' + (qs.length ? qs.length + ' เกม' : 'ยังไม่มี') + '</span>' +
    '</p>' +
    (qs.length ? '<ol class="qml">' + rows + '</ol>' : '') +
'</div>';
}
function lastBlock(n) {
  var m = lastDone(n); if (!m) return '';
  var has = m.scoreA != null && m.scoreB != null;
  return '<p class="lastg" data-key="lg' + n + '"><span class="pill" data-s="done">จบเกม</span> ล่าสุด ' + namesOf(m.teamA) + ' ' + (has ? m.scoreA + ' – ' + m.scoreB + (m.scoreMode === 'sets' && m.sets ? ' (' + setsTxt(m.sets, ', ') + ')' : m.scoreMode === 'pts' ? '' : ' (เกม)') : 'vs') + ' ' + namesOf(m.teamB) + '</p>';
}

/* ---------- เช็กอินจากรายชื่อลงชื่อ (หน้าสนามของผู้จัด) ---------- */
function signCheckin() {
  var day = todayKey(), list = signupsOf(day);
  var go = '<a class="btn sm" href="#home">ลงชื่อแทน</a>';
  if (!list.length) return '<section class="sec"><h2>ลงชื่อมาตีวันนี้ <span class="cnt">ยังไม่มีคนลงชื่อ</span>' + go + '</h2></section>';
  var todo = list.filter(function (x) { return !S.checkins[x.pid]; });
  return '<section class="sec"><h2>ลงชื่อมาตีวันนี้ <span class="cnt">' + list.length + ' คน · ยังไม่เช็กอิน ' + todo.length + (suCounts(list) ? ' · ' + suCounts(list) : '') + '</span>' + go +
    (todo.length ? '<button class="btn primary sm" data-act="checkin-su">เช็กอินทั้งหมดที่ลงชื่อ</button>' : '') + '</h2><div class="chips">' +
    list.map(function (x, i) { var id = x.pid; return '<span class="chip" data-key="su' + id + '"><span class="suno">' + (i + 1) + '</span>' + avatar(id, 30) + esc(pname(id)) + lvChip(S.players[id].level) + tmChip(x) + (S.checkins[id] ? '<span class="pill" data-s="in">เช็กอินแล้ว</span>' : '<button class="btn sm" data-act="checkin" data-id="' + id + '">เช็กอิน</button>') + '</span>'; }).join('') + '</div></section>';
}

/* ---------- หน้าแรกของก๊วน ---------- */
var safeUrl = function (u) { return /^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : ''; };
var safeImg = function (u) { u = String(u || '').trim(); return /^https:\/\//i.test(u) || /^data:image\//i.test(u) || /^[\w-]+\.(png|jpe?g|webp)$/i.test(u) ? u : ''; };
function namesShort(m) { return m.teamA.map(function (x) { return esc(pname(x)); }).join(' + ') + ' vs ' + m.teamB.map(function (x) { return esc(pname(x)); }).join(' + '); }
function skelCourts() { var h = '', n = cfg().courts; for (var i = 0; i < n; i++) h += '<div class="skel"></div>'; return '<section class="sec" aria-busy="true"><div class="courts">' + h + '</div></section>'; }
// สรุปสนามตอนนี้ (หน้าแรกวันตี): สนามละหนึ่งบรรทัด แตะไปหน้าสนาม
function liveSummary() {
  var c = cfg(), out = '', wn = 0, n;
  if (isLoading()) return '<section class="sec" aria-busy="true"><div class="cmini"><div class="skel sm"></div><div class="skel sm"></div></div></section>';
  Object.keys(S.checkins).forEach(function (id) { if (S.players[id]) { var st = statusOf(id); if (st === 'waiting' || st === 'queued') wn++; } });
  for (n = 1; n <= c.courts; n++) {
    var m = courtMatch(n), q = queuedFor(n).length;
    out += '<a class="cm" href="#live" data-key="cm' + n + '" data-s="' + (m ? 'playing' : 'idle') + '"><span class="cn">' + n + '</span><div class="cm-t"><b>' + (m ? 'กำลังเล่น' : 'ว่าง') + '</b><small>' + (m ? namesShort(m) : q ? 'มีคิวถัดไป ' + q + ' เกม' : 'พร้อมลงสนาม') + '</small></div>' + (m ? '<span class="tm" data-since="' + m.startedAt + '" data-kind="play"></span>' : '') + '</a>';
  }
  return '<section class="sec"><h2>สนามตอนนี้ <span class="cnt">รอเล่น ' + wn + ' คน</span></h2><div class="cmini">' + out + '</div><a class="btn block homecta" href="#live">ดูสนามทั้งหมด</a></section>';
}
// ไอคอนเส้นชุดเดียวกับแถบเมนู ใช้ในแถบข้อมูลก๊วน
var FICON = {
  'วันที่ตี': '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  'เวลา': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  'สถานที่': '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/>',
  'ระดับมือ': '<path d="M4 19h4v-5H4zM10 19h4V9h-4zM16 19h4V5h-4z"/>',
  'ค่าใช้จ่าย': '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v5M17.5 9.5v5"/>'
};
// ป้ายสถานะบนสุดของหน้าแรก: วันนี้กำลังเล่นอยู่ไหม หรือรอบถัดไปวันไหน
function homeStatus(playDay, nx) {
  if (playDay) {
    var on = 0, c = cfg(); for (var n = 1; n <= c.courts; n++) if (courtMatch(n)) on++;
    return '<a class="hstat live" href="#live"><i aria-hidden="true"></i>' + (on ? 'วันนี้มีก๊วน · กำลังเล่น ' + on + ' สนาม' : 'วันนี้มีก๊วน') + '</a>';
  }
  return nx ? '<a class="hstat" href="#signup">รอบถัดไป ' + esc(fmtDay(nx)) + '</a>' : '';
}
// หน้าแรกของผู้เล่น (วันที่ไม่มีก๊วน): โปสเตอร์แนวตั้งเต็มจอ ไม่มีแถบบน/เมนูล่าง เมนูเป็นตัวหนังสือท้ายโปสเตอร์
function isPoster(r) { return r === 'home' && !S.canEdit && !isPlayDay(); }
function viewPoster() {
  var c = club(), qr = safeImg(c.qrUrl), ln = safeUrl(c.lineUrl);
  var venue = c.venue ? (safeUrl(c.mapUrl) ? '<a href="' + esc(safeUrl(c.mapUrl)) + '" target="_blank" rel="noopener">' + esc(c.venue) + '</a>' : esc(c.venue)) : '';
  var when = (c.playDay ? '<span>' + esc(c.playDay) + '</span> ' : '') + (c.playTime ? '<span>เวลา ' + esc(c.playTime) + '</span>' : '');
  var info = [c.tagline, c.priceLine].filter(Boolean).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
  if (!info) info = '<span>อยากมาตี สแกน QR เข้ากลุ่มไลน์</span><span>แล้วแจ้งชื่อกับผู้จัดได้เลย</span>';
  var q = qr ? (ln ? '<a class="pqr" href="' + esc(ln) + '" target="_blank" rel="noopener">' : '<div class="pqr">') + '<span class="qr"><img src="' + esc(qr) + '" alt="QR code เข้ากลุ่มไลน์"></span><small>สแกนเข้ากลุ่มไลน์</small>' + (ln ? '</a>' : '</div>') : '';
  var nav = [['home', 'หน้าแรก'], ['live', 'สนาม'], ['history', 'ผลแข่ง'], ['me', 'ฉัน']].map(function (t) { return '<a href="#' + t[0] + '"' + (t[0] === 'home' ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('');
  return '<section class="poster" data-key="poster"><h1 class="sr">' + esc(c.name) + '</h1>' +
    '<div class="ptop"><img class="plogo" src="' + IMG.logo + '" alt="' + esc(c.name) + '"></div>' +
    '<div class="pmid">' + (when ? '<p class="pwhen">' + when + (venue ? '<br><span>' + venue + '</span>' : '') + '</p>' : '') + (c.levelNote ? '<p class="plvl">' + esc(c.levelNote) + '</p>' : '') + '</div>' +
    '<div class="pbot' + (q ? '' : ' noqr') + '"><p class="pinfo">' + info + '</p>' + q + '</div>' +
    '<nav class="pnav" aria-label="เมนู">' + nav + '</nav><a class="padmin" href="#login">สำหรับผู้จัด</a></section>';
}
function viewHome() {
  var c = club(), facts = [], playDay = isPlayDay(), nx = openDays().filter(function (d) { return !playDay || d > todayKey(); })[0];
  var venue = c.venue ? (safeUrl(c.mapUrl) ? '<a href="' + esc(safeUrl(c.mapUrl)) + '" target="_blank" rel="noopener">' + esc(c.venue) + '</a>' : esc(c.venue)) : '';
  [['วันที่ตี', esc(c.playDay)], ['เวลา', esc(c.playTime)], ['สถานที่', venue], ['ระดับมือ', esc(c.levelNote)], ['ค่าใช้จ่าย', esc(c.priceLine)]].forEach(function (f) { if (f[1]) facts.push(f); });
  var qr = safeImg(c.qrUrl), ln = safeUrl(c.lineUrl);

  var acts = ln ? '<div class="hacts"><a class="btn primary" href="' + esc(ln) + '" target="_blank" rel="noopener">เข้ากลุ่มไลน์</a></div>' : '';
  // วันเวลาตีขึ้นเด่นใต้ชื่อก๊วน แถบข้อมูลด้านล่างจึงไม่ซ้ำสองอย่างนี้
  var when = !playDay && (c.playDay || c.playTime) ? '<p class="when">' + (c.playDay ? '<b>' + esc(c.playDay) + '</b>' : '') + (c.playTime ? '<span>' + esc(c.playTime) + '</span>' : '') + '</p>' : '';
  var lvl = !playDay && c.levelNote ? '<p class="lvl"><svg viewBox="0 0 24 24" aria-hidden="true">' + FICON['ระดับมือ'] + '</svg>' + esc(c.levelNote) + '</p>' : '';
  // วันเวลา + ระดับมือชิดซ้าย QR กลุ่มไลน์อยู่ขวา
  var hqr = !playDay && qr ? (ln ? '<a class="hqr" href="' + esc(ln) + '" target="_blank" rel="noopener">' : '<div class="hqr">') + '<span class="qr"><img src="' + esc(qr) + '" alt="QR code เข้ากลุ่มไลน์"></span><small>สแกนเข้ากลุ่มไลน์</small>' + (ln ? '</a>' : '</div>') : '';
  var hrow = when || lvl || hqr ? '<div class="hrow' + (hqr ? ' wqr' : '') + '"><div class="hwhen">' + when + lvl + '</div>' + hqr + '</div>' : '';
  var hfacts = facts.filter(function (f) { return !(when && (f[0] === 'วันที่ตี' || f[0] === 'เวลา')) && !(lvl && f[0] === 'ระดับมือ'); });
  var hero = '<section class="khero' + (playDay ? ' compact' : ' fit') + '" data-key="hero">' +
    '<div class="hin"><img class="hlogo" src="' + IMG.logo + '" alt=""><div class="ht">' + homeStatus(playDay, nx) + '<h1>' + esc(c.name) + '</h1>' + hrow +
    (c.tagline && !playDay ? '<p class="tag">' + esc(c.tagline) + '</p>' : '') + (playDay ? '' : acts) + '</div></div>' +
    (hfacts.length && !playDay ? '<dl class="facts">' + hfacts.map(function (f) { return '<div class="fact" data-key="f' + f[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + FICON[f[0]] + '</svg><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl>' : '') + '</section>';

  var next = '';
  if (nx && !S.canEdit) {
    var n = signupsOf(nx).length, mine = mySignedUp(nx);
    next = '<section class="sec"><h2>รอบถัดไป</h2><div class="nextsu" data-key="nextsu"><a href="#signup"><b>' + esc(fmtDay(nx)) + '</b><small>' + n + ' คน' + (c.playTime ? ' · ' + esc(c.playTime) : '') + '</small></a><div class="su-act">' + suBtn(nx) + '</div></div></section>' + suNames(nx, 'รายชื่อผู้ลงชื่อเล่น');
  }
  if (S.canEdit) {   // ผู้จัด: รายชื่อลงชื่อชุดเดียวกับที่ผู้เล่นเห็น แต่มีลงชื่อแทน เอาออก เช็กอิน เพิ่ม
    var adays = openDays(); if (signupsOf(cfg().day).length && adays.indexOf(cfg().day) < 0) adays.unshift(cfg().day);
    next = '<section class="sec"><h2>ลงชื่อมาตี <span class="cnt">' + adays.length + ' วัน · ลงชื่อแทนได้ที่นี่</span></h2>' + (adays.length ? '<div class="courts">' + suCards(adays) + '</div>' : '<p class="empty">ยังไม่เปิดให้ลงชื่อ เปิดวันได้ที่ <a href="#setup">ตั้งค่า</a></p>') + '</section>';
  }
  var line = (qr || ln) && !hqr ? '<section class="line" data-key="line">' + (qr ? '<div class="qr"><img src="' + esc(qr) + '" alt="QR code เข้ากลุ่มไลน์"></div>' : '') + '<div><h2>กลุ่มไลน์ของก๊วน</h2><p>ข่าวก๊วน วันตี และประกาศจากผู้จัด' + (qr ? ' สแกน QR หรือกดปุ่ม' : '') + '</p>' + (ln ? '<a class="btn primary" href="' + esc(ln) + '" target="_blank" rel="noopener">เปิดกลุ่มไลน์</a>' : '') + '</div></section>' : '';
  var empty = !facts.length && !playDay ? '<p class="hint hempty">ผู้จัดกำลังเตรียมข้อมูลของก๊วน ระหว่างนี้ดูสถานะสนามได้จากเมนูด้านล่าง</p>' : '';
  // วันตี: หัวแบบย่อ + การ์ดของฉัน + สรุปสนามขึ้นก่อน ข้อมูลก๊วนอยู่ถัดลงมา
  var lead = playDay || S.canEdit ? meCard() + findMeCard() + (playDay && !S.canEdit ? suNames(todayKey(), 'มาเล่นวันนี้') : '') : '';
  var info = playDay && facts.length ? '<section class="sec"><h2>ข้อมูลก๊วน</h2><dl class="facts flat">' + facts.map(function (f) { return '<div class="fact" data-key="g' + f[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + FICON[f[0]] + '</svg><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl></section>' : '';
  return hero + empty + lead + next + (playDay ? '' : info + (c.note ? '<p class="pnote">' + esc(c.note) + '</p>' : '') + line);
}

/* ---------- ลงชื่อมาตี ---------- */
function suNote() {
  if (S.canEdit) return '<div class="card"><p style="margin:0">คุณคือผู้จัด ลงชื่อแทนผู้เล่นได้ในแต่ละวันด้านล่าง · เปิด/ปิดวันที่ให้ลงชื่อได้ที่ <a href="#setup">ตั้งค่า</a></p></div>';
  return myRef() ? '' : '<a class="btn block" href="#me">เลือกชื่อของคุณก่อน</a>';
}
// ผู้จัดลงชื่อแทน: ค้นหาชื่อ แล้วแตะแถวเดียวลงชื่อได้เลย (เลือกเวลามาก่อนได้ ไม่เลือกก็ได้) · ใช้ร่วมกับที่ผู้เล่นลงชื่อเอง: คนที่ลงแล้วไม่โผล่ในรายการนี้
function suAddBox(day, have) {
  var q = ui.suq[day] || '', tm = ui.suT[day] || '';
  var all = Object.keys(S.players).filter(function (id) { return !have.has(id); }), ids = all.filter(function (id) { return hasQ(id, q); }).sort(byName);
  var seg = ['', '20.00', '20.30'].map(function (t) { return '<button type="button" data-act="su-t" data-d="' + day + '" data-t="' + t + '" aria-pressed="' + (tm === t) + '">' + (t || 'ไม่ระบุเวลา') + '</button>'; }).join('');
  return '<div class="suadd" data-key="suadd' + day + '"><div class="suadd-h"><b>ลงชื่อแทน <span class="cnt">ยังไม่ลงชื่อ ' + all.length + ' คน</span></b><span class="sub" role="group" aria-label="เวลามา">' + seg + '</span></div>' +
    sBox('suq-' + day, 'suq', q, 'ค้นหาชื่อ หรือชื่อเล่น', 'data-d="' + day + '"') +
    (q.trim() ? '<div class="pklist flat">' + (ids.slice(0, 6).map(function (id) { return pkRow(id, '', 'su-admin', 'data-d="' + day + '"', '<span class="pkgo">+ ลงชื่อ</span>'); }).join('') || '<p class="empty">' + (all.length ? 'ไม่พบชื่อที่ค้นหา' : 'ทุกคนลงชื่อแล้ว') + '</p>') + (ids.length > 6 ? '<p class="hint">แสดง 6 จาก ' + ids.length + ' คน พิมพ์ชื่อให้เจาะจงขึ้น</p>' : '') + '</div>' : '<p class="hint suhint">' + (all.length ? 'พิมพ์ชื่อเพื่อค้นหา แล้วแตะเพื่อลงชื่อ' : 'ทุกคนลงชื่อแล้ว') + '</p>') + '</div>';
}
// การ์ดรายชื่อลงชื่อของแต่ละวัน (ผู้เล่นเห็นรายชื่อ · ผู้จัดที่ล็อกอินเห็นเพิ่ม: ลงชื่อแทน เอาออก เช็กอิน)
function suCards(days) {
  var t = todayKey();
  return days.map(function (day) {
    var list = signupsOf(day), act = '';
    if (S.canEdit) {
      act = suAddBox(day, new Set(list.map(function (x) { return x.pid; })));
    }
    return '<article class="card sud" data-key="sud' + day + '"><div class="ch"><h3>' + (day === t ? 'วันนี้ · ' : '') + esc(fmtDay(day)) + '</h3><div class="chr"><span class="cnt">' + list.length + ' คน' + (S.canEdit && suCounts(list) ? ' · ' + suCounts(list) : '') + '</span>' + (S.canEdit ? '' : suBtn(day)) + '</div></div>' + act +
      (S.canEdit && list.length ? '<h4 class="suh">ลงชื่อแล้ว ' + list.length + ' คน</h4>' : '') +
      (list.length ? '<ul class="surow' + (S.canEdit ? ' adm' : '') + '">' + list.map(function (x, i) { var id = x.pid;
        if (S.canEdit) return '<li class="sa" data-key="s' + id + '"><span class="suno">' + (i + 1) + '</span>' + avatar(id, 36) + '<span class="sn"><b>' + esc(pname(id)) + '</b><small>' + esc(S.players[id].level) + ' · ' + (x.by === 'self' ? 'ลงเอง' : 'ผู้จัดลงให้') + (x.at ? ' ' + fmtT(x.at) : '') + (x.precheckedAt ? ' · ยืนยันล่วงหน้า' : '') + (S.checkins[id] ? ' · เช็กอินแล้ว' : '') + '</small></span>' + tmChip(x) +
          (day === t && !S.checkins[id] ? '<button class="ib ok" data-act="checkin" data-id="' + id + '" aria-label="เช็กอิน ' + esc(pname(id)) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>' : '') +
          '<button class="ib" data-act="su-del" data-d="' + day + '" data-id="' + id + '" aria-label="เอา ' + esc(pname(id)) + ' ออก"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>';
        return '<li data-key="s' + id + '">' + avatar(id, 32) + '<span class="sn"><b>' + esc(pname(id)) + '</b></span>' + tmChip(x) + (x.precheckedAt ? '<span class="pill">ยืนยันล่วงหน้า</span>' : '') + lvChip(S.players[id].level) + '</li>'; }).join('') + '</ul>' : '<p class="empty">ยังไม่มีคนลงชื่อ</p>') + '</article>';
  }).join('');
}
function viewSignup() {
  var t = todayKey(), days = openDays();
  if (S.canEdit && signupsOf(cfg().day).length && days.indexOf(cfg().day) < 0) days.unshift(cfg().day);
  var acct = suNote();
  var cards = suCards(days);
  return (acct ? '<section class="sec">' + acct + '</section>' : '') + '<section class="sec"><h2>วันที่เปิดลงชื่อ <span class="cnt">' + days.length + ' วัน</span></h2>' +
    (cards ? '<div class="courts">' + cards + '</div>' : '<p class="empty">ยังไม่เปิดให้ลงชื่อ</p>') + '</section>';
}

/* ---------- สมาชิก ---------- */
// แถบสลับมุมมองของหน้าผลแข่ง: ผลแข่ง / อันดับ / สมาชิก (สมาชิกเปิดจากที่นี่)
function histSeg(cur) {
  var b = function (k, label) { return '<button data-act="hv" data-k="' + k + '" aria-pressed="' + (cur === k) + '">' + label + '</button>'; };
  return '<div class="sub">' + b('matches', 'ผลแข่ง') + b('rank', 'อันดับ') + '<a href="#members"' + (cur === 'members' ? ' aria-current="page"' : '') + '>สมาชิก</a></div>';
}
function viewMembers() {
  var q = ui.msearch.trim().toLowerCase(), ids = Object.keys(S.players).filter(function (id) { var p = S.players[id]; return !q || (p.name + ' ' + (p.nick || '')).toLowerCase().includes(q); }).sort(byName);
  return '<section class="sec">' + histSeg('members') + '<h2>สมาชิก <span class="cnt">' + Object.keys(S.players).length + ' คน · แตะชื่อเพื่อดูหน้าของผู้เล่น</span></h2><input type="search" id="mq" data-act="msearch" placeholder="ค้นหาชื่อ" value="' + esc(ui.msearch) + '">' +
    (ids.length ? '<div class="mgrid2">' + ids.map(function (id) { return '<a class="prow" data-key="mm' + id + '" href="#me-' + id + '">' + avatar(id, 44) + '<span class="nm"><b>' + esc(pname(id)) + '</b>' + lvChip(S.players[id].level) + (realName(id) ? '<small>' + esc(realName(id)) + '</small>' : '') + '</span></a>'; }).join('') + '</div>' : '<p class="empty">' + (S.playersLoaded ? 'ไม่พบรายชื่อ' : 'กำลังโหลด…') + '</p>') + '</section>';
}

/* ---------- ต้นทุนและกำไร (admin) ---------- */
/* ---------- กราฟต้นทุนและกำไร: แท็บ วัน / เดือน / ปี (วาด SVG เอง ไม่ใช้ไลบรารี) ---------- */
var THM = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
var THWD = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสฯ', 'ศุกร์', 'เสาร์'];
// ทุกวันที่มีสรุปการเงิน + วันนี้ (คำนวณสด) เรียงจากเก่าไปใหม่
function finAll() {
  var out = {}, today = cfg().day;
  Object.values(S.finance).forEach(function (r) {
    var sc = (+r.shuttles || 0) * (+r.tubeCost || 0) / 12;
    out[r.day] = { day: r.day, revenue: +r.revenue || 0, courtCost: +r.courtCost || 0, shuttleCost: sc, profit: r.profit != null ? +r.profit : (+r.revenue || 0) - (+r.courtCost || 0) - sc, players: +r.players || 0, games: +r.games || 0, shuttles: +r.shuttles || 0, collected: +r.collected || 0 };
  });
  var f = finCalc(today);
  if (f.players || f.doneGames) out[today] = { day: today, revenue: f.revenue, courtCost: f.courtCost, shuttleCost: f.shuttleCost, profit: f.profit, players: f.players, games: f.doneGames, shuttles: f.shuttles, collected: f.collected };
  return Object.values(out).sort(function (a, b) { return a.day < b.day ? -1 : 1; });
}
function finSum(rows) {
  var s = { revenue: 0, courtCost: 0, shuttleCost: 0, profit: 0, players: 0, games: 0, days: rows.length };
  rows.forEach(function (r) { s.revenue += r.revenue; s.courtCost += r.courtCost; s.shuttleCost += r.shuttleCost; s.profit += r.profit; s.players += r.players; s.games += r.games; });
  return s;
}
var sgn = function (n) { return (n < 0 ? '−' : '') + money(r2(Math.abs(n))); };
function kpis(list) { return '<div class="kpis">' + list.map(function (k) { return '<div class="kpi' + (k[2] ? ' ' + k[2] : '') + '"><b>' + k[0] + '</b><span>' + k[1] + '</span></div>'; }).join('') + '</div>'; }
function finTabs(cur) {
  var b = function (k, l) { return '<button data-act="fv" data-k="' + k + '" aria-pressed="' + (cur === k) + '">' + l + '</button>'; };
  return '<div class="sub">' + b('day', 'วัน') + b('month', 'เดือน') + b('year', 'ปี') + '</div>';
}
function donut(a, b) {
  var t = a + b; if (!t) return '';
  var R = 42, C = 2 * Math.PI * R, pa = a / t;
  return '<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="สัดส่วนต้นทุน"><circle class="d-bg" cx="60" cy="60" r="' + R + '"/><circle class="d-a" cx="60" cy="60" r="' + R + '" stroke-dasharray="' + (C * pa) + ' ' + C + '" transform="rotate(-90 60 60)"/><circle class="d-b" cx="60" cy="60" r="' + R + '" stroke-dasharray="' + (C * (1 - pa)) + ' ' + C + '" stroke-dashoffset="' + (-C * pa) + '" transform="rotate(-90 60 60)"/></svg>' +
    '<div><p><i class="lg ca"></i>ค่าสนาม <b>' + Math.round(pa * 100) + '%</b> <small>' + money(Math.round(a)) + ' บาท</small></p><p><i class="lg cb"></i>ค่าลูก <b>' + Math.round((1 - pa) * 100) + '%</b> <small>' + money(Math.round(b)) + ' บาท</small></p></div></div>';
}
// กราฟสองเส้น: รายได้ (ฟ้า) กับรายจ่าย (ส้ม) แกน x = วันที่ หรือเดือน แกน y = บาท · ใต้กราฟสรุปกำไร
function niceStep(span) { var r = span / 4, p = Math.pow(10, Math.floor(Math.log10(r || 1))), m = r / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }
function lineChart(series, xs, label) {
  // series: [{cls, name, pts:[{x, v, t}]}] · xs: {min, max, ticks:[[x, ข้อความ]]}
  var W = 340, H = 220, L = 46, R = 10, top = 14, bot = 28;
  var vs = []; series.forEach(function (s) { s.pts.forEach(function (p) { vs.push(p.v); }); });
  var hi = Math.max.apply(null, vs.concat([0])), lo = Math.min.apply(null, vs.concat([0]));
  var st = niceStep(hi - lo || 1); hi = Math.ceil(hi / st) * st || st; lo = Math.floor(lo / st) * st;
  var X = function (x) { return L + (x - xs.min) / ((xs.max - xs.min) || 1) * (W - L - R); }, Y = function (v) { return top + (hi - v) / (hi - lo) * (H - top - bot); };
  var g = '';
  for (var v = lo; v <= hi + st / 2; v += st) g += '<line class="' + (Math.abs(v) < st / 2 ? 'zero' : 'grid') + '" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="ax" x="' + (L - 6) + '" y="' + (Y(v) + 3.5) + '">' + (v < 0 ? '−' : '') + money(Math.abs(Math.round(v))) + '</text>';
  xs.ticks.forEach(function (t) { g += '<text class="l" x="' + X(t[0]) + '" y="' + (H - 9) + '">' + t[1] + '</text>'; });
  series.forEach(function (s) {
    if (s.pts.length > 1) g += '<polyline class="ln ' + s.cls + '" points="' + s.pts.map(function (p) { return X(p.x) + ',' + Y(p.v); }).join(' ') + '"/>';
    g += s.pts.map(function (p) { return '<circle class="ld ' + s.cls + '" cx="' + X(p.x) + '" cy="' + Y(p.v) + '" r="3.6"><title>' + esc(p.t) + ' · ' + s.name + ' ' + money(Math.round(p.v)) + ' บาท</title></circle>'; }).join('');
  });
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '">' + g + '</svg>' +
    '<p class="legend">' + series.map(function (s) { return '<i class="lg ' + s.cls + '"></i>' + s.name; }).join(' ') + '</p>';
}
function plSummary(s) {
  var cost = s.courtCost + s.shuttleCost, neg = s.profit < 0;
  return '<div class="plsum"><div><span>รายได้</span><b class="inc">' + money(Math.round(s.revenue)) + '</b></div><i>−</i><div><span>รายจ่าย</span><b class="exp">' + money(Math.round(cost)) + '</b></div><i>=</i><div><span>' + (neg ? 'ขาดทุน' : 'กำไร') + '</span><b class="' + (neg ? 'neg' : 'pos') + '">' + money(Math.round(Math.abs(s.profit))) + '</b></div></div>';
}
function twoSeries(items) {
  // items: [{x, t, revenue, cost}]
  return [{ cls: 'inc', name: 'รายได้', pts: items.map(function (i) { return { x: i.x, v: i.revenue, t: i.t }; }) },
    { cls: 'exp', name: 'รายจ่าย', pts: items.map(function (i) { return { x: i.x, v: i.cost, t: i.t }; }) }];
}
function monthLine(rows, y, m) {
  var days = new Date(y, m, 0).getDate();
  var items = rows.map(function (r) { return { x: +r.day.slice(8), t: fmtDay(r.day), revenue: r.revenue, cost: r.courtCost + r.shuttleCost }; });
  return lineChart(twoSeries(items), { min: 1, max: days, ticks: [1, 5, 10, 15, 20, 25, days].map(function (d) { return [d, String(d)]; }) }, 'รายได้และรายจ่ายแต่ละวันในเดือน');
}
function yearLine(M, y) {
  var items = []; M.forEach(function (x, i) { if (x.days) items.push({ x: i + 1, t: THM[i] + ' ' + (y + 543), revenue: x.revenue, cost: x.courtCost + x.shuttleCost }); });
  return lineChart(twoSeries(items), { min: 1, max: 12, ticks: THM.map(function (n, i) { return [i + 1, n.replace(/\.$/, '')]; }) }, 'รายได้และรายจ่ายแต่ละเดือนในปี');
}
function profitMonth(all) {
  var ym = ui.fm || cfg().day.slice(0, 7) || todayKey().slice(0, 7), y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  var prev = (m === 1 ? (y - 1) + '-12' : y + '-' + pad(m - 1)), next = (m === 12 ? (y + 1) + '-01' : y + '-' + pad(m + 1));
  var rows = all.filter(function (r) { return r.day.slice(0, 7) === ym; }), pr = all.filter(function (r) { return r.day.slice(0, 7) === prev; });
  var s = finSum(rows), ps = finSum(pr), ch = pr.length && ps.profit ? (s.profit - ps.profit) / Math.abs(ps.profit) * 100 : null;
  var nav = '<div class="mnav"><button class="btn sm ghost" data-act="fm" data-k="' + prev + '" aria-label="เดือนก่อน">‹</button><b>' + THM[m - 1] + ' ' + (y + 543) + '</b><button class="btn sm ghost" data-act="fm" data-k="' + next + '" aria-label="เดือนถัดไป">›</button></div>';
  if (!rows.length) return nav + '<p class="empty">ยังไม่มีข้อมูลเดือนนี้ ระบบเก็บสรุปให้ทุกวันที่มีก๊วน</p>';
  return nav + kpis([[sgn(s.profit), 'กำไรรวม (บาท)', s.profit < 0 ? 'neg' : 'pos'], [ch == null ? '–' : (ch >= 0 ? '+' : '−') + Math.abs(Math.round(ch)) + '%', 'เทียบเดือนก่อน', ch == null ? '' : ch < 0 ? 'neg' : 'pos'], [s.days, 'วันที่ตี'], [sgn(s.profit / s.days), 'เฉลี่ยต่อวัน (บาท)']]) +
    '<section class="sec"><h2>รายได้และรายจ่ายแต่ละวัน <span class="cnt">บาท</span></h2><div class="card">' + monthLine(rows, y, m) + plSummary(s) + '</div></section>' +
    '<section class="sec"><h2>ต้นทุนเดือนนี้ <span class="cnt">รวม ' + money(Math.round(s.courtCost + s.shuttleCost)) + ' บาท</span></h2><div class="card">' + donut(s.courtCost, s.shuttleCost) + '</div></section>';
}
// รายปี: แท่งคู่ รายรับ/ต้นทุน 12 เดือน + เส้นกำไรสะสม + ไฮไลต์
function profitYear(all) {
  var y = ui.fy || +(cfg().day || todayKey()).slice(0, 4), rows = all.filter(function (r) { return +r.day.slice(0, 4) === y; });
  var nav = '<div class="mnav"><button class="btn sm ghost" data-act="fy" data-k="' + (y - 1) + '" aria-label="ปีก่อน">‹</button><b>ปี ' + (y + 543) + '</b><button class="btn sm ghost" data-act="fy" data-k="' + (y + 1) + '" aria-label="ปีถัดไป">›</button></div>';
  if (!rows.length) return nav + '<p class="empty">ยังไม่มีข้อมูลปีนี้</p>';
  var M = []; for (var i = 0; i < 12; i++) M.push(finSum(rows.filter(function (r) { return +r.day.slice(5, 7) === i + 1; })));
  var s = finSum(rows);
  var have = M.map(function (x, i) { return [x, i]; }).filter(function (a) { return a[0].days; });
  var best = have.slice().sort(function (a, b) { return b[0].profit - a[0].profit; })[0], worst = have.slice().sort(function (a, b) { return a[0].profit - b[0].profit; })[0];
  var wd = [0, 0, 0, 0, 0, 0, 0], wn = [0, 0, 0, 0, 0, 0, 0];
  rows.forEach(function (r) { var d = new Date(r.day + 'T00:00:00').getDay(); wd[d] += r.players; wn[d]++; });
  var bwd = -1, bav = -1; wd.forEach(function (v, i) { if (wn[i] && v / wn[i] > bav) { bav = v / wn[i]; bwd = i; } });
  return nav + kpis([[sgn(s.profit), 'กำไรทั้งปี (บาท)', s.profit < 0 ? 'neg' : 'pos'], [money(Math.round(s.revenue)), 'รายรับ (บาท)'], [money(Math.round(s.courtCost + s.shuttleCost)), 'ต้นทุน (บาท)'], [s.days, 'วันที่ตี']]) +
    '<section class="sec"><h2>รายได้และรายจ่ายแต่ละเดือน <span class="cnt">บาท</span></h2><div class="card">' + yearLine(M, y) + plSummary(s) + '</div></section>' +
    '<section class="sec"><h2>ไฮไลต์</h2><div class="card lines">' +
    (best ? '<div><span>เดือนที่กำไรดีที่สุด</span><span>' + THM[best[1]] + ' · ' + sgn(best[0].profit) + ' บาท</span></div>' : '') +
    (worst && have.length > 1 ? '<div><span>เดือนที่กำไรน้อยที่สุด</span><span>' + THM[worst[1]] + ' · ' + sgn(worst[0].profit) + ' บาท</span></div>' : '') +
    (bwd >= 0 ? '<div><span>วันที่คนมาเยอะที่สุด</span><span>วัน' + THWD[bwd] + ' · เฉลี่ย ' + Math.round(bav) + ' คน</span></div>' : '') + '</div></section>';
}
// แท็บวัน (แบบเรียบ): กรอกค่าสนาม/ค่าลูก → สรุป รายได้ − รายจ่าย = กำไร → ย้อนหลังเหลือวันที่กับกำไร
function shortDay(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' }); }
function profitDay() {
  var day = cfg().day, f = finCalc(day), owe = f.revenue - f.collected;
  var fld = function (k, label, suffix, val) { return '<label class="fld">' + label + '<span class="inp"><input type="number" inputmode="decimal" min="0" step="any" id="fin-' + k + '" data-act="fin" data-k="' + k + '" value="' + esc(val) + '" placeholder="0"><i>' + suffix + '</i></span></label>'; };
  var hist = finRows().filter(function (r) { return r.day !== day; });
  return '<section class="sec"><h2>' + esc(shortDay(day)) + '</h2>' +
    '<div class="card editor"><div class="fgrid two">' + fld('courtCost', 'ค่าสนาม', 'บาท', f.courtCost || '') + fld('tubeCost', 'ค่าลูก', 'บาท/หลอด', f.tubeCost || '') + '</div>' +
    plSummary({ revenue: f.revenue, courtCost: f.courtCost, shuttleCost: f.shuttleCost, profit: f.profit }) +
    '<p class="dmeta">' + f.players + ' คน · ' + f.doneGames + ' เกม · ' + f.shuttles + ' ลูก' + (owe > 0 ? ' · <b class="warn">ค้างจ่าย ' + money(r2(owe)) + '</b>' : '') + '</p></div></section>' +
    (hist.length ? '<section class="sec"><h2>ย้อนหลัง <span class="cnt">กดวันที่เพื่อแก้ยอด</span></h2><div class="card hlist">' + hist.map(function (r) { var p = +r.profit || 0; return '<button class="hrow2" data-act="fh" data-d="' + r.day + '" data-key="fh' + r.day + '" aria-expanded="' + (ui.fh === r.day) + '"><span>' + esc(shortDay(r.day)) + (+r.noShow ? ' <small class="fixed">แก้แล้ว</small>' : '') + '</span><b class="' + (p < 0 ? 'neg' : 'pos') + '">' + (p < 0 ? '−' : '+') + money(r2(Math.abs(p))) + '</b></button>' + (ui.fh === r.day ? fixBox(r) : ''); }).join('') + '</div></section>' : '');
}
function viewProfit() {
  var v = ui.fv || 'day', all = finAll();
  var body = v === 'month' ? profitMonth(all) : v === 'year' ? profitYear(all) : profitDay();
  return '<p><a href="#more">‹ เพิ่มเติม</a></p>' + (S.finErr ? '<div class="banner crit">อ่านข้อมูลการเงินไม่ได้ ตรวจสอบสิทธิ์ผู้จัด</div>' : '') + finTabs(v) + body;
}

/* ---------- ตั้งค่าหน้าแรก + วันเปิดลงชื่อ ---------- */
var dkey = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function viewClubSetup() {
  var c = club(), t = new Date(), cells = '', i, WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  t.setHours(0, 0, 0, 0);
  for (i = 0; i < t.getDay(); i++) cells += '<span></span>';
  for (i = 0; i < 42; i++) {
    var d = new Date(t); d.setDate(t.getDate() + i);
    var k = dkey(d), op = !!(S.signupDays[k] && S.signupDays[k].open), n = Object.values(S.signups).filter(function (x) { return x.day === k; }).length;
    cells += '<button class="cal-d" data-key="cal' + k + '" data-act="sd-toggle" data-d="' + k + '" aria-pressed="' + op + '" aria-label="' + esc(fmtDay(k)) + (op ? ' เปิดลงชื่ออยู่' : '') + '">' + (d.getDate() === 1 || i === 0 ? '<small>' + d.toLocaleDateString('th-TH', { month: 'short' }) + '</small>' : '') + '<b>' + d.getDate() + '</b>' + (n ? '<i>' + n + '</i>' : '') + '</button>';
  }
  var tf = function (k, label, ph) { return '<label class="fld">' + label + '<input id="club-' + k + '" data-act="club" data-k="' + k + '" value="' + esc((S.club || {})[k] != null ? S.club[k] : (k === 'levelNote' || k === 'name' ? c[k] : '')) + '" placeholder="' + esc(ph || '') + '"></label>'; };
  return '' +
    '<section class="sec"><h2>วันที่เปิดให้ลงชื่อ <span class="cnt">แตะวันที่เพื่อเปิด/ปิด · ตัวเลขเล็ก = จำนวนคนที่ลงชื่อแล้ว</span></h2><div class="card"><div class="cal" role="group" aria-label="ปฏิทินวันเปิดลงชื่อ">' + WD.map(function (w) { return '<span class="cal-h">' + w + '</span>'; }).join('') + cells + '</div></div></section>';
}

// สนามเป็นภาพคอร์ท ผู้เล่น 4 คนยืนบนสนาม (ทีมบน/ทีมล่าง) มีเงาใต้ตัว กรอบรูปสีตามระดับมือ
function onCourt(id, pos, dim) {
  var p = S.players[id], h = p ? lvHue(p.level) : 210;
  return '<div class="op' + (dim ? ' dim' : '') + '" style="left:' + pos[0] + '%;top:' + pos[1] + '%;--h:' + h + '" data-key="op' + id + '"><span class="opf">' + avatar(id, 54) + '</span><i class="ops" aria-hidden="true"></i><b>' + esc(pname(id)) + '</b>' + (p ? '<small>' + esc(p.level) + '</small>' : '') + '</div>';
}
var SPOT = { A: [[30, 21], [70, 21]], B: [[30, 69], [70, 69]] };
function pitch(n, A, B, dim, label) {
  var ps = '';
  if (A) A.forEach(function (id, i) { ps += onCourt(id, SPOT.A[i], dim); });
  if (B) B.forEach(function (id, i) { ps += onCourt(id, SPOT.B[i], dim); });
  return '<div class="pitch" data-key="pt' + n + '"><span class="pno">คอร์ท ' + n + '</span>' + ps + (label ? '<span class="plbl">' + label + '</span>' : '') + '</div>';
}
// แต้มตอนจบเกม รายเซต: ui.score[id] = { a, b (เซต 1), a2, b2 (เซต 2), a3, b3 (เซต 3), s (ลูก) } · ฝั่งที่ชนะมากเซตกว่าชนะ เช่น 19–21, 18–21 = 0 – 2
var SETK = [['a', 'b'], ['a2', 'b2'], ['a3', 'b3']];
function readSets(sc) {
  var sets = [], err = '', soft = false, gap = false;
  SETK.forEach(function (k, i) {
    if (err) return;
    var ra = String(sc[k[0]] == null ? '' : sc[k[0]]).trim(), rb = String(sc[k[1]] == null ? '' : sc[k[1]]).trim();
    if (ra === '' && rb === '') { gap = true; return; }
    if (ra === '' || rb === '') { err = 'ใส่แต้มเซต ' + (i + 1) + ' ให้ครบทั้งสองทีม'; soft = true; return; }
    if (gap) { err = 'ใส่แต้มเซต ' + i + ' ก่อน'; return; }
    var a = Math.round(+ra), b = Math.round(+rb);
    if (!(a >= 0 && b >= 0)) { err = 'แต้มต้องเป็นตัวเลข'; return; }
    if (a === b) { err = 'เซต ' + (i + 1) + ' แต้มเท่ากัน ต้องมีฝั่งที่ชนะ'; return; }
    sets.push({ a: a, b: b });
  });
  if (err) return { err: err, soft: soft };
  var wa = sets.filter(function (x) { return x.a > x.b; }).length, wb = sets.length - wa;
  if (sets.length === 3 && (sets[0].a > sets[0].b) === (sets[1].a > sets[1].b)) return { err: 'สองเซตแรกรู้ผลแล้ว ไม่ต้องใส่เซต 3' };
  if (sets.length === 2 && wa === wb) return { err: 'เสมอ 1 – 1 ใส่แต้มเซต 3 ด้วย', soft: true };
  return { sets: sets, wa: wa, wb: wb };
}
function setsTxt(sets, sep) { return sets.map(function (x) { return x.a + '–' + x.b; }).join(sep); }
function scoreHint(sc) {
  var r = readSets(sc);
  if (r.err) return r.err;
  if (!r.sets.length) return 'ใส่แต้มแต่ละเซต เช่น 19 – 21 และ 18 – 21 (ไม่ใส่ก็ได้)';
  if (r.sets.length === 1) { var x = r.sets[0]; return 'ทีม' + (x.a > x.b ? 'บน' : 'ล่าง') + 'ชนะ ' + Math.max(x.a, x.b) + ' – ' + Math.min(x.a, x.b) + ' (เซตเดียว)'; }
  return 'ผล ' + r.wa + ' – ' + r.wb + ' เซต · ทีม' + (r.wa > r.wb ? 'บน' : 'ล่าง') + 'ชนะ';
}
function scoreBox(mid, sc) {
  var f = function (k, label) { return '<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" autocomplete="off" enterkeyhint="next" id="sc-' + k + '-' + mid + '" aria-label="' + label + '" data-act="score" data-m="' + mid + '" data-k="' + k + '" value="' + esc(sc[k] == null ? '' : sc[k]) + '">'; };
  var r = readSets(sc), rows = SETK.map(function (k, i) { return '<div class="setrow"><span class="setn">เซต ' + (i + 1) + (i === 2 ? '<small>ถ้ามี</small>' : '') + '</span>' + f(k[0], 'แต้มทีมบน เซต ' + (i + 1)) + '<span class="dash">–</span>' + f(k[1], 'แต้มทีมล่าง เซต ' + (i + 1)) + '</div>'; }).join('');
  return '<div class="score sets" data-key="sc' + mid + '"><div class="setrow sethd"><span></span><span>ทีมบน</span><span></span><span>ทีมล่าง</span></div>' + rows + '</div><p class="hint schint' + (r.err && !r.soft ? ' bad' : '') + '" data-key="sch' + mid + '">' + scoreHint(sc) + '</p>';
}
function courtCard(n, edit) {
  var m = courtMatch(n), d = ui.drafts[n], head, body = '', st = 'idle', pt, acts = '';
  var q1 = queuedFor(n)[0];
  if (m) {
    st = 'playing';
    var sc = ui.score[m.id] || {};
    head = '<span class="pill" data-s="playing">กำลังเล่น</span><span class="tm" data-since="' + m.startedAt + '" data-kind="play"></span>' + (edit ? '<button class="btn ico ghost" data-act="cm-open" data-m="' + m.id + '" aria-label="ตัวเลือกสนาม ' + n + '" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON.more + '</svg></button>' : '');
    pt = pitch(n, m.teamA, m.teamB, false, '');
    if (edit) {
      body = scoreBox(m.id, sc) +
        '<div class="shut"><span>ลูกที่ใช้ในเกมนี้</span><button class="btn sm" data-act="shut" data-m="' + m.id + '" data-d="-1" aria-label="ลดจำนวนลูก">−</button><b>' + (sc.s == null ? 1 : sc.s) + '</b><button class="btn sm" data-act="shut" data-m="' + m.id + '" data-d="1" aria-label="เพิ่มจำนวนลูก">+</button><span>ลูก</span></div>' +
        '<div class="endrow">' + (q1 ? '<button class="btn primary" data-act="end-next" data-m="' + m.id + '">จบเกม แล้วเริ่มคิวถัดไป</button><button class="btn" data-act="end" data-m="' + m.id + '">จบเกมอย่างเดียว</button>' : '<button class="btn primary" data-act="end" data-m="' + m.id + '">จบเกม</button>') + '</div>';
      acts = '<button class="btn" data-act="qnew" data-n="' + n + '">+ จัดคิวสนามนี้</button>';
    }
  } else if (d && edit) {
    head = '<span class="pill" data-s="waiting">กำลังจัดคู่</span>';
    pt = pitch(n, d.A, d.B, true, '');
    body = draftBody(n, d);
  } else {
    head = '<span class="pill">ว่าง</span>';
    var w = waitList().length;
    pt = pitch(n, null, null, false, q1 ? 'คิวถัดไปพร้อมลงสนาม' : w >= 4 ? 'มีคนรอ ' + w + ' คน' : w ? 'รออีก ' + (4 - w) + ' คน' : 'ยังไม่มีคนรอ');
    if (edit) acts = (q1 ? '<button class="btn primary" data-act="qstart" data-m="' + q1.id + '">เริ่มเกมคิวถัดไป</button>' : '') + '<button class="btn' + (q1 ? '' : ' primary') + '" data-act="auto" data-n="' + n + '">จัดคู่ลงสนามนี้</button><button class="btn" data-act="qnew" data-n="' + n + '">+ จัดคิวสนามนี้</button>';
  }
  return '<article class="card court" data-key="c' + n + '" data-s="' + st + '"><div class="ch"><div class="chr">' + head + '</div></div>' + pt + (acts ? '<div class="row pacts">' + acts + '</div>' : '') + body + queueBlock(n, edit) + '</article>';
}
function queueRow(id, i, edit) {
  var c = S.checkins[id], p = S.players[id];
  return '<li class="q" data-key="q' + id + '"><span class="n">' + (i + 1) + '</span>' + avatar(id, 44) + '<div class="nm"><b>' + esc(pname(id)) + '</b>' + lvChip(p.level) + '<small>เล่นแล้ว ' + gamesOf(id) + ' เกม' + (ptn(id) ? ' · คู่ ' + esc(pname(ptn(id))) : '') + '</small></div>' +
    '<span class="wt" data-since="' + c.waitingSince + '" data-kind="wait"></span>' +
    (edit ? '<button class="btn sm ghost" data-act="rest" data-id="' + id + '">พัก</button><button class="btn sm ghost" data-act="done" data-id="' + id + '">เลิกเล่น</button>' : '') + '</li>';
}
function viewBoard() {
  var c = cfg(), wl = waitList(), idle = [], courts = '';
  for (var n = 1; n <= c.courts; n++) { if (!courtMatch(n)) idle.push(n); courts += courtCard(n, true); }
  var open = idle.filter(function (n) { return !ui.drafts[n]; });
  var rest = idsBy('rest'), done = idsBy('done');
  var chips = function (ids, act, label) { return '<div class="chips">' + ids.map(function (id) { return '<span class="chip" data-key="h' + id + '">' + avatar(id, 30) + esc(pname(id)) + lvChip(S.players[id].level) + '<button class="btn sm" data-act="' + act + '" data-id="' + id + '">' + label + '</button></span>'; }).join('') + '</div>'; };
  if (isLoading()) return skelCourts();
  if (!Object.keys(S.players).length) return '<section class="sec card"><img class="empty-art" src="m4.webp" alt=""><h2>เริ่มต้นใช้งาน</h2><p>ยังไม่มีผู้เล่นในระบบ ไปที่แท็บ <a href="#players">ผู้เล่น</a> เพื่อเพิ่มรูป ชื่อ และระดับมือ แล้วกดเช็กอินให้คนที่มาวันนี้</p></section>';
  return '<section class="sec"><h2>สนาม <span class="cnt">ใช้งาน ' + (c.courts - idle.length) + '/' + c.courts + '</span>' +
    (open.length && wl.length >= 4 ? '<button class="btn primary sm" data-act="auto-all">จัดคู่ทุกสนามที่ว่าง</button>' : '') +
    '</h2><div class="courts">' + courts + '</div></section>' +
    reqAdmin() + signCheckin() +
    '<section class="sec"><h2>คิวรอ <span class="cnt">' + wl.length + ' คน · เรียงตามเวลาที่รอ</span></h2>' +
    (wl.length ? '<ol class="qlist">' + wl.map(function (id, i) { return queueRow(id, i, true); }).join('') + '</ol>' : '<p class="empty">ตอนนี้ไม่มีคนรอ ผู้เล่นที่ยังไม่ได้เช็กอินให้ไปกดที่แท็บผู้เล่น</p>') + '</section>' +
    (rest.length ? '<section class="sec"><h2>พักอยู่ <span class="cnt">' + rest.length + ' คน</span></h2>' + chips(rest, 'resume', 'กลับมารอ') + '</section>' : '') +
    (done.length ? '<section class="sec"><h2>เล่นจบแล้ว <span class="cnt">' + done.length + ' คน</span></h2>' + chips(done, 'resume', 'กลับมาเล่นอีก') + '</section>' : '') +
    '<details class="setbox" data-key="setbox"' + (ui.setOpen ? ' open' : '') + '><summary data-act="set-tog">ตั้งค่าก๊วน</summary>' + viewSetup() + '</details>';
}
function playerCard(id) {
  var p = S.players[id], st = statusOf(id), c = S.checkins[id], g = gamesOf(id);
  return '<article class="card pc" data-key="p' + id + '"><div class="pc-top">' + avatar(id, 64) + '<div class="nm"><b>' + esc(p.name) + '</b>' + (p.nick ? '<small>' + esc(p.nick) + '</small>' : '') +
    '<select data-act="lvl" data-id="' + id + '" aria-label="ระดับมือ">' + cfg().levels.map(function (l) { return '<option' + (l === p.level ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select></div></div>' +
    '<div class="row">' + (c ? '<span class="pill" data-s="' + st + '">' + STL[st] + '</span><small>' + g + ' เกมวันนี้</small>' : '<button class="btn primary sm" data-act="checkin" data-id="' + id + '">เช็กอินวันนี้</button>') + '</div>' +
    '<div class="ptsel">คู่ประจำ<button type="button" class="ptbtn" data-act="pk-open" data-ctx="partner" data-id="' + id + '" aria-haspopup="dialog">' + (ptn(id) ? avatar(ptn(id), 28) + '<b>' + esc(pname(ptn(id))) + '</b>' : '<span class="muted">ไม่มี · เลือกคู่</span>') + '</button></div>' +
    '<div class="row"><button class="btn sm" data-act="edit-player" data-id="' + id + '">แก้ไข</button><button class="btn sm" data-act="copy-link" data-id="' + id + '">คัดลอกลิงก์ส่วนตัว</button>' +
    (c && !g && st !== 'playing' ? '<button class="btn sm ghost" data-act="uncheckin" data-id="' + id + '">ยกเลิกเช็กอิน</button>' : '') +
    '<button class="btn sm danger" data-act="del-player" data-id="' + id + '">' + (ui.confirm === 'del:' + id ? 'ยืนยันลบ' : 'ลบ') + '</button></div></article>';
}
function viewPlayers() {
  var all = Object.keys(S.players).length, ids = Object.keys(S.players).filter(function (id) { return hasQ(id, ui.pq); }).sort(function (a, b) { return lvIdx(S.players[b].level) - lvIdx(S.players[a].level) || byName(a, b); });
  return '<section class="sec"><h2>รายชื่อ <span class="cnt">' + ids.length + ' คน · เช็กอินแล้ว ' + Object.keys(S.checkins).length + ' คน</span>' + '<a class="btn sm" href="members.html">ดูสมาชิกทั้งหมด</a><a class="btn sm" href="signups.html">ตารางลงชื่อ</a><button class="btn primary sm" data-act="new-player">เพิ่มผู้เล่น</button>' + '</h2>' +
    (all > 1 ? sBox('pq', 'pq', ui.pq, 'ค้นหาชื่อ หรือชื่อเล่น (' + all + ' คน)') : '') +
    '<div class="pgrid">' + (ids.map(playerCard).join('') || '<p class="empty">' + (all ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีผู้เล่น กด “เพิ่มผู้เล่น” เพื่อเริ่ม') + '</p>') + '</div></section>';
}
function viewBills() {
  var c = cfg(), ids = Object.keys(S.checkins).filter(function (id) { return S.players[id]; }).sort(byName), total = 0, paid = 0;
  ids.forEach(function (id) { var b = bill(id); total += b.total; if (S.checkins[id].paid) paid += b.total; });
  var shown = ids.filter(function (id) { return hasQ(id, ui.bq); });
  var rows = shown.map(function (id) {
    var b = bill(id), pd = S.checkins[id].paid, gone = !b.g && statusOf(id) !== 'playing' && !qInfo(id);
    return '<div class="bill' + (b.free ? ' free' : '') + '" data-key="b' + id + '">' + avatar(id, 44) + '<div class="who"><b>' + esc(pname(id)) + (realName(id) ? ' <small>' + esc(realName(id)) + '</small>' : '') + '</b>' + lvChip(S.players[id].level) + '<span class="calc">' + (b.free ? 'ไม่คิดเงิน' : c.courtFee + ' + ' + b.g + ' × ' + c.shuttleFee) + '</span></div><div class="amt">' + money(b.total) + '</div>' +
      '<div class="acts">' + (b.free ? '<button class="btn sm" data-act="free" data-id="' + id + '">กลับมาคิดเงิน</button>' :
        '<button class="btn sm" data-act="copy-bill" data-id="' + id + '">คัดลอกยอด</button><button class="btn sm ghost" data-act="free" data-id="' + id + '">ไม่คิดเงิน</button><button class="btn sm ' + (pd ? '' : 'primary') + '" data-act="paid" data-id="' + id + '">' + (pd ? 'จ่ายแล้ว (ยกเลิก)' : 'จ่ายแล้ว') + '</button>') +
      (gone ? '<button class="btn sm danger" data-act="bill-out" data-id="' + id + '">' + (ui.confirm === 'out:' + id ? 'ยืนยัน ลบออก' : 'ไม่ได้มา ลบออก') + '</button>' : '') + '</div></div>';
  }).join('');
  return '<section class="sec"><h2>ยอดวันนี้ <span class="cnt">ค่าสนาม ' + c.courtFee + ' บาท + ค่าลูก ' + c.shuttleFee + ' บาทต่อเกม</span></h2>' +
    '<div class="sum"><div><b>' + money(total) + '</b><span>ยอดรวมที่ต้องเก็บ (บาท)</span></div><div><b>' + money(paid) + '</b><span>เก็บแล้ว</span></div><div><b>' + money(total - paid) + '</b><span>ค้างจ่าย</span></div></div>' +
    (ids.length ? '<div class="row end"><button class="btn" data-act="copy-all">คัดลอกสรุปทุกคน</button></div>' + sBox('bq', 'bq', ui.bq, 'ค้นหาชื่อ หรือชื่อเล่น (' + ids.length + ' คน)') + '<div class="bills">' + (rows || '<p class="empty">ไม่พบชื่อที่ค้นหา</p>') + '</div>' : '<p class="empty">ยังไม่มีผู้เล่นเช็กอินวันนี้</p>') + '</section>';
}
function matchRow(m, seq) {
  var done = m.status === 'done', has = m.scoreA != null && m.scoreB != null;
  return '<article class="mrow" data-key="m' + m.id + '"><p class="mmeta">#' + seq + ' · ' + fmtD(m.startedAt) + ' · ' + fmtT(m.startedAt) + (m.endedAt ? ' – ' + fmtT(m.endedAt) : '') + ' · สนาม ' + m.court + '</p><div class="mgrid">' +
    team(m.teamA, 56, has && m.scoreA > m.scoreB) + '<div class="mid"><b class="sc">' + (has ? m.scoreA + ' – ' + m.scoreB : '–') + '</b>' + (has ? '<small class="scu">' + (m.scoreMode === 'sets' ? 'เซต' : m.scoreMode === 'pts' ? 'แต้ม' : 'สกอร์เกม') + '</small>' + (m.scoreMode === 'sets' && m.sets ? '<small class="scs">' + setsTxt(m.sets, ' · ') + '</small>' : '') : '') + '<span class="pill" data-s="' + (done ? 'done' : 'playing') + '">' + (done ? 'จบ' : 'กำลังเล่น') + '</span></div>' +
    team(m.teamB, 56, has && m.scoreB > m.scoreA) + '</div></article>';
}
function seqMap() { var all = Object.values(S.matches).filter(counted).sort(function (a, b) { return a.startedAt - b.startedAt; }), o = {}; all.forEach(function (m, i) { o[m.id] = i + 1; }); return o; }
function stats(scope) {
  var out = {}, d = cfg().day;
  Object.values(S.matches).filter(function (m) { return m.status === 'done' && m.scoreA != null && m.scoreB != null && (scope === 'all' || m.day === d); }).forEach(function (m) {
    [[m.teamA, m.scoreA, m.scoreB], [m.teamB, m.scoreB, m.scoreA]].forEach(function (x) {
      x[0].forEach(function (id) { var s = out[id] || (out[id] = { g: 0, w: 0, l: 0, pf: 0, pa: 0, pg: 0 }); s.g++; if (m.scoreMode === 'pts') { s.pg++; s.pf += x[1]; s.pa += x[2]; } else if (m.scoreMode === 'sets' && m.sets) { var mine = x[0] === m.teamA; s.pg++; m.sets.forEach(function (z) { s.pf += mine ? z.a : z.b; s.pa += mine ? z.b : z.a; }); } if (x[1] > x[2]) s.w++; else s.l++; });
    });
  });
  return out;
}
function viewHistory() {
  var sub = histSeg(ui.hv);
  if (ui.hv === 'rank') {
    var st = stats(ui.lb), allIds = Object.keys(st).filter(function (id) { return S.players[id]; }), ids = allIds.filter(function (id) { return hasQ(id, ui.rkq); }).sort(function (a, b) { return st[b].w - st[a].w || (st[b].pf - st[b].pa) - (st[a].pf - st[a].pa) || st[a].g - st[b].g; });
    return '<section class="sec">' + sub + '<h2>อันดับผู้เล่น</h2><div class="sub"><button data-act="lb" data-k="today" aria-pressed="' + (ui.lb === 'today') + '">วันนี้</button><button data-act="lb" data-k="all" aria-pressed="' + (ui.lb === 'all') + '">ทั้งหมด</button></div>' + (allIds.length > 5 ? sBox('rkq', 'rkq', ui.rkq, 'ค้นหาชื่อ หรือชื่อเล่น') : '') +
      (ids.length ? ids.map(function (id, i) { var s = st[id], diff = s.pf - s.pa; return '<div class="rank" data-key="k' + id + '"><span class="pos">' + (i + 1) + '</span>' + avatar(id, 52) + '<div class="nm"><b>' + esc(pname(id)) + '</b>' + lvChip(S.players[id].level) + '</div><div class="rec"><b>' + s.w + ' ชนะ ' + s.l + ' แพ้</b>' + (s.pg ? '<small>แต้มได้เสีย ' + (diff > 0 ? '+' : '') + diff + '</small>' : '') + '</div></div>'; }).join('') : '<p class="empty">' + (allIds.length ? 'ไม่พบชื่อที่ค้นหา' : 'ยังไม่มีเกมที่บันทึกแต้ม') + '</p>') + '</section>';
  }
  var seq = seqMap(), ms = Object.values(S.matches).filter(counted).sort(function (a, b) { return b.startedAt - a.startedAt; });
  return '<section class="sec">' + sub + '<h2>เกมล่าสุด <span class="cnt">' + ms.length + ' เกม</span><a class="btn sm" href="matches.html">ดู matches ทั้งหมด</a></h2>' + (ms.slice(0, ui.histN).map(function (m) { return matchRow(m, seq[m.id]); }).join('') || '<p class="empty">ยังไม่มีเกม</p>') + (ms.length > ui.histN ? '<div class="row end"><button class="btn" data-act="more-m">แสดงเพิ่ม</button></div>' : '') + '</section>';
}
function numField(k, label, suffix) {
  return '<label class="fld">' + label + '<span class="inp"><input type="number" inputmode="numeric" min="0" id="cfg-' + k + '" data-act="cfg" data-k="' + k + '" value="' + cfg()[k] + '">' + (suffix ? '<i>' + suffix + '</i>' : '') + '</span></label>';
}
function viewSetup() {
  var c = cfg();
  return '<section class="sec"><h2>ก๊วน</h2><div class="card editor"><div class="fgrid">' +
    numField('courts', 'จำนวนสนาม', 'สนาม') + numField('courtFee', 'ค่าสนาม', 'บาท/คน') + numField('shuttleFee', 'ค่าลูก', 'บาท/คน/เกม') +
    numField('maxGap', 'มือต่างกันได้ไม่เกิน', 'ขั้น') + numField('warnMin', 'รอนานเตือนสีเหลือง', 'นาที') + numField('redMin', 'รอนานเตือนสีแดง', 'นาที') + '</div>' +
    '<label class="fld">ลำดับระดับมือ จากต่ำไปสูง คั่นด้วยจุลภาค<input id="cfg-levels" data-act="cfg" data-k="levels" value="' + esc(c.levels.join(', ')) + '"></label>' +
    '</div></section>' +
    '<section class="sec"><h2>ก๊วนวันที่ ' + esc(c.day) + '</h2><div class="card editor"><p class="muted" style="margin:0">เริ่มวันใหม่จะล้างรายชื่อเช็กอินและคิว ผลการแข่งทุกเกมเก็บไว้ถาวร</p><div class="row"><button class="btn ' + (ui.confirm === 'newday' ? 'danger' : '') + '" data-act="newday">' + (ui.confirm === 'newday' ? 'ยืนยันเริ่มก๊วนวันใหม่' : 'เริ่มก๊วนวันใหม่') + '</button>' +
    '</div></div></section>' + viewClubSetup();
}
function liveList() {
  var q = ui.search.trim().toLowerCase();
  var match = function (id) { var p = S.players[id]; return !q || (p.name + ' ' + (p.nick || '')).toLowerCase().includes(q); };
  var wl = waitList(), out = '';
  [['queued', 'รอเล่น · อยู่ในคิวเกมถัดไป'], ['waiting', 'รอเล่น'], ['playing', 'กำลังเล่น'], ['rest', 'พักอยู่'], ['done', 'จบเกมแล้ว']].forEach(function (g) {
    var ids = g[0] === 'waiting' ? wl : idsBy(g[0]);
    ids = ids.filter(match); if (!ids.length) return;
    out += '<p class="grp">' + g[1] + ' · ' + ids.length + ' คน</p>' + ids.map(function (id) {
      var c = S.checkins[id], right = '';
      if (g[0] === 'waiting') right = '<span class="muted">คิว ' + (wl.indexOf(id) + 1) + '</span><span class="wt" data-since="' + c.waitingSince + '" data-kind="wait"></span>';
      else if (g[0] === 'queued') { var qi = qInfo(id); right = '<span class="pill" data-s="queued">สนาม ' + (qi ? qi.court : '-') + ' · คิว ' + (qi ? qi.pos : '-') + '</span>'; }
      else if (g[0] === 'playing') { var m = matchOf(id); right = '<span class="pill" data-s="playing">สนาม ' + (m ? m.court : '-') + '</span>'; }
      else right = '<span class="muted">' + gamesOf(id) + ' เกม</span>';
      return '<a class="prow" data-key="r' + id + '" href="#me-' + id + '">' + avatar(id, 40) + '<span class="nm"><b>' + esc(pname(id)) + '</b>' + lvChip(S.players[id].level) + '</span>' + right + '</a>';
    }).join('');
  });
  return out || '<img class="empty-art" src="m13.webp" alt=""><p class="empty" style="text-align:center">' + (Object.keys(S.checkins).length ? 'ไม่พบชื่อที่ค้นหา' : 'วันนี้ยังไม่มีผู้เล่นเช็กอิน') + '</p>';
}
function viewLive() {
  var c = cfg(), cnt = { waiting: 0, playing: 0, rest: 0, done: 0, queued: 0 }, courts = '';
  if (isLoading()) return skelCourts();
  Object.keys(S.checkins).forEach(function (id) { if (S.players[id]) cnt[statusOf(id)]++; });
  for (var n = 1; n <= c.courts; n++) courts += courtCard(n, false);
  return meCard() + findMeCard() + '<section class="sec"><div class="courts">' + courts + '</div></section>' +
    '<section class="sec"><div class="stats"><div class="stat" data-s="waiting"><b>' + (cnt.waiting + cnt.queued) + '</b><span>รอเล่น (คน)</span></div><div class="stat" data-s="playing"><b>' + cnt.playing + '</b><span>กำลังเล่น (คน)</span></div><div class="stat" data-s="done"><b>' + dayMatches().filter(function (m) { return m.status === 'done'; }).length + '</b><span>จบเกมแล้ว (เกม)</span></div></div></section>' +
    '<section class="sec"><h2>ผู้เล่นวันนี้ <span class="cnt">แตะชื่อเพื่อดูสถานะและยอดค่าใช้จ่ายของตัวเอง</span></h2><input type="search" id="q" data-act="search" placeholder="ค้นหาชื่อ" value="' + esc(ui.search) + '" aria-label="ค้นหาชื่อ"><div id="livelist">' + liveList() + '</div></section>';
}
// แถบบนของหน้าส่วนตัว: ย้อนกลับ + ไม่ใช่ฉัน / ตั้งเป็นหน้าของฉัน
function meBar(id, root) {
  var me = myRef(), back = root ? '' : '<a href="#live">‹ สนาม</a>', act = '';
  act = me && me.id === id ? '<button class="btn sm ghost" data-act="me-clear">ไม่ใช่ฉัน</button>' : '<button class="btn sm" data-act="me-set" data-id="' + esc(id) + '">ตั้งเป็นหน้าของฉัน</button>';
  return (back || act) ? '<div class="mebar">' + (back || '<span></span>') + act + '</div>' : '';
}
function viewMeTab() {
  var me = myRef();
  if (me) return viewMe(me.id, true) + '<div class="me-links"><a class="btn" href="#members">สมาชิก' + CHEV + '</a></div>';
  return '<section class="sec"><div class="card sunote"><p>เลือกชื่อของคุณครั้งเดียว เว็บจะจำไว้ในเครื่องนี้ แล้วสถานะของคุณจะขึ้นที่หน้านี้และหน้าแรก</p><a class="btn primary" href="#members">เลือกชื่อของฉัน</a></div></section>';
}
function viewMe(id, root) {
  var p = S.players[id];
  if (!p) return '<section class="sec card"><p>ไม่พบผู้เล่นคนนี้ หากเพิ่งเปิดลิงก์ ให้รีเฟรชหน้านี้อีกครั้ง</p><a href="#live">ดูสถานะทุกคน</a></section>';
  var st = statusOf(id), c = S.checkins[id], b = bill(id), cf = cfg(), hero = '';
  if (st === 'waiting') {
    var wl = waitList(), pos = wl.indexOf(id) + 1, idle = 0;
    for (var n = 1; n <= cf.courts; n++) if (!courtMatch(n)) idle++;
    hero = '<p>รอมาแล้ว</p><div class="big" data-since="' + c.waitingSince + '" data-kind="wait"></div><p>คิวที่ ' + pos + ' จาก ' + wl.length + ' คน' + (idle ? ' · มีสนามว่าง ' + idle + ' สนาม ผู้จัดกำลังจัดคู่' : '') + '</p>';
  } else if (st === 'queued') {
    var qi = qInfo(id), qm = qi.m;
    hero = '<p>รอเล่น · สนาม ' + qi.court + ' คิวที่ ' + qi.pos + (qi.pos === 1 ? ' (เกมถัดไป)' : '') + '</p><div class="big q">' + (qi.pos === 1 ? 'เกมถัดไป' : 'คิว ' + qi.pos) + '</div><div class="teams" style="width:100%;max-width:420px">' + team(qm.teamA, 52) + '<span class="vs">VS</span>' + team(qm.teamB, 52) + '</div><p>' + (qi.pos === 1 ? 'เตรียมตัวได้เลย พอเกมในสนาม ' + qi.court + ' จบ ผู้จัดจะเรียกลงสนาม' : 'ยังมีเกมก่อนหน้าอีก ' + (qi.pos - 1) + ' เกมในสนาม ' + qi.court) + '</p>';
  } else if (st === 'playing') {
    var m = matchOf(id);
    hero = '<p>กำลังเล่นสนาม ' + m.court + '</p><div class="big play" data-since="' + m.startedAt + '" data-kind="play"></div><div class="teams" style="width:100%;max-width:420px">' + team(m.teamA, 52) + '<span class="vs">VS</span>' + team(m.teamB, 52) + '</div>';
  } else if (st === 'rest') hero = '<p>พักอยู่ แจ้งผู้จัดเมื่อพร้อมลงสนามอีกครั้ง</p>';
  else if (st === 'done') hero = '<p>จบเกมแล้ว ขอบคุณที่มาเล่นด้วยกัน ยอดที่ต้องจ่ายอยู่ด้านล่าง</p>';
  else hero = S.signups[cf.day + '_' + id] ? '<p>ลงชื่อแล้ว รอผู้จัดเช็กอินเมื่อคุณมาถึง</p>' : '<p>วันนี้ยังไม่ได้เช็กอิน แจ้งผู้จัดเพื่อเข้าคิว</p>';
  var seq = seqMap(), mine = Object.values(S.matches).filter(function (m) { return counted(m) && m.day === cf.day && (m.teamA.includes(id) || m.teamB.includes(id)); }).sort(function (a, b) { return b.startedAt - a.startedAt; });
  return meBar(id, root) + '<section class="card hero"><div class="hero-top">' + avatar(id, 96) + '<img class="stk" src="' + mascotSrc({ waiting: 7, queued: 5, playing: 8, rest: 6, done: 4, none: 12 }[st] || 7) + '" alt=""></div><h2>' + esc(p.name) + '</h2>' + lvChip(p.level) + '<span class="pill" data-s="' + st + '">' + STL[st] + '</span>' + hero + '</section>' +
    (c ? '<section class="sec"><h2>ค่าใช้จ่ายวันนี้</h2><div class="card"><div class="lines"><div><span>ค่าสนาม</span><span>' + money(cf.courtFee) + ' บาท</span></div><div><span>ค่าลูก ' + b.g + ' เกม × ' + cf.shuttleFee + '</span><span>' + money(b.g * cf.shuttleFee) + ' บาท</span></div><div class="tot"><span>รวม</span><span>' + money(b.total) + ' บาท</span></div></div>' + (c.paid ? '<p class="hint">ชำระแล้ว</p>' : '') + '</div></section>' : '') +
    '<section class="sec"><h2>เกมของฉันวันนี้ <span class="cnt">' + mine.length + ' เกม</span></h2>' + (mine.map(function (m) { return matchRow(m, seq[m.id]); }).join('') || '<p class="empty">ยังไม่มีเกม</p>') + '</section>';
}

/* ---------- sheet ผู้เล่น (bottom sheet) ---------- */
function qdHtml() {
  var q = ui.qd, c = cfg(), ids = qdIds(q);
  var slot = function (t, i) { return '<div class="slot">' + slotBtn('qd', q[t][i], 48, 'data-t="' + t + '" data-i="' + i + '"') + '</div>'; };
  var full = ids.every(function (x) { return x; }), ls = full ? ids.map(function (x) { return lvIdx(S.players[x].level); }) : [], spread = full ? Math.max.apply(null, ls) - Math.min.apply(null, ls) : 0;
  var warn = qConflicts(q), courts = '';
  for (var n = 1; n <= c.courts; n++) courts += '<option value="' + n + '"' + (n === q.court ? ' selected' : '') + '>สนาม ' + n + '</option>';
  return '<div class="grab"></div><div class="sh-head"><h2>' + (q.id ? 'แก้ไขคิวถัดไป' : 'จัดคิวเกมถัดไป') + '</h2><button class="btn sm ghost" data-act="cancel-edit">ปิด</button></div><div class="sh-body">' +
    '<label class="fld">ต่อคิวที่สนาม<select data-act="qd-court" id="qd-court">' + courts + '</select></label>' +
    '<div class="draft"><div class="dcols"><div>' + slot('A', 0) + slot('A', 1) + '</div><span class="vs">VS</span><div>' + slot('B', 0) + slot('B', 1) + '</div></div></div>' +
    (warn.length ? '<p class="hint bad">คนเหล่านี้อยู่ในคิวอื่นหรือกำลังเล่นอยู่แล้ว: ' + esc(warn.join(', ')) + ' (บันทึกได้ แต่ควรเช็กอีกครั้ง)</p>' : '') +
    (full && spread > c.maxGap ? '<p class="hint bad">ต่างมือ ' + spread + ' ขั้น เกินเกณฑ์ ' + c.maxGap + '</p>' : '') +
    '<div class="row"><button class="btn primary" data-act="qd-save">' + (q.id ? 'บันทึกคิว' : 'เพิ่มเข้าคิว') + '</button><button class="btn sm" data-act="qd-auto">แนะนำคู่อัตโนมัติ</button><button class="btn ghost" data-act="cancel-edit">ยกเลิก</button></div></div>';
}
// แผ่นเมนูเล็ก: ตัวเลือกสนาม (ยกเลิกเกม) และจัดการคิว (แก้ไข/เอาออก) ย้ายปุ่มอันตรายออกจากแถวหลัก
function menuHtml() {
  if (ui.cm) {
    var m = S.matches[ui.cm]; if (!m) return '';
    return '<div class="grab"></div><div class="sh-head"><h2>สนาม ' + m.court + ' · ตัวเลือก</h2><button class="btn sm ghost" data-act="cancel-edit">ปิด</button></div><div class="sh-body">' +
      '<p class="qsum"><b>' + namesOf(m.teamA) + '</b><i>vs</i><b>' + namesOf(m.teamB) + '</b></p>' +
      '<button class="btn danger block" data-act="cancel" data-m="' + m.id + '">' + (ui.confirm === 'cancel:' + m.id ? 'กดอีกครั้งเพื่อยืนยันยกเลิกเกม' : 'ยกเลิกเกมนี้') + '</button>' +
      '<p class="note">ยกเลิกเกม = ไม่นับเกมนี้และไม่คิดค่าลูก ผู้เล่นทั้ง 4 คนกลับไปรอคิว ใช้เมื่อกดลงสนามผิด ถ้าเล่นจบแล้วให้กดจบเกมที่การ์ดสนามแทน</p></div>';
  }
  var q = S.matches[ui.qm]; if (!q) return '';
  return '<div class="grab"></div><div class="sh-head"><h2>คิวที่ ' + (queuedFor(q.court).indexOf(q) + 1) + ' · สนาม ' + q.court + '</h2><button class="btn sm ghost" data-act="cancel-edit">ปิด</button></div><div class="sh-body">' +
    '<p class="qsum"><b>' + namesOf(q.teamA) + '</b><i>vs</i><b>' + namesOf(q.teamB) + '</b></p>' +
    '<button class="btn primary block" data-act="qm-edit" data-m="' + q.id + '">แก้ไขคู่ หรือย้ายไปสนามอื่น</button>' +
    '<button class="btn danger block" data-act="qm-del" data-m="' + q.id + '">' + (ui.confirm === 'qdel:' + q.id ? 'กดอีกครั้งเพื่อยืนยันเอาออก' : 'เอาออกจากคิว') + '</button></div>';
}
function sheetHtml() {
  if (ui.pk) return pkHtml();
  if (ui.cm || ui.qm) return menuHtml();
  if (ui.qd) return qdHtml();
  var e = ui.editor, c = cfg();
  return '<div class="grab"></div><div class="sh-head"><h2>' + (e.id ? 'แก้ไขผู้เล่น' : 'เพิ่มผู้เล่น') + '</h2><button class="btn sm ghost" data-act="cancel-edit">ปิด</button></div><div class="sh-body">' +
    '<div class="row"><span class="av' + (e.photo ? '' : ' mc') + '" style="--s:72px"><img src="' + esc(e.photo || mascotSrc(mascotOf(e))) + '" alt="" referrerpolicy="no-referrer"></span>' +
    '<label class="fld">รูปผู้เล่น (ไม่ใส่ก็ได้ จะใช้ตัวการ์ตูนแทน)<input type="file" accept="image/*" id="ed-photo" data-act="photo"></label>' + (e.photo ? '<button class="btn sm ghost" data-act="clear-photo">เอารูปออก</button>' : '') + '</div>' +
    '<div class="fld">ตัวการ์ตูนประจำตัว<div class="mpick" role="group" aria-label="เลือกตัวการ์ตูน">' + Array.from({ length: IMG.mascot }, function (_, k) { return '<button type="button" data-act="pick-mascot" data-n="' + (k + 1) + '" aria-label="ท่าที่ ' + (k + 1) + '" aria-pressed="' + (mascotOf(e) === k + 1) + '"><img src="' + mascotSrc(k + 1) + '" alt=""></button>'; }).join('') + '</div></div>' +
    '<div class="fgrid"><label class="fld">ชื่อ<input id="ed-name" data-act="ed" data-k="name" value="' + esc(e.name) + '" placeholder="เช่น ศักดิ์"></label>' +
    '<label class="fld">ชื่อเล่น (ถ้ามี จะแสดงแทนชื่อ)<input id="ed-nick" data-act="ed" data-k="nick" value="' + esc(e.nick) + '"></label>' +
    '<label class="fld">ระดับมือ<select id="ed-level" data-act="ed" data-k="level">' + c.levels.map(function (l) { return '<option' + (l === e.level ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select></label></div>' +
    '<div class="row"><button class="btn primary" data-act="save-player">บันทึก</button><button class="btn ghost" data-act="cancel-edit">ยกเลิก</button></div></div>';
}
var sheetClosing = false, sheetFocus = null, sheetFocusSel = '', sheetMode = '', lastClicked = null;
var SHEET_LABEL = { ed: 'ผู้เล่น', qd: 'จัดคิวเกมถัดไป', cm: 'ตัวเลือกสนาม', qm: 'จัดการคิว', pk: 'เลือกผู้เล่น' };
var FINE = !!(window.matchMedia && matchMedia('(pointer:fine)').matches);   // เมาส์/คีย์บอร์ด: โฟกัสช่องค้นหาให้เลย · มือถือไม่เปิดคีย์บอร์ดเอง
function sheetKind() { return ui.pk ? 'pk' : ui.qd ? 'qd' : ui.cm ? 'cm' : ui.qm ? 'qm' : ui.editor ? 'ed' : ''; }
function selOf(el) { var a = el && el.getAttribute && el.getAttribute('data-act'), q; if (!a) return ''; q = '[data-act="' + a + '"]'; ['data-m', 'data-n', 'data-id', 'data-d'].forEach(function (k) { var v = el.getAttribute(k); if (v != null) q += '[' + k + '="' + v + '"]'; }); return q; }
function setInert(on) { [document.querySelector('.wrap'), $tabbar].forEach(function (n) { if (n) n.inert = on; }); }
// เปิดแผ่น: ย้ายโฟกัสเข้าแผ่น + ล็อกพื้นหลัง (inert) · ปิดแผ่น: คืนโฟกัสให้ปุ่มที่เปิด
function syncSheet() {
  var kind = sheetKind(), sh;
  if (kind) {
    if (!$sheet.firstChild || sheetClosing) {
      var op = lastClicked && lastClicked.isConnected && !$sheet.contains(lastClicked) ? lastClicked : document.activeElement;
      sheetFocus = op && op !== document.body ? op : null; sheetFocusSel = selOf(sheetFocus); lastClicked = null; sheetClosing = false; sheetMode = kind;
      $sheet.innerHTML = '<div class="sheet-back" data-act="cancel-edit"></div><div class="sheet" role="dialog" aria-modal="true" tabindex="-1"></div>';
      document.body.classList.add('sheet-open'); setInert(true);
      requestAnimationFrame(function () { requestAnimationFrame(function () { $sheet.querySelectorAll('.sheet-back,.sheet').forEach(function (n) { n.classList.add('open'); }); var s2 = $sheet.querySelector('.sheet'); if (s2 && sheetKind()) (FINE && s2.querySelector('#pk-q') || s2).focus({ preventScroll: true }); }); });
    }
    sh = $sheet.querySelector('.sheet'); sh.setAttribute('aria-label', SHEET_LABEL[kind]);
    patch(sh, sheetHtml());
    if (kind !== sheetMode) { sheetMode = kind; (FINE && kind === 'pk' && sh.querySelector('#pk-q') || sh).focus({ preventScroll: true }); }
  } else if ($sheet.firstChild && !sheetClosing) {
    sheetClosing = true; sheetMode = '';
    $sheet.querySelectorAll('.sheet-back,.sheet').forEach(function (n) { n.classList.remove('open'); });
    document.body.classList.remove('sheet-open'); setInert(false);
    var f = sheetFocus && sheetFocus.isConnected ? sheetFocus : (sheetFocusSel ? document.querySelector(sheetFocusSel) : null);
    sheetFocus = null; sheetFocusSel = '';
    if (f) f.focus({ preventScroll: true });
    setTimeout(function () { if (sheetClosing) { $sheet.innerHTML = ''; sheetClosing = false; } }, 420);
  }
}

/* ---------- morph: อัปเดตเฉพาะส่วนที่เปลี่ยน ไม่วาดทั้งหน้าใหม่ (โฟกัส/สกรอลล์/ช่องกรอกไม่หลุด) ---------- */
function keyOf(n) { return n.nodeType === 1 ? (n.getAttribute('data-key') || n.id || null) : null; }
function isField(n) { return n.nodeType === 1 && /^(INPUT|SELECT|TEXTAREA)$/.test(n.nodeName); }
function syncAttrs(a, b) {
  var active = document.activeElement === a, i, at;
  for (i = 0; i < b.attributes.length; i++) {
    at = b.attributes[i];
    if (a.getAttribute(at.name) !== at.value) {
      a.setAttribute(at.name, at.value);
      if (at.name === 'value' && a.nodeName === 'INPUT' && !active) a.value = at.value;
    }
  }
  var keepLv = a.hasAttribute('data-since');
  for (i = a.attributes.length - 1; i >= 0; i--) {
    at = a.attributes[i];
    if (!b.hasAttribute(at.name) && !(keepLv && at.name === 'data-lv')) a.removeAttribute(at.name);
  }
}
function morphNode(a, b) {
  if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  syncAttrs(a, b);
  if (isField(a) && document.activeElement === a) return;
  if (a.hasAttribute('data-since') || a.hasAttribute('data-keep')) return;
  morphChildren(a, b);
  if (a.nodeName === 'SELECT' && document.activeElement !== a) { var o = b.querySelector('option[selected]'); if (o && a.value !== o.value) a.value = o.value; }
}
function morphChildren(from, to) {
  var keyed = {}, used = new Set(), ref;
  Array.prototype.forEach.call(from.childNodes, function (n) { var k = keyOf(n); if (k != null) keyed[k] = n; });
  ref = from.firstChild;
  Array.prototype.slice.call(to.childNodes).forEach(function (t) {
    while (ref && used.has(ref)) ref = ref.nextSibling;
    var k = keyOf(t), m = null;
    if (k != null) { m = keyed[k]; if (m && (m.nodeName !== t.nodeName || used.has(m))) m = null; }
    else if (ref && keyOf(ref) == null && ref.nodeName === t.nodeName) m = ref;
    if (m) {
      if (m !== ref) from.insertBefore(m, ref); else ref = ref.nextSibling;
      used.add(m); morphNode(m, t);
    } else { used.add(t); from.insertBefore(t, ref); }
  });
  Array.prototype.slice.call(from.childNodes).forEach(function (n) { if (!used.has(n)) from.removeChild(n); });
}
function patch(el, html) { var tmp = el.cloneNode(false); tmp.innerHTML = html; morphChildren(el, tmp); }

/* ---------- เส้นทางและโครงหน้า ---------- */
var ICON = {
  board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 12h18"/>',
  players: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17.5" cy="9" r="2.4"/><path d="M17 14.2c2.5.2 4.5 2.2 4.5 4.8"/>',
  bills: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  history: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M9 20h6"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  home: '<path d="M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1V11z"/>',
  signup: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/>',
  members: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.100 7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  live: '<circle cx="12" cy="12" r="2.2"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>'
};
ICON.login = ICON.lock; ICON.me = ICON.members;
var TITLE = { home: 'หน้าแรก', signup: 'ลงชื่อ', members: 'สมาชิก', profit: 'ต้นทุนและกำไร', board: 'สนามและคิว', players: 'ผู้เล่น', bills: 'ค่าใช้จ่าย', history: 'ผลแข่ง', live: 'สนาม', setup: 'ตั้งค่า', more: 'เพิ่มเติม', login: 'ผู้จัดเข้าสู่ระบบ', me: 'ฉัน' };
function titleOf(r) {
  if (r.indexOf('me-') !== 0) return TITLE[r] || '';
  var id = r.slice(3), me = myRef();
  return me && me.id === id ? 'ฉัน' : S.players[id] ? pname(id) : 'ผู้เล่น';
}
function route() {
  var h = (location.hash || '').replace(/^#/, ''), def = S.canEdit ? 'board' : 'home';
  if (!h) return def;
  if (h.indexOf('me-') === 0) return h;
  if (h === 'me') return 'me';
  if (['board', 'players', 'bills', 'setup', 'more', 'profit'].indexOf(h) >= 0) return S.canEdit ? h : 'home';
  if (h === 'login') return S.canEdit ? def : 'login';
  if (['live', 'history', 'home', 'signup', 'members'].indexOf(h) >= 0) return h;
  return def;
}
function tabsFor() {
  return S.canEdit ? [['home', 'หน้าแรก'], ['board', 'สนามและคิว'], ['players', 'ผู้เล่น'], ['bills', 'ค่าใช้จ่าย'], ['history', 'ผลแข่ง'], ['more', 'เพิ่มเติม']] : [['home', 'หน้าแรก'], ['live', 'สนาม'], ['history', 'ผลแข่ง'], ['me', 'ฉัน']];
}
function activeTab(r) {
  if (S.canEdit) return ['home', 'board', 'players', 'bills', 'history'].indexOf(r) >= 0 ? r : 'more';
  if (r.indexOf('me-') === 0) { var me = myRef(); return me && me.id === r.slice(3) ? 'me' : 'live'; }
  return r === 'members' ? 'history' : r;
}
function tabbarHtml(r) {
  var cur = activeTab(r);
  return '<div class="tabs-in">' + tabsFor().map(function (t) { return '<a href="#' + t[0] + '"' + (cur === t[0] ? ' aria-current="page"' : '') + ' data-key="t' + t[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[t[0]] + '</svg><span>' + t[1] + '</span></a>'; }).join('') + '</div>';
}
function navHtml(r) {
  var title = titleOf(r);
  return '<a class="nbrand" href="#" style="text-decoration:none;color:inherit" data-key="nb"><img src="' + IMG.logo + '" alt="Dukdik Badminton"><span>Dukdik</span></a><span class="ntitle">' + esc(title) + '</span><div class="nright"></div>';
}
function viewMore() {
  return '<section class="sec"><div class="card menu"><a href="#profit">ต้นทุนและกำไร</a><button data-act="logout">ออกจากระบบ <small>' + esc((S.user && S.user.email) || '') + '</small></button></div></section>';
}
function viewLogin() {
  return '<section class="sec card login"><img class="seal" src="' + IMG.logo + '" alt=""><h2>ผู้จัดเข้าสู่ระบบ</h2>' +
    '<p class="muted" style="margin:0;text-align:center">สำหรับผู้จัดก๊วน ใช้อีเมลและรหัสผ่านที่ผู้ดูแลให้ ผู้เล่นไม่ต้องใช้หน้านี้</p>' +
    '<label class="fld">อีเมล<input id="lg-email" type="email" autocomplete="username" inputmode="email" autocapitalize="off"></label>' +
    '<label class="fld">รหัสผ่าน<input id="lg-pass" type="password" autocomplete="current-password"></label>' +
    '<p id="lg-err" class="hint bad" role="alert" style="margin:0" data-keep>' + esc(S.loginMsg) + '</p>' +
    '<div class="row"><button class="btn primary" data-act="login">เข้าสู่ระบบ</button><button class="btn sm ghost" data-act="reset-pw">ลืมรหัสผ่าน</button></div></section>';
}
function pageHtml(r) {
  var c = cfg(), stale = c.day !== todayKey();
  var body = r === 'home' ? (isPoster(r) ? viewPoster() : viewHome()) : r === 'signup' ? viewSignup() : r === 'members' ? viewMembers() : r === 'me' ? viewMeTab() : r === 'profit' ? viewProfit() : r === 'login' ? viewLogin() : r === 'board' ? viewBoard() : r === 'players' ? viewPlayers() : r === 'bills' ? viewBills() : r === 'setup' ? viewSetup() : r === 'more' ? viewMore() : r === 'history' ? viewHistory() : r.indexOf('me-') === 0 ? viewMe(r.slice(3)) : viewLive();
  var notes = '';
  if (S.wfail) notes += '<div class="banner fail" role="alert" data-key="wfail"><span><b>บันทึกไม่สำเร็จ</b> ' + esc(S.wfail.msg) + '</span><button class="btn sm" data-act="retry">ลองอีกครั้ง</button><button class="btn sm ghost" data-act="dismiss-fail">ปิด</button></div>';
  if (S.slow) notes += '<div class="banner info">ยังเชื่อมต่อข้อมูลไม่ได้ สิ่งที่เห็นอาจไม่ใช่ข้อมูลล่าสุด</div>';
  if (S.err) notes += '<div class="banner crit">การเชื่อมต่อข้อมูลหยุดลง (' + esc(S.err) + ') ลองรีเฟรชหน้านี้</div>';
  if (S.canEdit && stale) notes += '<div class="banner info resetbar"><span>ก๊วน ' + esc(fmtDay(c.day)) + '</span><button class="btn sm ' + (ui.confirm === 'newday' ? 'danger' : 'primary') + '" data-act="newday">' + (ui.confirm === 'newday' ? 'ยืนยัน Reset' : 'Reset ก๊วน') + '</button></div>';
  var title = titleOf(r);
  var sub = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (S.canEdit ? ' · ผู้จัด' : '');
  var foot = S.canEdit || r === 'login' ? '' : '<footer class="foot' + (r === 'home' ? ' hf' : '') + '"><a href="#login">สำหรับผู้จัด</a></footer>';
  if (isPoster(r)) return notes + body;
  if (r === 'home') return notes + body + foot;
  return '<h1 class="largetitle">' + esc(title) + '</h1><p class="subtitle">' + sub + '</p><div id="alert" data-keep></div>' + notes + body + foot;
}
var lastRoute = null;
function paint(r) {
  document.body.classList.toggle('poster-on', isPoster(r));
  patch($navbar, navHtml(r));
  patch($tabbar, tabbarHtml(r));
  patch($page, pageHtml(r));
  syncSheet();
  tick();
}
function render() {
  cleanDrafts();
  if (ui.cm && (!S.matches[ui.cm] || S.matches[ui.cm].status !== 'playing')) ui.cm = null;
  if (ui.qm && (!S.matches[ui.qm] || S.matches[ui.qm].status !== 'queued')) ui.qm = null;
  if (!S.canEdit) { ui.cm = null; ui.qm = null; ui.pk = null; }
  if (ui.pk && ((ui.pk.ctx === 'qd' && !ui.qd) || (ui.pk.ctx === 'draft' && !ui.drafts[ui.pk.n]))) ui.pk = null;
  var r = route();
  // จำหน้าส่วนตัวที่เปิดล่าสุดไว้ในเครื่อง: ลิงก์ที่เปิดตอนเข้าเว็บ หรือถ้ายังไม่เคยจำใคร (ไม่ทับคนเดิมเมื่อกดดูชื่ออื่น)
  if (r.indexOf('me-') === 0 && !S.canEdit && (!rememberedId() || lastRoute === null)) setRemembered(r.slice(3));
  if (r === 'history') loadHist();
  if (lastRoute !== null && r !== lastRoute) {
    lastRoute = r; ui.confirm = null;
    var go = function () { paint(r); window.scrollTo(0, 0); onScroll(); };
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !reduce) { try { document.startViewTransition(go); } catch (e) { go(); } }
    else { go(); $page.style.animation = 'none'; void $page.offsetWidth; $page.style.animation = ''; }
  } else { lastRoute = r; paint(r); }
}
var rq = false;
function sched() { if (rq) return; rq = true; requestAnimationFrame(function () { rq = false; render(); }); }
function onScroll() { $navbar.classList.toggle('scrolled', window.scrollY > 56); }
window.addEventListener('scroll', onScroll, { passive: true });

/* ---------- เสียงเตือน/แถบเตือน/ตัวจับเวลา (อัปเดตเฉพาะตัวเลข) ---------- */
function beep(level) {
  if (!ui.sound || !audio) return;
  try { var o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = level === 'crit' ? 880 : 620; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(0.12, audio.currentTime); o.start(); o.stop(audio.currentTime + 0.35); } catch (e) {}
}
var lastAlert = null;
function updateAlert() {
  var el = document.getElementById('alert'); if (!el) return;
  var html = '';
  if (S.canEdit) {
    var now = Date.now(), c = cfg();
    var list = waitList().map(function (id) { return { id: id, ms: now - S.checkins[id].waitingSince }; }).filter(function (x) { return x.ms >= c.warnMin * 60000; }).sort(function (a, b) { return b.ms - a.ms; });
    var keep = {};
    list.forEach(function (x) { var lv = x.ms >= c.redMin * 60000 ? 2 : 1; keep[x.id] = 1; if ((alerted[x.id] || 0) < lv) { alerted[x.id] = lv; if (alertInit) beep(lv === 2 ? 'crit' : 'warn'); } });
    Object.keys(alerted).forEach(function (id) { if (!keep[id]) delete alerted[id]; });
    if (S.mode === 'live' && S.cfgLoaded) alertInit = true;
    if (list.length) {
      var crit = list.some(function (x) { return x.ms >= c.redMin * 60000; });
      html = '<div class="banner ' + (crit ? 'crit' : 'warn') + '"><b>' + (crit ? 'รอนานมาก' : 'รอนาน') + ' ' + list.length + ' คน</b> ' + list.map(function (x) { return esc(pname(x.id)) + ' ' + Math.floor(x.ms / 60000) + ' นาที'; }).join(' · ') + ' ไปที่คิวรอเพื่อจัดลงสนาม</div>';
    }
  }
  if (html !== lastAlert || !el.firstChild !== !html) { el.innerHTML = html; lastAlert = html; }
}
function tick() {
  var now = Date.now();
  document.querySelectorAll('[data-since]').forEach(function (el) {
    var ms = Math.max(0, now - (+el.dataset.since)), t = fmtDur(ms);
    if (el.textContent !== t) el.textContent = t;
    if (el.dataset.kind === 'wait') { var lv = waitLv(ms); if (el.dataset.lv !== lv) el.dataset.lv = lv; }
  });
  updateAlert();
}
setInterval(tick, 1000);

/* ---------- events ---------- */
function afterConfirm(key) { ui.confirm = key; render(); setTimeout(function () { if (ui.confirm === key) { ui.confirm = null; sched(); } }, 4000); }
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]'); if (!el || el.matches('input,select,textarea')) return;
  var a = el.dataset.act, id = el.dataset.id, n = +el.dataset.n, mid = el.dataset.m;
  lastClicked = el;
  if (a === 'auto') { autoDraft(n); render(); }
  else if (a === 'reroll') { autoDraft(n); render(); }
  else if (a === 'auto-all') { for (var i = 1; i <= cfg().courts; i++) if (!courtMatch(i) && !ui.drafts[i]) autoDraft(i, true); render(); }
  else if (a === 'draft-cancel') { delete ui.drafts[n]; render(); }
  else if (a === 'send') startMatch(n);
  else if (a === 'shut') { var so = ui.score[mid] || (ui.score[mid] = {}), cur = so.s == null ? 1 : +so.s; so.s = Math.min(99, Math.max(0, cur + (+el.dataset.d))); render(); }
  else if (a === 'qnew') { ui.qd = newQd(n); var g0 = proposeGroup(waitList()); if (g0) { ui.qd.A = g0.A; ui.qd.B = g0.B; } render(); }
  else if (a === 'qmenu') { ui.qm = mid; ui.confirm = null; render(); }
  else if (a === 'cm-open') { ui.cm = mid; ui.confirm = null; render(); }
  else if (a === 'qm-edit') { var qm = S.matches[mid]; if (qm) { ui.qm = null; ui.qd = { id: mid, court: qm.court, A: qm.teamA.slice(), B: qm.teamB.slice() }; render(); } }
  else if (a === 'qup') moveQueue(mid, -1);
  else if (a === 'qdown') moveQueue(mid, 1);
  else if (a === 'qstart') startQueued(mid);
  else if (a === 'qm-del') { if (ui.confirm === 'qdel:' + mid) { ui.confirm = null; ui.qm = null; removeQueue(mid); render(); } else afterConfirm('qdel:' + mid); }
  else if (a === 'qd-save') saveQd();
  else if (a === 'qd-auto') { var g1 = ui.qd && proposeGroup(waitList()); if (g1) { ui.qd.A = g1.A; ui.qd.B = g1.B; render(); } else toast('ยังแนะนำไม่ได้ ต้องมีคนรอที่ยังไม่อยู่ในคิว 4 คนที่มือใกล้กัน'); }
  else if (a === 'checkin-su') checkInMany(signupsOf(cfg().day).map(function (x) { return x.pid; }));
  else if (a === 'su-admin') {
    var dd = el.dataset.d, pp = id;
    if (need() && S.players[pp] && !S.signups[dd + '_' + pp]) {
      var tmA = ui.suT[dd] || '', rec = { day: dd, pid: pp, at: Date.now(), by: 'admin' };
      if (tmA) rec.time = tmA;
      W(function () { return db.doc('signups/' + dd + '_' + pp).set(rec); });
      toast('ลงชื่อ ' + pname(pp) + ' แล้ว' + (tmA ? ' · มา ' + tmA : ''));
      ui.suq[dd] = ''; render();   // ล้างช่องค้นหาแต่ให้โฟกัสอยู่ในช่อง พิมพ์ชื่อถัดไปต่อได้เลย
      var qi = document.getElementById('suq-' + dd); if (qi) { qi.value = ''; qi.focus({ preventScroll: true }); }
    }
  }
  else if (a === 'su-t') { ui.suT[el.dataset.d] = el.dataset.t; render(); }
  else if (a === 'su-del') { if (need()) { var dd2 = el.dataset.d, pp2 = id; W(function () { return db.doc('signups/' + dd2 + '_' + pp2).delete(); }); } }
  else if (a === 'sd-toggle') { if (need()) { var dk = el.dataset.d, cu = S.signupDays[dk], nx = !(cu && cu.open); S.signupDays[dk] = { date: dk, open: nx }; sched(); W(function () { return db.doc('signupDays/' + dk).set({ date: dk, open: nx }); }); } }
  else if (a === 'qr-clear') clubSet('qrUrl', '');
  else if (a === 'end') endMatch(mid, false);
  else if (a === 'end-next') endMatch(mid, true);
  else if (a === 'undo-end') undoEnd();
  else if (a === 'me-clear') { setRemembered(''); render(); }
  else if (a === 'me-set') { setRemembered(id); render(); }
  else if (a === 'retry') { var rf = S.wfail && S.wfail.fn; S.wfail = null; render(); if (rf) W(rf); }
  else if (a === 'dismiss-fail') { S.wfail = null; render(); }
  else if (a === 'cancel') { if (ui.confirm === 'cancel:' + mid) { ui.confirm = null; ui.cm = null; cancelMatch(mid); render(); } else afterConfirm('cancel:' + mid); }
  else if (a === 'rest') setStatus(id, 'rest');
  else if (a === 'resume') setStatus(id, 'waiting');
  else if (a === 'done') setStatus(id, 'done');
  else if (a === 'checkin') checkIn(id);
  else if (a === 'uncheckin') { if (need()) W(function () { return db.doc('checkins/' + id).delete(); }); }
  else if (a === 'rq-open') { ui.rq = []; ui.rqq = ''; render(); }
  else if (a === 'rq-close') { ui.rq = null; render(); }
  else if (a === 'rq-pick') { if (ui.rq) { var ix = ui.rq.indexOf(id); if (ix >= 0) ui.rq.splice(ix, 1); else if (ui.rq.length < 3) ui.rq.push(id); else toast('เลือกได้สูงสุด 3 คน'); render(); } }
  else if (a === 'rq-send' || a === 'rq-cancel') {
    var me4 = myRef(); if (!db || !me4) return;
    var rk = todayKey() + '_' + me4.id;
    if (a === 'rq-send') { if (!ui.rq || !ui.rq.length) return; var w4 = ui.rq.slice(); ui.rq = null; W(function () { return db.doc('requests/' + rk).set({ pid: me4.id, with: w4, day: todayKey(), at: Date.now() }); }); toast('ส่งคำขอให้ผู้จัดแล้ว'); }
    else { W(function () { return db.doc('requests/' + rk).delete(); }); toast('ยกเลิกคำขอแล้ว'); }
    render();
  }
  else if (a === 'rq-del') { if (need()) W(function () { return db.doc('requests/' + id).delete(); }); }
  else if (a === 'rq-q') {
    var rq = S.requests[id]; if (!rq || !need()) return;
    var g5 = [rq.pid].concat(rq.with).filter(function (x, i, arr) { return S.players[x] && arr.indexOf(x) === i; }).slice(0, 4);
    if (g5.length < 4) { var Lr = lvIdx(S.players[rq.pid].level); waitList().filter(function (x) { return g5.indexOf(x) < 0; }).sort(function (a5, b5) { return Math.abs(lvIdx(S.players[a5].level) - Lr) - Math.abs(lvIdx(S.players[b5].level) - Lr); }).slice(0, 4 - g5.length).forEach(function (x) { g5.push(x); }); }
    ui.qd = newQd(bestCourt()); ui.qd.rq = id;
    if (g5.length === 4) { var sp5 = splitTeams(g5); ui.qd.A = sp5[0].slice(); ui.qd.B = sp5[1].slice(); }
    else { ui.qd.A = [g5[0] || '', g5[1] || '']; ui.qd.B = [g5[2] || '', g5[3] || '']; }
    render();
  }
  else if (a === 'free') { if (need()) { var fr = !S.checkins[id].free; W(function () { return db.doc('checkins/' + id).update({ free: fr, paid: false }); }); toast(fr ? 'ไม่คิดเงินคนนี้แล้ว' : 'กลับมาคิดเงินแล้ว'); } }
  else if (a === 'bill-out') { if (ui.confirm !== 'out:' + id) { afterConfirm('out:' + id); return; } ui.confirm = null; if (need()) W(function () { return db.doc('checkins/' + id).delete(); }); toast('ลบออกจากบิลแล้ว'); }
  else if (a === 'fh') { ui.fh = ui.fh === el.dataset.d ? null : el.dataset.d; render(); }
  else if (a === 'fh-ns') { fixNoShow(el.dataset.d, +el.dataset.v); }
  else if (a === 'paid') { if (need()) { var pd = !S.checkins[id].paid; W(function () { return db.doc('checkins/' + id).update({ paid: pd }); }); } }
  else if (a === 'copy-link') copy(playerLink(id), 'คัดลอกลิงก์ส่วนตัวแล้ว');
  else if (a === 'copy-bill') copy(billText(id), 'คัดลอกยอดแล้ว');
  else if (a === 'copy-all') { var ids = Object.keys(S.checkins).filter(function (x) { return S.players[x]; }).sort(byName), tot = 0; var lines = ids.map(function (x) { tot += bill(x).total; return billText(x); }); copy(lines.join('\n') + '\nรวม ' + tot + ' บาท', 'คัดลอกสรุปแล้ว'); }
  else if (a === 'new-player') { ui.editor = { id: null, name: '', nick: '', level: cfg().levels[0], photo: '', mascot: 0 }; render(); }
  else if (a === 'edit-player') { var p = S.players[id]; ui.editor = { id: id, name: p.name, nick: p.nick || '', level: p.level, photo: p.photo || '', mascot: p.mascot || 0 }; render(); }
  else if (a === 'pk-open') { ui.pk = { ctx: el.dataset.ctx, n: n, t: el.dataset.t, i: +el.dataset.i, id: id, q: '' }; render(); }
  else if (a === 'pk-pick') pkApply(id || '');
  else if (a === 'pk-close') { ui.pk = null; render(); }
  else if (a === 'cancel-edit') { if (ui.pk) ui.pk = null; else { ui.editor = null; ui.qd = null; ui.cm = null; ui.qm = null; } render(); }
  else if (a === 'pick-mascot') { if (ui.editor) { ui.editor.mascot = n; render(); } }
  else if (a === 'clear-photo') { if (ui.editor) { ui.editor.photo = ''; render(); } }
  else if (a === 'copy-board') copy(boardText(), 'คัดลอกสรุปคิวแล้ว วางในกลุ่ม LINE ได้เลย');
  else if (a === 'save-player') {
    var ed = ui.editor; if (!ed) return;
    if (!need()) return;
    if (!ed.name.trim()) { toast('กรุณาใส่ชื่อผู้เล่น'); return; }
    var data = { name: ed.name.trim(), nick: ed.nick.trim(), level: ed.level, photo: ed.photo, mascot: ed.mascot || 0 };
    var pid = ed.id || 'p' + Math.random().toString(36).slice(2, 8), isNew = !ed.id;
    ui.editor = null; render();
    W(function () { return isNew ? db.doc('players/' + pid).set(Object.assign({ createdAt: Date.now() }, data)) : db.doc('players/' + pid).update(data); });
  }
  else if (a === 'del-player') { if (ui.confirm === 'del:' + id) { ui.confirm = null; if (need()) W(function () { var b = db.batch(); b.delete(db.doc('checkins/' + id)); b.delete(db.doc('players/' + id)); return b.commit(); }); } else afterConfirm('del:' + id); }
  else if (a === 'sound') { ui.sound = !ui.sound; if (ui.sound) { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (x) {} beep('warn'); } render(); }
  else if (a === 'hv') { ui.hv = el.dataset.k; if (route() !== 'history') location.hash = '#history'; else render(); }
  else if (a === 'lb') { ui.lb = el.dataset.k; render(); }
  else if (a === 'more-m') { ui.histN += 60; render(); }
  else if (a === 'su-self' || a === 'su-unself' || a === 'su-precheck' || a === 'su-precheck-cancel' || a === 'ci-self') {
    var me2 = myRef(); if (!db) return; if (!me2) { location.hash = '#me'; return; }
    var pid = me2.id, dd3 = el.dataset.d || todayKey(), key = dd3 + '_' + pid;
    if (a === 'su-self') { W(function () { return db.doc('signups/' + key).set({ day: dd3, pid: pid, at: Date.now(), by: 'self', time: el.dataset.t || '20.00' }); }); toast('ลงชื่อแล้ว'); }
    else if (a === 'su-unself') { W(function () { return db.doc('signups/' + key).delete(); }); toast('ยกเลิกแล้ว'); }
    else if (a === 'su-precheck' || a === 'su-precheck-cancel') {
      var signup = S.signups[key];
      if (!signup || dd3 <= todayKey()) { toast('ยืนยันล่วงหน้าได้เฉพาะวันที่ลงชื่อไว้และยังมาไม่ถึง'); return; }
      if (a === 'su-precheck') {
        var confirmedAt = Date.now();
        signup.precheckedAt = confirmedAt;
        W(function () { return db.doc('signups/' + key).update({ precheckedAt: confirmedAt }); });
        toast('ยืนยันมาแล้ว · เช็กอินเข้าคิวได้ในวันลงชื่อ');
      } else {
        delete signup.precheckedAt;
        W(function () { return db.doc('signups/' + key).update({ precheckedAt: firebase.firestore.FieldValue.delete() }); });
        toast('ยกเลิกการยืนยันล่วงหน้าแล้ว');
      }
      sched();
    }
    else { var t2 = Date.now(); W(function () { return db.doc('checkins/' + pid).set({ id: pid, status: 'waiting', since: t2, waitingSince: t2, paid: false, day: todayKey(), by: 'self' }); }); toast('เช็กอินแล้ว'); }
  }
  else if (a === 'fv') { ui.fv = el.dataset.k; render(); }
  else if (a === 'fm') { ui.fm = el.dataset.k; render(); }
  else if (a === 'fy') { ui.fy = +el.dataset.k; render(); }
  else if (a === 'set-tog') { ui.setOpen = !ui.setOpen; }
  else if (a === 'newday') {
    if (ui.confirm !== 'newday') { afterConfirm('newday'); return; }
    ui.confirm = null; if (!need()) return; ui.drafts = {};
    // เริ่มวันใหม่: ล้างเช็กอิน + ยกเลิกเกมที่ค้างอยู่ (เปลี่ยนสถานะ ไม่ลบ) ประวัติแมตช์ทุกเกมเก็บไว้
    W(function () {
      var b = db.batch();
      var fo = finCalc(cfg().day);
      if (fo.players || fo.doneGames) b.set(db.doc('finance/' + fo.day), finSnap(fo), { merge: true });   // เก็บสรุปกำไรของวันเดิมก่อนล้างเช็กอิน
      b.set(db.doc('config/main'), Object.assign({}, cfg(), S.config || {}, { day: todayKey() }));
      Object.values(S.matches).forEach(function (m) { if (m.status === 'playing' || m.status === 'queued') b.update(db.doc('matches/' + m.id), { status: 'cancelled', endedAt: Date.now() }); });
      Object.keys(S.checkins).forEach(function (k) { if (S.checkins[k].day !== todayKey()) b.delete(db.doc('checkins/' + k)); });   // คนที่เช็กอินเองวันนี้แล้วไม่ถูกล้าง
      return b.commit();
    }); render(); toast('เริ่มก๊วนวันใหม่แล้ว');
  }
  else if (a === 'login') doLogin();
  else if (a === 'logout') doLogout();
  else if (a === 'reset-pw') {
    var em = ((document.getElementById('lg-email') || {}).value || '').trim();
    if (!em) { loginErr('กรอกอีเมลก่อน แล้วกดลืมรหัสผ่านอีกครั้ง'); return; }
    if (!auth) return;
    auth.sendPasswordResetEmail(em).then(function () { loginErr('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว'); }, function (x) { loginErr(authMsg(x)); });
  }
});
document.addEventListener('input', function (e) {
  var el = e.target, a = el.dataset && el.dataset.act;
  if (a === 'score') { var o = ui.score[el.dataset.m] || (ui.score[el.dataset.m] = {}), dv = el.value.replace(/\D/g, '').slice(0, 2); if (dv !== el.value) el.value = dv; o[el.dataset.k] = dv; sched(); }
  else if (a === 'ed' && ui.editor) ui.editor[el.dataset.k] = el.value;
  else if (a === 'search') { ui.search = el.value; render(); }
  else if (a === 'msearch') { ui.msearch = el.value; render(); }
  else if (a === 'suq') { ui.suq[el.dataset.d] = el.value; render(); }
  else if (a === 'bq') { ui.bq = el.value; render(); }
  else if (a === 'pq') { ui.pq = el.value; render(); }
  else if (a === 'rkq') { ui.rkq = el.value; render(); }
  else if (a === 'rqq') { ui.rqq = el.value; render(); }
  else if (a === 'pkq') { if (ui.pk) { ui.pk.q = el.value; render(); } }
});
document.addEventListener('change', function (e) {
  var el = e.target, a = el.dataset && el.dataset.act;
  if (a === 'qd-court') { if (ui.qd) { ui.qd.court = +el.value; render(); } }
  else if (a === 'fin') { var fv = el.value === '' ? 0 : parseFloat(el.value); if (isNaN(fv) || fv < 0) { toast('กรุณาใส่ตัวเลข'); render(); return; } finSave(el.dataset.k, fv); }
  else if (a === 'club') {
    var ck = el.dataset.k, cv = el.value.trim();
    if ((ck === 'mapUrl' || ck === 'lineUrl') && cv && !safeUrl(cv)) { toast('ลิงก์ต้องขึ้นต้นด้วย https://'); render(); return; }
    if (ck === 'qrUrl' && cv && !safeImg(cv)) { toast('ลิงก์รูปต้องขึ้นต้นด้วย https://'); render(); return; }
    if (ck === 'qrUrl' && !cv && /^data:/.test(club().qrUrl || '')) return;
    clubSet(ck, cv);
  } else if (a === 'qrfile') {
    var qf = el.files && el.files[0]; if (!qf) return;
    readQr(qf).then(function (u) { clubSet('qrUrl', u); toast('อัปโหลด QR แล้ว'); }, function (x) { toast(x && x.message === 'big' ? 'รูป QR ใหญ่เกินไป (เกิน ~200KB) ลองรูปที่เล็กลง' : 'อ่านรูปไม่สำเร็จ ลองรูปอื่น'); });
  } else if (a === 'lvl') { if (need()) { var pid = el.dataset.id, v = el.value; W(function () { return db.doc('players/' + pid).update({ level: v }); }); } }
  else if (a === 'cfg') {
    var k = el.dataset.k, v2;
    if (k === 'levels') { v2 = el.value.split(',').map(function (s) { return s.trim(); }).filter(function (s, ix, arr) { return s && arr.indexOf(s) === ix; }); if (v2.length < 2) { toast('ต้องมีระดับมืออย่างน้อย 2 ระดับ'); render(); return; } }
    else { v2 = Math.round(+el.value); if (isNaN(v2) || v2 < 0) { toast('กรุณาใส่ตัวเลข'); render(); return; } if (k === 'courts') v2 = Math.min(12, Math.max(1, v2)); }
    cfgSet(k, v2);
  } else if (a === 'photo') {
    var f = el.files && el.files[0]; if (!f || !ui.editor) return;
    readPhoto(f).then(function (url) { ui.editor.photo = url; render(); }, function () { toast('อ่านรูปไม่สำเร็จ ลองรูปอื่น'); });
  }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && e.target && e.target.id === 'lg-pass') doLogin();
  if (e.key === 'Escape' && sheetKind()) { if (ui.pk) ui.pk = null; else { ui.editor = null; ui.qd = null; ui.cm = null; ui.qm = null; } render(); }
  if (e.key === 'Tab' && sheetKind()) {
    var sh = $sheet.querySelector('.sheet'); if (!sh) return;
    var f = Array.prototype.filter.call(sh.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])'), function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === sh)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  }
});
window.addEventListener('hashchange', function () { render(); });

/* ---------- login ผู้จัด (Firebase Auth อีเมล+รหัสผ่าน ไม่มีปุ่มสมัคร) ---------- */
function loginErr(t) { S.loginMsg = t; var el = document.getElementById('lg-err'); if (el) el.textContent = t; else toast(t); }
function authMsg(e) {
  var c = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
  if (/too-many-requests/.test(c)) return 'ลองผิดหลายครั้งเกินไป รอสักครู่แล้วลองใหม่';
  if (/network/.test(c)) return 'เชื่อมต่ออินเทอร์เน็ตไม่ได้';
  return 'เข้าสู่ระบบไม่สำเร็จ (' + (c || 'error') + ')';
}
function doLogin() {
  var email = (document.getElementById('lg-email') || {}).value || '', pass = (document.getElementById('lg-pass') || {}).value || '';
  if (!auth) { loginErr('ยังเชื่อมต่อระบบไม่ได้'); return; }
  if (!email.trim() || !pass) { loginErr('กรอกอีเมลและรหัสผ่านก่อน'); return; }
  loginErr('กำลังเข้าสู่ระบบ…');
  auth.signInWithEmailAndPassword(email.trim(), pass).then(function () { S.loginMsg = ''; }, function (e) { loginErr(authMsg(e)); });
}
function doLogout() { if (auth) auth.signOut().then(function () { location.hash = '#home'; }); }
var unsubF = null;
function subFin() {
  if (unsubF || !db) return;
  unsubF = db.collection('finance').orderBy('day', 'desc').limit(45).onSnapshot(function (snap) { var o = {}; snap.docs.forEach(function (d) { o[d.id] = Object.assign({ id: d.id }, d.data()); }); S.finance = o; S.finErr = false; sched(); }, function () { S.finErr = true; sched(); });
}
function unsubFin() { if (unsubF) { unsubF(); unsubF = null; } S.finance = {}; S.finErr = false; }
function onUser(u) {
  S.user = u; S.authReady = true; unsubFin();
  if (!u) { S.canEdit = false; sched(); return; }
  // เลิกใช้การเข้าสู่ระบบด้วย Google แล้ว: ออกเฉพาะเซสชันที่เข้าด้วย Google จริง
  // (เดิมเช็ก providerData ทำให้บัญชีที่เคยผูก Google แต่ล็อกอินด้วยรหัสผ่าน ถูกเด้งออกเงียบๆ ค้างที่ "กำลังเข้าสู่ระบบ…")
  u.getIdTokenResult().then(function (tk) {
    if (tk.signInProvider === 'google.com') { S.canEdit = false; loginErr('เข้าด้วย Google ไม่ได้แล้ว ใช้อีเมลและรหัสผ่าน'); auth.signOut(); sched(); return null; }
    return db.doc('admins/' + u.uid).get();
  }).then(function (s) {
    if (!s) return;
    if (s.exists) {
      S.canEdit = true; S.loginMsg = '';
      if (location.hash === '#login' || location.hash === '') location.hash = '#board';
      ensureConfig(); subFin();
    } else {
      S.canEdit = false; S.loginMsg = 'บัญชีนี้ยังไม่ได้รับสิทธิ์ผู้จัด ติดต่อผู้ดูแลระบบ'; loginErr(S.loginMsg);
      auth.signOut();
    }
    sched();
  }).catch(function () { S.canEdit = false; S.loginMsg = 'ตรวจสิทธิ์ผู้จัดไม่สำเร็จ ลองใหม่'; loginErr(S.loginMsg); auth.signOut(); sched(); });
}
function ensureConfig() {
  // ฐานข้อมูลเริ่มว่าง: ผู้จัดคนแรกที่ล็อกอินสร้างค่าตั้งต้น (ไม่มีข้อมูลผู้เล่น)
  if (S.canEdit && S.cfgLoaded && !S.config && !S.cfgInit) { S.cfgInit = true; W(function () { return db.doc('config/main').set(Object.assign({}, DEF, { day: todayKey() })); }); }
}

/* ---------- data: Firestore (ฟังสดครั้งเดียวตอนเริ่ม ไม่สร้างซ้ำตอนเปลี่ยนแท็บ) ---------- */
var unsubM = null, mDay = null;
function mergeM() { S.matches = Object.assign({}, S.mhist, S.mday); }
function subMatches() {
  var d = cfg().day; if (d === mDay) return;
  mDay = d; if (unsubM) unsubM(); S.mday = {}; mergeM();
  unsubM = db.collection('matches').where('day', '==', d).onSnapshot(function (snap) { var o = {}; snap.docs.forEach(function (x) { o[x.id] = Object.assign({ id: x.id }, x.data()); }); S.mday = o; S.mdayLoaded = true; mergeM(); got(snap); sched(); }, err);
}
function loadHist() {
  if (!db || S.histLoading || Date.now() - S.histAt < 5 * 60000) return;
  S.histLoading = true; S.histAt = Date.now();
  db.collection('matches').orderBy('startedAt', 'desc').limit(400).get().then(function (snap) {
    var o = {}; snap.docs.forEach(function (x) { o[x.id] = Object.assign({ id: x.id }, x.data()); });
    S.mhist = o; mergeM(); S.histLoading = false; sched();
  }, function (e) { S.histLoading = false; S.histAt = 0; err(e); });
}
var unsubSu = null, unsubSd = null, suKey = null, quiet = function () {};
function subSignups() {
  var k = minSuDay(); if (k === suKey || !db) return;
  suKey = k; if (unsubSu) unsubSu(); if (unsubSd) unsubSd();
  var fillBy = function (key) { return function (snap) { var o = {}; snap.docs.forEach(function (d) { o[d.id] = Object.assign({ id: d.id }, d.data()); }); S[key] = o; sched(); }; };
  unsubSu = db.collection('signups').where('day', '>=', k).onSnapshot(fillBy('signups'), quiet);
  unsubSd = db.collection('signupDays').where('date', '>=', k).onSnapshot(fillBy('signupDays'), quiet);
  if (unsubRq) unsubRq();
  unsubRq = db.collection('requests').where('day', '>=', k).onSnapshot(fillBy('requests'), quiet);
}
var unsubRq = null;
var slowTimer = null;
function got(snap) { if (!snap.metadata.fromCache) { clearTimeout(slowTimer); if (S.slow) { S.slow = false; } } }
function err(e) { clearTimeout(slowTimer); S.err = (e && e.code) || 'error'; sched(); }
function subscribe() {
  slowTimer = setTimeout(function () { S.slow = true; sched(); }, 10000);
  var fill = function (key) { return function (snap) { var o = {}; snap.docs.forEach(function (d) { o[d.id] = Object.assign({ id: d.id }, d.data()); }); S[key] = o; got(snap); sched(); }; };
  db.doc('config/main').onSnapshot({ includeMetadataChanges: true }, function (s) { S.config = s.exists ? s.data() : null; if (!s.metadata.fromCache) S.cfgLoaded = true; got(s); subMatches(); subSignups(); ensureConfig(); sched(); }, err);
  db.doc('config/club').onSnapshot(function (s) { S.club = s.exists ? s.data() : null; sched(); }, quiet);
  db.collection('players').onSnapshot(function (snap) { fill('players')(snap); S.playersLoaded = true; sched(); }, err);
  db.collection('checkins').onSnapshot(fill('checkins'), err);
}
function connect() {
  if (!window.firebase || !window.FIREBASE_CONFIG) { S.err = 'โหลดระบบไม่สำเร็จ'; render(); return; }
  firebase.initializeApp(window.FIREBASE_CONFIG);
  db = firebase.firestore();
  auth = firebase.auth();
  // โหมดทดสอบ: เปิดจาก localhost พร้อม ?emu=1 จะต่อ Firebase Emulator แทนระบบจริง (ไม่มีผลกับเว็บจริง)
  if (location.hostname === 'localhost' && /[?&]emu=1/.test(location.search)) { db.useEmulator('127.0.0.1', 8080); auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }
  else {
    // iOS Safari บางครั้งค้าง (IndexedDB ไม่ตอบ) ทำให้หน้าสนามค้างที่กล่องโหลดไม่จบ: ถ้า 8 วินาทียังไม่ได้รายชื่อผู้เล่น ให้โหลดหน้าใหม่ 1 ครั้งแบบไม่ใช้แคชออฟไลน์
    var noP = false; try { noP = sessionStorage.getItem('dd_nopersist') === '1' || /[?&]np=1/.test(location.search); } catch (e) {}
    try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}
    if (!noP) {
      try { db.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}
      setTimeout(function () { if (!S.playersLoaded && !S.err) { try { sessionStorage.setItem('dd_nopersist', '1'); } catch (e) {} location.reload(); } }, 8000);
    }
  }
  S.mode = 'live';
  subscribe();
  auth.onAuthStateChanged(onUser);
}
render();
connect();
})();
