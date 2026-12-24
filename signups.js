(function () {
  'use strict';

  var $rows = document.getElementById('signups');
  var $status = document.getElementById('status');
  var $search = document.getElementById('search');
  var $count = document.getElementById('count');
  var signups = [];
  var players = {};

  function playerName(id) {
    var player = players[id];
    return player ? (player.nick || player.name || 'ไม่ระบุชื่อ') : 'ไม่พบข้อมูลสมาชิก';
  }

  function dayLabel(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return day || 'ไม่ระบุวันที่';
    var parts = day.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function render() {
    var query = $search.value.normalize('NFC').toLocaleLowerCase('th').trim();
    var visible = signups.filter(function (signup) {
      var values = [
        playerName(signup.pid),
        players[signup.pid] && players[signup.pid].name,
        signup.day,
        signup.time,
        signup.by
      ];
      return values.join(' ').normalize('NFC').toLocaleLowerCase('th').includes(query);
    });

    $rows.replaceChildren();
    visible.forEach(function (signup) {
      var row = document.createElement('tr');
      [dayLabel(signup.day), playerName(signup.pid), signup.time || '—', signup.by === 'self' ? 'สมาชิก' : signup.by === 'admin' ? 'ผู้ดูแล' : '—'].forEach(function (value) {
        var cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });
      $rows.appendChild(row);
    });

    $count.textContent = 'แสดง ' + visible.length + ' จาก ' + signups.length + ' รายการ';
    $status.textContent = visible.length ? '' : signups.length ? 'ไม่พบรายการที่ตรงกับคำค้นหา' : 'ยังไม่มีรายการลงชื่อ';
  }

  function showError(error) {
    $rows.replaceChildren();
    $count.textContent = '';
    $status.className = 'status error';
    $status.textContent = 'โหลดข้อมูลลงชื่อไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
    var retry = document.createElement('button');
    retry.className = 'retry';
    retry.type = 'button';
    retry.textContent = 'ลองอีกครั้ง';
    retry.addEventListener('click', loadSignups);
    $status.appendChild(retry);
  }

  function loadSignups() {
    $rows.replaceChildren();
    $count.textContent = '';
    $status.className = 'status';
    $status.textContent = 'กำลังโหลดรายการลงชื่อ…';
    $search.disabled = true;

    try {
      if (!window.FIREBASE_CONFIG) throw new Error('ไม่พบการตั้งค่า Firebase');
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      var db = firebase.firestore();
      Promise.all([
        db.collection('signups').get().catch(function (error) {
          throw new Error('ตาราง signups: ' + (error.message || error));
        }),
        db.collection('players').get().catch(function (error) {
          throw new Error('ข้อมูลสมาชิก: ' + (error.message || error));
        })
      ]).then(function (results) {
        signups = results[0].docs.map(function (doc) {
          return Object.assign({ id: doc.id }, doc.data());
        }).sort(function (a, b) {
          return String(b.day || '').localeCompare(String(a.day || '')) || (+b.at || 0) - (+a.at || 0);
        });
        players = {};
        results[1].docs.forEach(function (doc) {
          players[doc.id] = doc.data();
        });
        $search.disabled = false;
        render();
      }).catch(showError);
    } catch (error) {
      showError(error);
    }
  }

  $search.addEventListener('input', render);
  loadSignups();
}());
