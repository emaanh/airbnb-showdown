(function () {
  'use strict';

  var MIN = (window.CONFIG && window.CONFIG.MIN_MATCHUPS) || 25;
  var BONUS = (window.CONFIG && window.CONFIG.BONUS_MATCHUPS) || 10;
  var MAX = MIN + BONUS;
  var PREVIEW = new URLSearchParams(location.search).has('preview');
  var API = PREVIEW ? '' : (window.CONFIG && window.CONFIG.APPS_SCRIPT_URL) || '';
  var LISTINGS = window.LISTINGS || [];
  var BY_ID = {};
  LISTINGS.forEach(function (l) { BY_ID[l.id] = l; });

  var $ = function (id) { return document.getElementById(id); };
  var screens = ['join', 'match', 'milestone', 'done'];

  // ---- storage (per device convenience; the sheet is the source of truth) ----
  function load(key, fallback) {
    if (PREVIEW) return fallback;
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    if (PREVIEW) return;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  var state = {
    voter: load('spring27final.voter', ''),
    history: [],          // [{vote_id, left, right, winner}]
    current: null,        // {left, right}
    session: '',
    milestoneShown: false,
    busy: false
  };

  function histKey() { return 'spring27final.history.' + state.voter.toLowerCase(); }
  function pendingQueue() { return load('spring27final.pending', []); }

  // ---- networking ----
  function post(payload) {
    if (!API) return Promise.reject(new Error('No collector'));
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (response) { return response.json(); }).then(function (result) {
      if (!result.ok) throw new Error('Save failed');
    });
  }
  function send(payload) {
    if (PREVIEW) return;
    var q = pendingQueue();
    payload.session = state.session;
    q.push(payload);
    save('spring27final.pending', q);
    return flush();
  }
  var flushing = false;
  function flush() {
    if (flushing) return Promise.resolve();
    var q = pendingQueue();
    if (!q.length) return Promise.resolve();
    $('sync').textContent = 'Saving ' + q.length + '…';
    flushing = true;
    var item = q[0];
    return post(item).then(function () {
      var rest = pendingQueue().slice(1);
      save('spring27final.pending', rest);
      flushing = false;
      if (rest.length) return flush();
      $('sync').textContent = '';
    }).catch(function () {
      flushing = false;
      $('sync').textContent = 'Waiting to sync. Keep this page open.';
      setTimeout(flush, 8000);
    });
  }
  window.addEventListener('online', flush);

  function fetchHistory(voter) {
    if (!API) return Promise.reject(new Error('no api'));
    var url = API + (API.indexOf('?') > -1 ? '&' : '?') + 'session=' + encodeURIComponent(state.session);
    return fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) throw new Error('bad response');
      return d.votes || [];
    });
  }

  // ---- matchup selection: spread appearances evenly, avoid repeat pairs ----
  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  }
  function nextPair() { return balancedPair(); }

  function balancedPair() {
    var seen = {}, pairs = {};
    LISTINGS.forEach(function (l) { seen[l.id] = 0; });
    state.history.forEach(function (h) {
      if (h.left in seen) seen[h.left]++;
      if (h.right in seen) seen[h.right]++;
      var k = pairKey(h.left, h.right);
      pairs[k] = (pairs[k] || 0) + 1;
    });
    var ids = shuffle(LISTINGS.map(function (l) { return l.id; }));
    ids.sort(function (a, b) { return seen[a] - seen[b]; });
    var a = ids[0];
    var partners = [];
    for (var i = 0; i < ids.length && !partners.length; i++) {
      a = ids[i];
      partners = ids.filter(function (b) { return a !== b && !pairs[pairKey(a, b)]; });
    }
    partners.sort(function (x, y) {
      var px = pairs[pairKey(a, x)] || 0, py = pairs[pairKey(a, y)] || 0;
      return px - py || seen[x] - seen[y];
    });
    var b = partners[0];
    return Math.random() < 0.5 ? { left: a, right: b } : { left: b, right: a };
  }

  // ---- rendering ----
  function show(name) {
    screens.forEach(function (s) { $('screen-' + s).hidden = s !== name; });
    window.scrollTo(0, 0);
    if (name === 'match') document.querySelector('.question').focus({preventScroll:true});
    if (name === 'milestone' || name === 'done') {
      var last = state.history[state.history.length - 1];
      $('screen-' + name).querySelector('.undo-last').textContent = 'Undo ' + BY_ID[last.winner].label;
    }
  }

  function photoUrl(path, w) { return path + (path.includes('muscache.com') ? '?im_w=' + w : '?impolicy=resizecrop&ra=fit&rw=' + w); }

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'class') n.className = attrs[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function beachLabel(listing) {
    if (listing.category !== 'Beach' && listing.category !== 'Near beach') return '';
    var miles = listing.distance.split(' · ')[1];
    return miles ? 'Beach ≈ ' + miles + ' away' : 'Beachfront';
  }

  function renderCard(id, side) {
    var beach = beachLabel(BY_ID[id]);
    var l = BY_ID[id];
    var strip = el('div', { class: 'strip' });
    var SHOWN = 3;
    l.photos.slice(0, SHOWN).forEach(function (p, i) {
      var description = l.label + ', ' + l.previewAlt[i];
      var tile = el('button', {
        type: 'button',
        'aria-label': description + ', open gallery of ' + l.photos.length + ' photos',
        onclick: function () { openGallery(l, i, card); }
      }, [el('img', { src: photoUrl(p, i ? 480 : 960), alt: description, decoding: 'async' })]);
      strip.appendChild(tile);
    });
    var card = el('article', { class: 'card', 'data-side': side }, [
      el('div', { class: 'photos' }, [strip, beach && el('span', { class: 'beach-badge', text: beach })]),
      el('div', { class: 'location', 'data-setting': beach ? '' : l.distance.split(' · ')[0] || l.category, text: l.city + ' · ' + l.drive.replace(' 00m','') }),
      el('h2', { class: 'label', text: l.label }),
      !beach && el('div', { class: 'where', text: l.distance || l.category }),
      el('ul', { class: 'highlights' }, l.highlights.map(text => el('li', { text }))),
      el('button', { type: 'button', class: 'btn btn-pick', text: 'Stay here',
        'aria-label': 'Stay here: ' + l.label, onclick: function () { pick(id, card); } })
    ]);
    return card;
  }

  function renderMatch() {
    var done = state.history.length;
    var inBonus = done >= MIN;
    $('progress-label').textContent = inBonus
      ? 'Bonus ' + (done - MIN + 1) + ' / ' + BONUS
      : (done + 1) + ' / ' + MIN;
    $('bar-fill').style.width = (inBonus ? (done - MIN + 1) / BONUS : (done + 1) / MIN) * 100 + '%';
    $('undo-btn').disabled = done === 0;
    var undoLabel = done ? 'Undo ' + BY_ID[state.history[done-1].winner].label : 'Undo';
    $('undo-btn').setAttribute('aria-label', undoLabel);
    var cards = $('cards');
    cards.inert = false;
    cards.classList.remove('is-busy');
    cards.innerHTML = '';
    cards.appendChild(renderCard(state.current.left, 'left'));
    cards.appendChild(renderCard(state.current.right, 'right'));
  }

  function goToNext() {
    state.current = nextPair();
    save('spring27final.current.' + state.voter.toLowerCase(), state.current);
    renderMatch();
    show('match');
  }

  // ---- actions ----
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function pick(winner, cardEl) {
    if (state.busy || !cardEl.isConnected) return;
    state.busy = true;
    var c = state.current;
    var loser = winner === c.left ? c.right : c.left;
    var vote = { vote_id: uuid(), left: c.left, right: c.right, winner: winner };
    state.history.push(vote);
    save(histKey(), state.history);
    send({
      action: 'vote', vote_id: vote.vote_id, voter: state.voter,
      left_id: c.left, left_label: BY_ID[c.left].label,
      right_id: c.right, right_label: BY_ID[c.right].label,
      winner_id: winner, winner_label: BY_ID[winner].label,
      loser_id: loser, loser_label: BY_ID[loser].label,
      n: state.history.length, ua: navigator.userAgent
    });
    cardEl.querySelector('.btn-pick').textContent = '✓ Picked';
    cardEl.classList.add('is-picked');
    $('cards').inert = true;
    $('cards').classList.add('is-busy');
    setTimeout(function () {
      state.busy = false;
      if (state.history.length === MIN && !state.milestoneShown) {
        state.milestoneShown = true;
        save('spring27final.milestone.' + state.voter.toLowerCase(), true);
        show('milestone');
      } else if (state.history.length >= MAX) {
        finish();
      } else {
        goToNext();
      }
    }, 400);
  }

  function undo() {
    if (state.busy || !state.history.length) return;
    var last = state.history.pop();
    if (state.history.length < MIN) {
      state.milestoneShown = false;
      save('spring27final.milestone.' + state.voter.toLowerCase(), false);
    }
    save(histKey(), state.history);
    send({ action: 'undo', vote_id: last.vote_id, voter: state.voter });
    state.current = { left: last.left, right: last.right };
    renderMatch();
    show('match');
    save('spring27final.current.' + state.voter.toLowerCase(), state.current);
  }

  function start(name) {
    state.voter = name.trim().replace(/\s+/g, ' ');
    save('spring27final.voter', state.voter);
    var key = state.voter.toLowerCase();
    state.milestoneShown = load('spring27final.milestone.' + key, false);
    function activePair(v) { return BY_ID[v.left] && BY_ID[v.right]; }
    state.history = load(histKey(), []).filter(activePair);
    $('join-btn').disabled = true;
    $('join-btn').textContent = 'Loading…';
    state.session = load('spring27final.session.' + key, '') || uuid();
    save('spring27final.session.' + key, state.session);
    // Pending local votes not yet sent are kept; server history wins otherwise.
    fetchHistory(state.voter).then(function (votes) {
      var merged = new Map(votes.map(function (v) { return [v.vote_id,v]; }));
      state.history.forEach(function (v) { merged.set(v.vote_id,v); });
      pendingQueue().forEach(function (p) {
        if (p.session === state.session && p.action === 'undo') merged.delete(p.vote_id);
      });
      state.history = Array.from(merged.values()).filter(activePair);
      save(histKey(), state.history);
    }).catch(function () { /* offline or not configured: keep local history */ }).then(function () {
      $('join-btn').disabled = false;
      $('join-btn').textContent = 'Start';
      if (state.history.length >= MIN) state.milestoneShown = true;
      if (state.history.length >= MAX) { finish(); return; }
      var saved = load('spring27final.current.' + key, null);
      if (saved && BY_ID[saved.left] && BY_ID[saved.right] && !state.history.some(function (h) { return pairKey(h.left, h.right) === pairKey(saved.left, saved.right); })) {
        state.current = saved;
        renderMatch();
        show('match');
      } else {
        goToNext();
      }
    });
  }

  function finish() {
    $('done-name').textContent = state.voter;
    var n = state.history.length, left = Math.max(0, MAX - n);
    $('done-summary').textContent = left === 0
      ? 'You made all ' + n + ' picks, bonus round included. Thank you!'
      : 'You made ' + n + ' pick' + (n === 1 ? '' : 's') + '. Thanks for helping choose.';
    $('done-note').textContent = PREVIEW ? 'Preview only. No votes were submitted.' :
      left === 0 ? 'Once syncing finishes, you can close this tab.' : 'Once syncing finishes, come back on this device any time for bonus picks.';
    $('more-btn').hidden = left === 0;
    $('more-btn').textContent = 'Do the bonus picks (' + left + ' left)';
    var model = Ranker.fit(LISTINGS.map(l => l.id), state.history.map(h => ({
      w:h.winner, l:h.left === h.winner ? h.right : h.left
    })));
    var results = $('results');
    results.replaceChildren();
    LISTINGS.map((l,i) => ({l,score:model.mu[i]})).sort((a,b) => b.score-a.score)
      .slice(0,3).forEach(({l},i) => {
        results.appendChild(el('button',{class:'result',onclick:()=>openGallery(l,0,null)},[
          el('img',{src:photoUrl(l.photos[0],480),alt:''}),el('span',{text:(i+1)+'. '+l.label})
        ]));
      });
    show('done');
  }

  // ---- gallery: every photo, Pinterest-style ----
  var gallery = { listing: null, card: null, lastFocus: null };
  function openGallery(listing, startIndex, cardEl) {
    gallery.listing = listing; gallery.card = cardEl; gallery.lastFocus = document.activeElement;
    $('gallery-title').textContent = listing.label;
    $('gallery-where').textContent = listing.city + ' · ' + (beachLabel(listing) ? beachLabel(listing) + (listing.distance.includes(' mi') ? ' (straight line)' : '') + ' · ' : '') + listing.drive + ' from USC · ' + listing.photos.length + ' photos';
    $('gallery-pick').hidden = !cardEl;
    var m = $('masonry');
    m.innerHTML = '';
    var tiles = listing.photos.map(function (p, i) {
      var img = el('img', { alt: listing.label + ', photo ' + (i + 1), loading: Math.abs(i - startIndex) < 8 ? 'eager' : 'lazy', decoding: 'async' });
      img.addEventListener('load', function () { img.classList.add('is-loaded'); });
      img.src = photoUrl(p, 720);
      var tile = el('button', { type: 'button', 'aria-label': 'Enlarge photo ' + (i + 1), onclick: function () { openViewer(listing, i); } }, [img]);
      m.appendChild(tile);
      return tile;
    });
    $('gallery').hidden = false;
    $('gallery').scrollTop = 0;
    document.body.style.overflow = 'hidden';
    if (startIndex > 0 && tiles[startIndex]) {
      requestAnimationFrame(function () { tiles[startIndex].scrollIntoView({ block: 'center' }); });
    }
    $('gallery-close').focus();
  }
  function closeGallery() {
    $('gallery').hidden = true;
    $('masonry').innerHTML = '';
    document.body.style.overflow = '';
    if (gallery.lastFocus) gallery.lastFocus.focus();
  }
  $('gallery-close').addEventListener('click', closeGallery);
  $('gallery-pick').addEventListener('click', function () {
    var l = gallery.listing, card = gallery.card;
    closeGallery();
    if (l && card && card.isConnected) pick(l.id, card);
  });
  $('gallery').addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $('viewer').hidden) closeGallery();
  });

  // ---- photo viewer (one photo, large) ----
  var viewer = { listing: null, index: 0, lastFocus: null };
  function openViewer(listing, index) {
    viewer.listing = listing; viewer.index = index; viewer.lastFocus = document.activeElement;
    $('viewer').hidden = false;
    document.body.style.overflow = 'hidden';
    paintViewer();
    $('viewer-close').focus();
  }
  function paintViewer() {
    var l = viewer.listing, i = viewer.index;
    $('viewer-img').src = photoUrl(l.photos[i], 1440);
    $('viewer-img').alt = l.label + ', photo ' + (i + 1);
    $('viewer-count').textContent = (i + 1) + ' / ' + l.photos.length;
    [i + 1, i - 1].forEach(function (j) { if (l.photos[j]) { var pre = new Image(); pre.src = photoUrl(l.photos[j], 1440); } });
  }
  function stepViewer(d) {
    var n = viewer.listing.photos.length;
    viewer.index = (viewer.index + d + n) % n;
    paintViewer();
  }
  function closeViewer() {
    $('viewer').hidden = true;
    if ($('gallery').hidden) document.body.style.overflow = '';
    if (viewer.lastFocus) viewer.lastFocus.focus();
  }
  $('viewer-close').addEventListener('click', closeViewer);
  $('viewer-prev').addEventListener('click', function () { stepViewer(-1); });
  $('viewer-next').addEventListener('click', function () { stepViewer(1); });
  $('viewer').addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowRight') stepViewer(1);
    else if (e.key === 'ArrowLeft') stepViewer(-1);
  });
  var touchX = null;
  $('viewer-img').addEventListener('touchstart', function (e) { touchX = e.touches[0].clientX; }, { passive: true });
  $('viewer-img').addEventListener('touchend', function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 40) stepViewer(dx < 0 ? 1 : -1);
    touchX = null;
  });

  // ---- toast ----
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  // ---- wire up ----
  $('join-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('voter-name').value.trim();
    if (name && (API || PREVIEW)) start(name);
  });
  document.querySelectorAll('#undo-btn, .undo-last').forEach(btn => btn.addEventListener('click', undo));
  function continueBonus() { if (state.history.length >= MAX) finish(); else goToNext(); }
  $('keep-going-btn').addEventListener('click', continueBonus);
  $('im-done-btn').addEventListener('click', finish);
  $('more-btn').addEventListener('click', continueBonus);

  // Join screen
  $('place-count').textContent = LISTINGS.length;
  $('min-count').textContent = MIN;
  $('bonus-count').textContent = BONUS;
  $('keep-going-btn').textContent = 'Do ' + BONUS + ' bonus picks';
  var picks = shuffle(LISTINGS.slice()).slice(0, 5);
  picks.forEach(function (l) {
    $('collage').appendChild(el('img', { src: photoUrl(l.photos[0], 720), alt: l.label }));
  });
  if (state.voter) {
    $('voter-name').value = state.voter;
    var prior = load('spring27final.history.' + state.voter.toLowerCase(), []);
    if (prior.length) {
      $('join-hint').hidden = false;
      $('join-hint').textContent = 'Welcome back. You\'ve made ' + prior.length + ' pick' + (prior.length === 1 ? '' : 's') + ' so far.';
      $('join-btn').textContent = 'Continue';
    }
  }
  if (PREVIEW) {
    $('sync').textContent = 'Preview · votes won’t be saved';
    $('join-btn').textContent = 'Preview matchups';
    $('voter-name').value = 'Guest';
  } else if (!API) { $('join-btn').disabled = true; $('join-btn').textContent = 'Voting opens soon'; }
  // Group results are independent of the current voter's matchup and personal picks.
  function standingCard(row, podium) {
    var home = BY_ID[row.id];
    var title = el('a', {class:'home-link', href:home.url, target:'_blank', rel:'noopener noreferrer',
      text:home.label, 'aria-label':home.label + ' — open listing in a new tab'});
    var photo = el('button', {class:'board-photo', type:'button', 'aria-label':'See photos of ' + home.label,
      onclick:()=>openGallery(home,0,null)}, [
      el('img',{src:photoUrl(home.photos[0],podium ? 720 : 480),alt:'',loading:podium ? 'eager':'lazy'})
    ]);
    var badge = el('span',{class:'place',text:row.rank || '–',
      'aria-label':row.rank ? 'Rank ' + row.rank : 'Unranked'});
    var rate = row.rate < 0 ? '—' : Number((row.rate*100).toFixed(1)) + '%';
    return el('article',{class:podium ? 'leader':'standing','data-rank':row.rank},[
      badge, photo, el('div',{class:'home-info'},[title,el('div',{text:home.city})]),
      el('div',{class:'record'},[el('strong',{text:rate}),el('div',{text:row.wins+'W · '+row.losses+'L'})])
    ]);
  }

  async function loadBoard() {
    if ($('reload-board').disabled) return;
    $('reload-board').disabled = true;
    $('board-status').textContent = 'Updating results…';
    try {
      var response = await fetch(window.CONFIG.APPS_SCRIPT_URL+'?results=1',{cache:'no-store',signal:AbortSignal.timeout(15000)});
      var data = await response.json();
      var rows = data.standings;
      if (!data.ok || rows.length !== LISTINGS.length || new Set(rows.map(r=>r.id)).size !== rows.length ||
          rows.some(r=>!BY_ID[r.id] || !Number.isInteger(r.wins) || !Number.isInteger(r.losses))) throw Error();
      rows.forEach(r=>{ r.rate = r.wins+r.losses ? r.wins/(r.wins+r.losses) : -1; });
      rows.sort((a,b)=>b.rate-a.rate || b.wins-a.wins || BY_ID[a.id].label.localeCompare(BY_ID[b.id].label));
      rows.forEach((r,i)=>{ r.rank = r.rate < 0 ? 0 : i && rows[i-1].rate === r.rate ? rows[i-1].rank : i+1; });
      var leaders = rows.filter(r=>r.rank && r.rank<=3);
      $('podium').classList.toggle('trio',leaders.length===3 && leaders[1].rank===2 && leaders[2].rank===3);
      $('podium').replaceChildren(...leaders.map(r=>standingCard(r,true)));
      $('remaining').replaceChildren(...rows.slice(leaders.length).map(r=>standingCard(r,false)));
      $('board-status').textContent = rows.length+' homes · '+rows.reduce((sum,r)=>sum+r.wins,0)+' matchups';
    } catch (err) {
      $('board-status').textContent = 'Couldn’t update results. Try Refresh.';
    } finally {
      $('reload-board').disabled = false;
    }
  }

  function switchTab() {
    var results = location.hash === '#results';
    if (!$('viewer').hidden) closeViewer();
    if (!$('gallery').hidden) closeGallery();
    $('voting').hidden = results;
    $('standings').hidden = !results;
    $('results-tab').setAttribute('aria-current',results ? 'page':'false');
    $('vote-tab').setAttribute('aria-current',results ? 'false':'page');
    window.scrollTo(0,0);
    if (results) loadBoard();
  }
  $('reload-board').addEventListener('click',loadBoard);
  window.addEventListener('hashchange',switchTab);
  show('join');
  switchTab();
  flush();
})();
