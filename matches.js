(function () {
  'use strict';

  var $rows = document.getElementById('matches');
  var $status = document.getElementById('status');
  var $search = document.getElementById('search');
  var $filter = document.getElementById('status-filter');
  var $export = document.getElementById('download-json');
  var $count = document.getElementById('count');
  var matches = [];
  var players = {};
  var STATUS = { done: 'จบแล้ว', cancelled: 'ยกเลิก', playing: 'กำลังแข่ง', queued: 'รอแข่ง' };

  function playerName(id) {
    var player = players[id];
    return player ? (player.nick || player.name || id) : id || 'ไม่ระบุ';
  }

  function dayLabel(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return day || '—';
    var parts = day.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function timeLabel(timestamp) {
    if (!Number.isFinite(+timestamp)) return '—';
    return new Date(+timestamp).toLocaleString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  }

  function teamNames(ids) {
    return Array.isArray(ids) ? ids.map(playerName).join(' + ') || '—' : '—';
  }

  function teamSearchNames(ids) {
    if (!Array.isArray(ids)) return '';
    return ids.map(function (id) {
      var player = players[id] || {};
      return [id, player.name, player.nick].filter(Boolean).join(' ');
    }).join(' ');
  }

  function scoreText(match) {
    if (match.scoreA == null || match.scoreB == null) return { score: '—', sets: '' };
    var sets = match.scoreMode === 'sets' && Array.isArray(match.sets)
      ? match.sets.map(function (set) { return set.a + '–' + set.b; }).join(' · ')
      : '';
    var mode = match.scoreMode === 'sets' ? 'เซต' : match.scoreMode === 'pts' ? 'แต้ม' : 'สกอร์เกม';
    return { score: match.scoreA + '–' + match.scoreB, sets: sets, mode: mode };
  }

  function cell(row, text, className) {
    var td = document.createElement('td');
    td.textContent = text;
    if (className) td.className = className;
    row.appendChild(td);
    return td;
  }

  function render() {
    var query = $search.value.normalize('NFC').toLocaleLowerCase('th').trim();
    var selectedStatus = $filter.value;
    var visible = matches.filter(function (match) {
      if (selectedStatus !== 'all' && match.status !== selectedStatus) return false;
      var sides = [teamNames(match.teamA), teamNames(match.teamB)];
      var score = scoreText(match);
      var text = [
        match.id, match.day, dayLabel(match.day), timeLabel(match.startedAt),
        timeLabel(match.endedAt), sides.join(' '), teamSearchNames(match.teamA),
        teamSearchNames(match.teamB), score.score, score.sets, score.mode,
        match.court, STATUS[match.status] || match.status
      ].join(' ').normalize('NFC').toLocaleLowerCase('th');
      return text.includes(query);
    });

    $rows.replaceChildren();
    visible.forEach(function (match) {
      var row = document.createElement('tr');
      cell(row, match.id, 'match-id');
      cell(row, dayLabel(match.day));
      cell(row, timeLabel(match.startedAt) + (match.endedAt ? ' – ' + timeLabel(match.endedAt) : ''), 'match-time');
      cell(row, teamNames(match.teamA), 'match-team');
      cell(row, teamNames(match.teamB), 'match-team');
      var score = scoreText(match);
      var scoreCell = cell(row, score.score, 'match-score');
      if (score.mode) {
        var mode = document.createElement('small');
        mode.textContent = score.mode;
        scoreCell.appendChild(mode);
      }
      if (score.sets) {
        var sets = document.createElement('small');
        sets.textContent = score.sets;
        scoreCell.appendChild(sets);
      }
      cell(row, match.court == null ? '—' : String(match.court));
      var statusCell = document.createElement('td');
      var badge = document.createElement('span');
      badge.className = 'match-status';
      badge.dataset.s = match.status || '';
      badge.textContent = STATUS[match.status] || match.status || 'ไม่ระบุ';
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      $rows.appendChild(row);
    });

    $count.textContent = 'แสดง ' + visible.length + ' จาก ' + matches.length + ' แมตช์';
    $status.textContent = visible.length ? '' : matches.length ? 'ไม่พบแมตช์ที่ตรงกับตัวกรอง' : 'ยังไม่มีข้อมูลการแข่งขัน';
  }

  function showError(error) {
    $rows.replaceChildren();
    $count.textContent = '';
    $export.disabled = true;
    $status.className = 'status error';
    $status.textContent = 'โหลดข้อมูลการแข่งขันไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
    var retry = document.createElement('button');
    retry.className = 'retry';
    retry.type = 'button';
    retry.textContent = 'ลองอีกครั้ง';
    retry.addEventListener('click', loadMatches);
    $status.appendChild(retry);
  }

  function loadMatches() {
    $rows.replaceChildren();
    $count.textContent = '';
    $status.className = 'status';
    $status.textContent = 'กำลังโหลดข้อมูลการแข่งขัน…';
    $search.disabled = true;
    $filter.disabled = true;

    try {
      if (!window.FIREBASE_CONFIG) throw new Error('ไม่พบการตั้งค่า Firebase');
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      var db = firebase.firestore();
      Promise.all([
        db.collection('matches').get().catch(function (error) {
          throw new Error('ตาราง matches: ' + (error.message || error));
        }),
        db.collection('players').get().catch(function (error) {
          throw new Error('ข้อมูลสมาชิก: ' + (error.message || error));
        })
      ]).then(function (results) {
        matches = results[0].docs.map(function (doc) {
          return Object.assign({ id: doc.id }, doc.data());
        }).sort(function (a, b) {
          return (+b.startedAt || 0) - (+a.startedAt || 0) || String(b.day || '').localeCompare(String(a.day || ''));
        });
        players = {};
        results[1].docs.forEach(function (doc) {
          players[doc.id] = doc.data();
        });
        $search.disabled = false;
        $filter.disabled = false;
        $export.disabled = false;
        render();
      }).catch(showError);
    } catch (error) {
      showError(error);
    }
  }

  $search.addEventListener('input', render);
  $filter.addEventListener('change', render);
  $export.addEventListener('click', function () {
    var exportData = {
      exportedAt: new Date().toISOString(),
      projectId: window.FIREBASE_CONFIG.projectId,
      matches: matches,
      players: Object.keys(players).map(function (id) {
        return Object.assign({}, players[id], { id: id });
      })
    };
    var url = URL.createObjectURL(new Blob([JSON.stringify(exportData, null, 2)], {
      type: 'application/json'
    }));
    var link = document.createElement('a');
    link.href = url;
    link.download = 'firestore-export-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
  loadMatches();
}());
