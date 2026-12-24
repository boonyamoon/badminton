(function () {
  'use strict';

  var $members = document.getElementById('members');
  var $status = document.getElementById('status');
  var $search = document.getElementById('search');
  var $count = document.getElementById('count');
  var players = [];

  function displayName(player) {
    return player.nick || player.name || 'ไม่ระบุชื่อ';
  }

  function safePhoto(value) {
    if (typeof value !== 'string' || !value) return '';
    try {
      var url = new URL(value, location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch (e) {
      return '';
    }
  }

  function render() {
    var query = $search.value.normalize('NFC').toLocaleLowerCase('th').trim();
    var visible = players.filter(function (player) {
      return (String(player.name || '') + ' ' + String(player.nick || '')).normalize('NFC').toLocaleLowerCase('th').includes(query);
    });

    $members.replaceChildren();
    visible.forEach(function (player) {
      var card = document.createElement('article');
      card.className = 'member';

      var avatar = document.createElement('div');
      avatar.className = 'avatar';
      var photo = safePhoto(player.photo);
      if (photo) {
        var image = document.createElement('img');
        image.src = photo;
        image.alt = '';
        image.loading = 'lazy';
        avatar.appendChild(image);
      } else {
        avatar.textContent = Array.from(displayName(player))[0] || '?';
      }

      var info = document.createElement('div');
      info.className = 'member-info';
      var name = document.createElement('div');
      name.className = 'member-name';
      name.textContent = displayName(player);
      info.appendChild(name);

      if (player.nick && player.name && player.nick !== player.name) {
        var realName = document.createElement('div');
        realName.className = 'member-realname';
        realName.textContent = player.name;
        info.appendChild(realName);
      }

      if (player.level) {
        var level = document.createElement('span');
        level.className = 'level';
        level.textContent = player.level;
        info.appendChild(level);
      }

      card.append(avatar, info);
      $members.appendChild(card);
    });

    $count.textContent = 'แสดง ' + visible.length + ' จาก ' + players.length + ' คน';
    $status.textContent = visible.length ? '' : players.length ? 'ไม่พบสมาชิกที่ตรงกับคำค้นหา' : 'ยังไม่มีข้อมูลสมาชิก';
  }

  function loadPlayers() {
    $members.replaceChildren();
    $count.textContent = '';
    $status.className = 'status';
    $status.textContent = 'กำลังโหลดรายชื่อสมาชิก…';
    $search.disabled = true;

    try {
      if (!window.FIREBASE_CONFIG) throw new Error('ไม่พบการตั้งค่า Firebase');
      if (!firebase.apps.length) firebase.initializeApp(window.FIREBASE_CONFIG);
      firebase.firestore().collection('players').get()
        .then(function (snapshot) {
          players = snapshot.docs.map(function (doc) {
            return doc.data();
          }).sort(function (a, b) {
            return displayName(a).localeCompare(displayName(b), 'th');
          });
          $search.disabled = false;
          render();
        })
        .catch(showError);
    } catch (error) {
      showError(error);
    }
  }

  function showError(error) {
    $members.replaceChildren();
    $count.textContent = '';
    $status.className = 'status error';
    $status.textContent = 'โหลดข้อมูลสมาชิกไม่สำเร็จ: ' + (error.message || 'เกิดข้อผิดพลาด');
    var retry = document.createElement('button');
    retry.className = 'retry';
    retry.type = 'button';
    retry.textContent = 'ลองอีกครั้ง';
    retry.addEventListener('click', loadPlayers);
    $status.appendChild(retry);
  }

  $search.addEventListener('input', render);
  loadPlayers();
}());
