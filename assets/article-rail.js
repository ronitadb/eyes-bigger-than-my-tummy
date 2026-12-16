// עמודת האיורים — the illustrations column (״זו ילדותי השנייה״, 2026-12-16).
//
// Ronit's design: on a computer, a column on the left of the text. Each
// illustration joins it when the reading reaches the part it belongs to: the
// first stays pinned at the top, the second joins under it, and so on, a
// puzzle of five pieces the text brings one at a time. At the end the reader
// has all five, one under another, as a sequence.
//
// - All the pieces that have arrived are always on the screen together: each
//   new one makes them all a little smaller (Ronit: try this first; if it
//   ends too small, the newest large and the others small above it).
// - A piece that has arrived stays when the reader scrolls back up.
// - A piece arrives when its place in the text (the start of its part, after
//   the stanza) reaches the middle of the screen.
// - A click on a piece shows it large; a click or Esc closes it.
//
// Where the screen is too narrow for the column (a phone), and without this
// script, each picture stands in the text at its place and the five come
// again together at the end (the tiles block). The column is never printed.
(function () {
  var GAP = 56;      // between the text column and the illustrations column
  var MAX_W = 360;   // the column at its widest
  var MIN_W = 210;   // narrower than this, the column is not worth having
  var TOP = 28;      // the column's distance from the top and bottom of the screen
  var STEP = 14;     // space between two pieces
  var RATIO = 1400 / 1800;

  function init() {
    var art = document.querySelector('.a-article');
    if (!art) return;
    var figs = Array.prototype.slice.call(art.querySelectorAll('.a-figure-rail'))
      .sort(function (a, b) { return (+a.getAttribute('data-rail')) - (+b.getAttribute('data-rail')); });
    if (!figs.length) return;

    var rail = document.createElement('aside');
    rail.className = 'a-rail';
    rail.setAttribute('aria-hidden', 'true');   // the same pictures stand in the text for a screen reader
    var inner = document.createElement('div');
    inner.className = 'a-rail-in';
    rail.appendChild(inner);
    var tiles = figs.map(function (f) {
      var src = f.querySelector('img');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'a-rail-tile';
      b.tabIndex = -1;
      var img = document.createElement('img');
      img.src = src.getAttribute('src');
      img.alt = '';
      b.appendChild(img);
      b.addEventListener('click', function () { zoom(src.getAttribute('src'), src.getAttribute('alt')); });
      inner.appendChild(b);
      return b;
    });
    art.appendChild(rail);

    var on = false, shown = 0, W = 0;

    function layout() {
      var space = art.getBoundingClientRect().left;
      var w = Math.min(MAX_W, space - GAP - 20);
      var want = w >= MIN_W;
      if (want !== on) {
        on = want;
        document.documentElement.classList.toggle('has-rail', on);
      }
      if (!on) return;
      W = Math.floor(w);
      rail.style.width = W + 'px';
      rail.style.left = -(W + GAP) + 'px';
      // The column runs on past the article, to the foot of the page, so the
      // five stay whole on the screen while the reader finishes.
      var foot = document.body.getBoundingClientRect().bottom - art.getBoundingClientRect().bottom;
      rail.style.bottom = -Math.max(0, Math.floor(foot)) + 'px';
      size();
    }

    function size() {
      if (!on || !shown) return;
      var H = window.innerHeight - 2 * TOP;
      var h = Math.min(W * RATIO, (H - (shown - 1) * STEP) / shown);
      var w = h / RATIO;
      tiles.forEach(function (t, i) {
        t.style.width = Math.floor(w) + 'px';
        t.style.height = Math.floor(h) + 'px';
      });
    }

    function check() {
      if (!on) return;
      var mid = window.innerHeight / 2, n = shown;
      figs.forEach(function (f, i) { if (f.getBoundingClientRect().top < mid) n = Math.max(n, i + 1); });
      if (n === shown) return;
      shown = n;
      tiles.forEach(function (t, i) { if (i < shown && !t.classList.contains('is-on')) t.classList.add('is-on'); });
      size();
    }

    var queued = false;
    function soon() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; layout(); check(); });
    }
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(soon);
    layout(); check();

    // The pictures in the text and at the end open large too (on a phone).
    art.addEventListener('click', function (e) {
      var img = e.target.closest && e.target.closest('.a-figure-rail img, .a-tiles img');
      if (img) zoom(img.getAttribute('src'), img.getAttribute('alt'));
    });
  }

  var box = null;
  function zoom(src, alt) {
    if (!box) {
      box = document.createElement('div');
      box.className = 'a-zoom';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.innerHTML = '<img alt="">';
      box.addEventListener('click', close);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
      document.body.appendChild(box);
    }
    var img = box.querySelector('img');
    img.src = src; img.alt = alt || '';
    box.hidden = false;
    requestAnimationFrame(function () { box.classList.add('is-open'); });
  }
  function close() {
    if (!box || box.hidden) return;
    box.classList.remove('is-open');
    setTimeout(function () { box.hidden = true; }, 200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
