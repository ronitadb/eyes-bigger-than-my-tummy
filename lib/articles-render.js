// Turns an article's blocks into HTML.
//
// Used by BOTH the public page (api/article.js) and the admin preview, so what
// Ronit sees while writing is the same code path that publishes. A preview that
// renders separately from the page always drifts eventually.
//
// Private fields (chain, notes) never reach here. They are not passed in.

const BLOCK_TYPES = [
  'opening', 'domino', 'text', 'subheading', 'quote',
  'term', 'image', 'list', 'fact', 'divider', 'footnotes', 'motto', 'voices', 'keyline',
  'part', 'unit', 'sidenotes', 'sources', 'jbox', 'scan', 'contract', 'table',
  'doors', 'lyric', 'child', 'tiles',
];

const IMAGE_LAYOUTS = ['full', 'inset', 'side', 'panel', 'float', 'margin', 'rail'];

// Set by renderBlocks while it renders an article that carries a הערות צד
// block. In that article [^n] marks a side note in the margin rather than a
// footnote at the foot of the page.
var SIDENOTES = false;

// Set by renderBlocks between a חוזה block and the divider that ends it.
// Inside a contract a text block is a run of clauses: a paragraph that is all
// bold is the clause's heading, and a paragraph that opens with its number
// (א.1, 2.3) hangs that number in the margin.
var CONTRACT = false;

const OPENING_SOURCES = {
  book: 'מתוך ״עיניים גדולות זה לא טוב״',
  library: 'מתוך סיפור שהתקבל בספרייה',
};

// Kana, kanji and the Japanese marks between them.
const JA_RUN = /[\u3005\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+/g;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Inline marks inside a text block. Deliberately few: links, italics for
// mid-sentence emphasis, bold where the author's own text has it, and
// footnote marks.
//
// A link to another article, [מאמר 2](/library/article-02), stays an ordinary
// link in the HTML; article-notes.js gives it a popover with the title.
function inline(text) {
  var out = esc(text);
  // Hebrew quotation marks (״) stay on the line of the word they hug: after
  // a ? or ! the browser would otherwise break before a closing ״ and leave it
  // alone at the start of the next line (Ronit, 2026-11-19). An invisible
  // word joiner (U+2060) between the mark and its word prevents the break.
  out = out.replace(/(\S)״/g, '$1\u2060״').replace(/״(?=\S)/g, '״\u2060');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g,
    function (_, label, url) {
      var lib = url.match(/^\/library\/([a-z0-9-]+)$/);
      if (lib) {
        return '<a class="a-xref" href="' + esc(url) + '" data-slug="' + lib[1] + '">' + label + '</a>';
      }
      if (url.charAt(0) === '/') return '<a href="' + esc(url) + '">' + label + '</a>';
      return '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + label + '</a>';
    });
  // {{מילה|הערה}}: a word marked as an article link is (dotted gold
  // underline); the note opens in the same balloon on hover, or on a tap on a
  // phone (״זו ילדותי השנייה״, 2026-12-16). Without the script, and on paper,
  // the note follows the word in brackets.
  out = out.replace(/\{\{([^{}|\n]+)\|([^{}\n]+)\}\}/g, function (_, word, note) {
    return '<span class="a-gloss" tabindex="0" data-gloss="' + note.trim() + '">' + word +
      '</span><span class="a-gloss-print"> (' + note.trim() + ')</span>';
  });
  // [[…]]: a source set small inside a sentence, after the words it gives
  // the source of (the Rambam in ״בואי, אמא״, 2026-12-03). The text keeps
  // its brackets; only the size and colour change.
  out = out.replace(/\[\[([^\[\]\n]+)\]\]/g, '<span class="a-incite">$1</span>');
  // ==…==: a sentence lifted inside its paragraph, not set apart from it:
  // Assistant, a step larger, in the heading green (״זו ילדותי השנייה״,
  // 2026-12-16).
  out = out.replace(/==([^=\n]+)==/g, '<span class="a-lift">$1</span>');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  // Japanese is marked as Japanese, so the browser draws the Japanese forms of
  // the characters (not the Chinese ones) in a Japanese face.
  out = out.replace(JA_RUN, '<span class="a-ja" lang="ja">$&</span>');
  out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  if (SIDENOTES) {
    // The marker hugs the word it annotates: a space typed before it would
    // stand between the word and its number.
    out = out.replace(/\s?\[\^(\d{1,3})\]/g, function (_, n) {
      return '<sup class="sn-ref"><a href="#sn-' + n + '" data-sn="' + n + '"' +
        ' aria-label="הערת צד ' + n + '">' + n + '</a></sup>';
    });
  }
  out = out.replace(/\[\^(\d{1,3})\]/g, function (_, n) {
    return '<sup class="fn-ref"><a href="#fn-' + n + '" id="fnref-' + n + '">' + n + '</a></sup>';
  });
  return out;
}

// The article's literary title. A source in brackets at its end, as in
// ״…״ (בראשית מד, ל), is set small after the line rather than at its size.
function titleLead(text) {
  var m = String(text || '').match(/^(.*\S)\s+(\([^()]+\))\s*$/);
  if (!m) return esc(text);
  return esc(m[1]) + ' <span class="a-title-cite">' + esc(m[2]) + '</span>';
}

// A blank line starts a new paragraph; a single newline is a line break.
function paragraphs(text, cls) {
  var klass = cls ? ' class="' + cls + '"' : '';
  return String(text || '')
    .split(/\n{2,}/)
    .map(function (p) { return p.trim(); })
    .filter(Boolean)
    .map(function (p) { return '<p' + klass + '>' + inline(p).replace(/\n/g, '<br>') + '</p>'; })
    .join('\n');
}

// The paragraphs of a contract's clauses. The number stays in the text, so a
// copied clause keeps it; it is only set apart to hang in the margin.
function clauses(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map(function (p) { return p.trim(); })
    .filter(Boolean)
    .map(function (p) {
      if (/^\*\*[^*\n]+\*\*$/.test(p)) {
        return '<p class="a-cl-head">' + inline(p.slice(2, -2)) + '</p>';
      }
      var m = p.match(/^([א-ת]\.\d+|\d+\.\d+)\s+([\s\S]*)$/);
      if (m) {
        return '<p class="a-cl"><span class="a-cl-no">' + m[1] + '</span> ' +
          inline(m[2]).replace(/\n/g, '<br>') + '</p>';
      }
      return '<p>' + inline(p).replace(/\n/g, '<br>') + '</p>';
    })
    .join('\n');
}

// A rubber stamp in violet ink, its lines set round and across it: the first
// line on the rim, the rest in the middle. The words are the article's own.
function stamp(lines) {
  var ls = (Array.isArray(lines) ? lines : String(lines || '').split('\n'))
    .map(function (l) { return String(l).trim(); }).filter(Boolean);
  if (!ls.length) return '';
  var rim = ls.length > 1 ? ls[0] : '';
  var mid = ls.length > 1 ? ls.slice(1) : ls;
  var y0 = 64 - (mid.length - 1) * 8;
  return '<svg class="a-stamp" viewBox="0 0 120 120" aria-hidden="true">' +
    '<g filter="url(#a-rubber)" fill="none" stroke="#5A4A9C">' +
    '<circle cx="60" cy="60" r="55" stroke-width="3.2"/>' +
    '<circle cx="60" cy="60" r="48" stroke-width="1.2"/>' +
    '<circle cx="60" cy="60" r="31" stroke-width="1.2"/>' +
    '<g fill="#5A4A9C" stroke="none" text-anchor="middle" font-family="Frank Ruhl Libre,serif" font-weight="700">' +
    (rim ? '<text x="60" y="22" font-size="9.5">' + esc(rim) + '</text>' : '') +
    mid.map(function (l, i) {
      return '<text x="60" y="' + (y0 + i * 16) + '" font-size="13">' + esc(l) + '</text>';
    }).join('') +
    '<text x="60" y="105" font-size="11" font-weight="400">✶ ✶ ✶</text>' +
    '</g></g></svg>';
}

// The rubber stamp's texture, defined once in a contract.
var STAMP_FILTER = '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' +
  '<filter id="a-rubber" x="-10%" y="-10%" width="120%" height="120%">' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n"/>' +
  '<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.3" result="holes"/>' +
  '<feComposite in="SourceGraphic" in2="holes" operator="in" result="t"/>' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="9" result="w"/>' +
  '<feDisplacementMap in="t" in2="w" scale="2.4"/>' +
  '</filter></svg>';

// A quotation set as a heading or a verse, with its source under it in small
// type. With a source the marks are the renderer's, as in motto(): any the
// author typed are stripped first, so none are doubled.
function quoted(text, cite) {
  var t = String(text || '').trim();
  if (!String(cite || '').trim()) return inline(t).replace(/\n/g, '<br>');
  t = t.replace(/^["״“”]+|["״“”]+$/g, '').trim();
  return '״' + inline(t).replace(/\n/g, '<br>') + '״';
}
function citeLine(cite, cls) {
  var c = String(cite || '').trim();
  return c ? '<p class="' + cls + '">' + inline(c).replace(/\n/g, '<br>') + '</p>' : '';
}

// A line of verse under a heading, with its source. Used on its own under the
// article title, and inside a domino between the heading and the first
// paragraph — one look for both, so they cannot drift apart.
// The line is always quoted and its source follows on the same line, so the
// marks are added here rather than typed: typed ones would drift between
// articles. Any the author did type are stripped first, so none are doubled.
function motto(text, by) {
  var t = String(text || '').trim().replace(/^["״“”]+|["״“”]+$/g, '').trim();
  if (!t) return '';
  return '<div class="a-motto"><p>' +
    '״' + inline(t).replace(/\n/g, '<br>') + '״' +
    (by ? ' <cite>— ' + esc(by) + '</cite>' : '') +
    '</p></div>';
}

function renderBlock(b) {
  if (!b || BLOCK_TYPES.indexOf(b.type) < 0) return '';

  switch (b.type) {

    // The literary entry. Carries its source, because Ronit quotes clinical and
    // reader material and the label is the ethics, not decoration.
    case 'opening': {
      var label = b.source === 'free'
        ? (b.source_text || '')
        : (OPENING_SOURCES[b.source] || '');
      return '<section class="a-opening">' +
        (label ? '<div class="a-opening-src">' + esc(label) + '</div>' : '') +
        paragraphs(b.body) +
        '</section>';
    }

    // One domino: the seam, then the heading, then its paragraphs.
    // The heading is a statement, never a label, and never numbered.
    case 'domino':
      return '<div class="a-seam" aria-hidden="true"><i></i><b></b><i></i></div>' +
        // A heading may be set large (size 'large'): the title of a whole
        // movement rather than of one domino — ״דלתות מסתובבות״, which names
        // the doors that follow (Ronit, 2026-11-19).
        '<section class="a-domino' + (b.size === 'large' ? ' a-domino-large' : '') + '">' +
        (b.heading ? '<h2>' + inline(b.heading) + '</h2>' : '') +
        motto(b.motto, b.motto_by) +
        paragraphs(b.body) +
        '</section>';

    case 'text':
      return '<section class="a-text' + (b.style === 'rule' && !CONTRACT ? ' a-text-rule' : '') + '">' +
        (CONTRACT ? clauses(b.body) : paragraphs(b.body)) + '</section>';

    // חוזה: the head of a contract, set as a typed document on its own sheet
    // that steps out past the column. Everything after it, up to the next
    // divider, is the contract's body: renderBlocks wraps it in the sheet, so
    // this returns the section OPEN. Each row is a printed label and the
    // typed value on a dotted line; a row may carry a signature image (the
    // value, if any, is its description) or a stamp beside it.
    case 'contract': {
      var crow = (Array.isArray(b.rows) ? b.rows : [])
        .filter(function (r) { return r && (String(r.label || '').trim() || String(r.value || '').trim()); })
        .map(function (r) {
          var val;
          if (r.img !== undefined) {
            val = r.img
              ? '<img class="a-ct-sign" src="' + esc(r.img) + '" alt="' + esc(r.value || '') + '">'
              : '<span class="a-ct-sign-empty" role="img" aria-label="' + esc(r.value || '') + '"></span>';
          } else {
            val = inline(String(r.value || '').trim());
          }
          var st = r.stamp ? stamp(r.stamp) : '';
          return '<div class="a-ct-row' + (r.img !== undefined ? ' a-ct-row-sign' : '') + '">' +
            '<dt>' + inline(String(r.label || '').trim()) + '</dt>' +
            '<dd' + (st ? ' class="a-ct-stamped"' : '') + '>' + val + st + '</dd></div>';
        }).join('');
      return '<section class="a-contract">' + STAMP_FILTER +
        '<header class="a-ct-head">' +
        (String(b.title || '').trim() ? '<h2 class="a-ct-title">' + inline(String(b.title).trim()) + '</h2>' : '') +
        (String(b.sub || '').trim() ? '<p class="a-ct-sub">' + inline(String(b.sub).trim()) + '</p>' : '') +
        (crow ? '<dl class="a-ct-rows">' + crow + '</dl>' : '') +
        '</header>';
    }

    // טבלה: a header row and rows of cells, read from the reading edge. Used
    // for a contract's definitions; plain enough for any article.
    case 'table': {
      var head = (Array.isArray(b.head) ? b.head : []).filter(function (c) { return String(c || '').trim(); });
      var trs = (Array.isArray(b.rows) ? b.rows : [])
        .filter(function (r) { return Array.isArray(r) && r.some(function (c) { return String(c || '').trim(); }); })
        .map(function (r) {
          return '<tr>' + r.map(function (c) { return '<td>' + inline(String(c || '').trim()) + '</td>'; }).join('') + '</tr>';
        }).join('');
      if (!trs) return '';
      return '<div class="a-table-wrap"><table class="a-table">' +
        (head.length ? '<thead><tr>' + head.map(function (c) { return '<th scope="col">' + inline(String(c).trim()) + '</th>'; }).join('') + '</tr></thead>' : '') +
        '<tbody>' + trs + '</tbody></table></div>';
    }

    // דלתות: one scene, two parallel realities side by side — ״בדלת אחת״ and
    // ״בדלת השנייה״ (first set for ״הכול בסדר?״, 2026-11-19). Each side is a
    // doorway; both open on the same sentence, the threshold, and part after
    // it. The two are drawn identically: neither is the right one.
    // The page's article-doors.js hangs a closed door in each doorway, which
    // the reader opens. Without it (WhatsApp, print, the admin preview) the
    // doorways simply stand open and the text is there.
    case 'doors': {
      var sides = [b.one, b.two];
      if (!sides.some(function (x) { return String(x || '').trim(); })) return '';
      var names = [String(b.label_one || '').trim() || 'בדלת אחת', String(b.label_two || '').trim() || 'בדלת השנייה'];
      // The sign on the door itself names the door, not the reality behind
      // it: ״דלת אחת״, ״דלת שנייה״ (Ronit, 2026-11-19).
      var plates = [String(b.plate_one || '').trim() || 'דלת אחת', String(b.plate_two || '').trim() || 'דלת שנייה'];
      return '<section class="a-doors"' + (b.image ? ' data-door="' + esc(b.image) + '"' : '') + '>' +
        (String(b.heading || '').trim() ? '<h3 class="a-doors-h">' + inline(String(b.heading).trim()) + '</h3>' : '') +
        '<div class="a-doors-pair">' + sides.map(function (body, i) {
          return '<div class="a-door a-door-' + (i ? 'two' : 'one') + '"><div class="a-door-frame"><div class="a-door-opening">' +
            '<div class="a-door-room"><div class="a-door-inside">' +
            '<div class="a-door-label" data-name="' + esc(names[i]) + '" data-plate="' + esc(plates[i]) + '">' + esc(names[i]) + '</div>' +
            paragraphs(body) + '</div></div></div></div></div>';
        }).join('') + '</div></section>';
    }

    // שיר: lines of a song, set in David Libre in the heading green (first
    // set for ״בואי, אמא״, 2026-12-03). A credit (מילים / לחן) stands in the
    // margin beside the lines on a wide screen, under them on a narrow one.
    // style 'stanza': the whole verse on a warm ground that runs on into the
    // paragraphs that answer it (b.after), all in one section.
    case 'lyric': {
      var lv = String(b.body || '').trim();
      if (!lv) return '';
      var lyr = '<div class="a-lyric-lines">' +
        '<p class="a-lyric">' + inline(lv).replace(/\n/g, '<br>') + '</p>' +
        (String(b.credit || '').trim()
          ? '<p class="a-lyric-credit">' + inline(String(b.credit).trim()).replace(/\n/g, '<br>') + '</p>' : '') +
        '</div>';
      if (b.style === 'stanza') {
        return '<section class="a-stanza"><div class="a-stanza-head">' + lyr +
          '<div class="a-stanza-mark" aria-hidden="true"><i></i><b></b><i></i></div></div>' +
          paragraphs(b.after) + '</section>';
      }
      // 'card': the verse on a soft cream card with a green line along it,
      // in Assistant and the heading green (״זו ילדותי השנייה״, 2026-12-16).
      if (b.style === 'card') return '<div class="a-lyric-block a-lyric-card">' + lyr + '</div>';
      return '<div class="a-lyric-block">' + lyr + '</div>';
    }

    // קול הילד: the child's voice, line by line in a cream card, every line
    // its own (the breaks are part of the text). Thin rules stand on both
    // sides of the card. b.band lays one faint green band across it, as in
    // the design: {dir:'h', at:20} a band across at 20% of the height,
    // {dir:'v', at:22} a band down, 22% in from the left.
    case 'child': {
      var cl = (Array.isArray(b.lines) ? b.lines : String(b.body || '').split('\n'))
        .map(function (l) { return String(l).trim(); }).filter(Boolean);
      if (!cl.length) return '';
      var band = '';
      if (b.band && isFinite(+b.band.at)) {
        var at = Math.max(0, Math.min(100, +b.band.at));
        band = b.band.dir === 'v'
          ? '<span class="a-child-band a-child-band-v" aria-hidden="true" style="left:calc(' + at + '% - 20px)"></span>'
          : '<span class="a-child-band a-child-band-h" aria-hidden="true" style="top:' + at + '%"></span>';
      }
      return '<div class="a-child"><div class="a-child-card">' + band +
        cl.map(function (l) { return '<p>' + inline(l) + '</p>'; }).join('') +
        '</div></div>';
    }

    // Body font, bold, but in the heading green — colour and spacing separate
    // it from emphasis without introducing a fourth size.
    case 'subheading':
      return '<h3 class="a-sub">' + esc(b.text || '') + '</h3>';

    case 'quote':
      return '<blockquote class="a-quote">' + paragraphs(b.body) +
        (b.attribution ? '<cite>' + inline(b.attribution) + '</cite>' : '') +
        '</blockquote>';

    // Introduces a term in THIS article's context. The canonical definition
    // lives in the מילון; this box will link to it once that exists.
    case 'term':
      return '<aside class="a-term">' +
        '<div class="a-term-name">' + esc(b.name || '') +
          (b.name_en ? '<span> · ' + esc(b.name_en) + '</span>' : '') + '</div>' +
        paragraphs(b.body) +
        (b.link ? '<a class="a-term-link" href="' + esc(b.link) +
          '" target="_blank" rel="noopener">להגדרה המלאה ←</a>' : '') +
        '</aside>';

    // Four treatments, because one does not fit every photograph. A landscape
    // archive shot wants the full column; a portrait at that width becomes a
    // wall. 'side' and 'panel' reproduce the boxes from the designed PDF, where
    // an image sits beside its text rather than interrupting it.
    case 'image': {
      if (!b.src) return '';
      const layout = IMAGE_LAYOUTS.indexOf(b.layout) > -1 ? b.layout : 'full';
      // width/height (optional): the picture's proportions, so the text does
      // not jump while it loads (״זו ילדותי השנייה״, 2026-12-16).
      const dims = (+b.width > 0 && +b.height > 0)
        ? ' width="' + (+b.width) + '" height="' + (+b.height) + '"' : '';
      const img = '<img src="' + esc(b.src) + '" alt="' + esc(b.alt || '') + '"' + dims + ' loading="lazy">';
      const cap = b.credit ? '<figcaption>' + esc(b.credit) + '</figcaption>' : '';
      // עמודת האיורים (״זו ילדותי השנייה״, 2026-12-16): on a wide screen
      // assets/article-rail.js lifts these pictures into a column on the left,
      // where each joins the ones before it as the reading reaches its place.
      // Here, in the text, it stands as on a phone, in print, and without the
      // script.
      if (layout === 'rail') {
        return '<figure class="a-figure a-figure-rail" data-rail="' + (+b.rail || 0) + '">' + img + '</figure>';
      }
      if (layout === 'panel') {
        // The credit rides on the image itself, so the media column can fill its
        // whole height instead of being pushed up by a caption beneath it.
        return '<figure class="a-figure a-figure-panel' + (b.wide ? ' a-figure-panel-wide' : '') + '">' +
          '<div class="a-figure-media">' + img + cap + '</div>' +
          '<div class="a-figure-text">' +
            '<div class="a-figure-accent" aria-hidden="true"><b></b><i></i></div>' +
            (b.title ? '<div class="a-figure-label">' + esc(b.title) + '</div>' : '') +
            paragraphs(b.body || '') +
          '</div>' +
          '</figure>';
      }
      if (layout === 'side') {
        return '<figure class="a-figure a-figure-side">' +
          '<div class="a-figure-media">' + img + cap + '</div>' +
          (b.body ? '<div class="a-figure-text">' + paragraphs(b.body) + '</div>' : '') +
          '</figure>';
      }
      // An inset may be set wider (wide:true): about two thirds of the column,
      // for illustrations that stand in the text (״זו ילדותי השנייה״, 2026-12-16).
      const wide = (layout === 'inset' && b.wide) ? ' a-figure-inset-wide' : '';
      return '<figure class="a-figure a-figure-' + layout + wide + '">' + img + cap + '</figure>';
    }

    // אריחים: the illustrations again, one after another, where the reading
    // ends: the whole sequence. Hidden where the rail column is.
    case 'tiles': {
      var tl = (Array.isArray(b.items) ? b.items : []).filter(function (t) { return t && t.src; })
        .map(function (t) {
          var d = (+t.width > 0 && +t.height > 0) ? ' width="' + (+t.width) + '" height="' + (+t.height) + '"' : '';
          return '<img src="' + esc(t.src) + '" alt="' + esc(t.alt || '') + '"' + d + ' loading="lazy">';
        }).join('');
      return tl ? '<div class="a-tiles">' + tl + '</div>' : '';
    }

    // The bullet is the gold diamond, tying lists to the divider motif.
    case 'list': {
      var items = (Array.isArray(b.items) ? b.items : [])
        .filter(function (i) { return String(i || '').trim(); })
        .map(function (i) { return '<li>' + inline(i) + '</li>'; }).join('');
      if (!items) return '';
      // A run of parallel lines that steps out past the column's reading
      // edge, each hung on a green diamond.
      if (b.style === 'hang') return '<ul class="a-list a-list-hang">' + items + '</ul>';
      return b.ordered
        ? '<ol class="a-list a-list-num">' + items + '</ol>'
        : '<ul class="a-list">' + items + '</ul>';
    }

    case 'fact':
      return '<aside class="a-fact">' +
        (b.title ? '<div class="a-fact-title">' + esc(b.title) + '</div>' : '') +
        paragraphs(b.body) + '</aside>';

    case 'motto':
      return motto(b.body, b.attribution);

    // A sentence set larger in the running text, to break a long stretch of
    // prose. Not a heading: light, not bold, and carrying no structure.
    // Centred in the text by default; 'box' sets one or more short paragraphs
    // in the white card, in their own place in the text, never repeated.
    case 'keyline':
      if (!String(b.body || '').trim() && !(b.style === 'band' && Array.isArray(b.items) && b.items.length)) return '';
      if (b.style === 'box') {
        return '<div class="a-keyline a-keyline-box">' + paragraphs(b.body) + '</div>';
      }
      // On the line of a passage (as text style 'rule'), each paragraph on a
      // faint green ground: the sentences to stop on inside an argument
      // (״בואי, אמא״, 2026-12-03).
      // 'wide': lines set apart on a card the width of the page, stepping out
      // past the column, a green line above and below it; each line of the
      // body its own line (״זו ילדותי השנייה״, 2026-12-16).
      if (b.style === 'wide') {
        return '<div class="a-keyline-wide">' + String(b.body).trim().split(/\n+/)
          // a dash keeps to the word before it: never the first thing on a line
          .map(function (l) { return '<p>' + inline(l.trim()).replace(/ ([-–]) /g, '\u00a0$1 ') + '</p>'; }).join('') + '</div>';
      }
      // 'tint': a line on a see-through green band across the page
      // (״זו ילדותי השנייה״, 2026-12-16).
      // 'lines': a run of short sentences broken into lines like a poem, in
      // the text's own place, indented, not set apart in a card
      // (״זו ילדותי השנייה״, 2026-12-16).
      if (b.style === 'lines') {
        return '<p class="a-keyline-lines">' +
          inline(String(b.body).trim()).replace(/\n/g, '<br>') + '</p>';
      }
      // 'refrain': a line that comes back later in the text, set the same
      // way both times so the reader hears the return: Assistant, in a deep
      // gold, in its own place in the text (״זו ילדותי השנייה״, 2026-12-16).
      if (b.style === 'refrain') {
        return '<p class="a-keyline-refrain">' + inline(String(b.body).trim()) + '</p>';
      }
      if (b.style === 'tint') {
        return '<div class="a-keyline-tint"><p>' +
          inline(String(b.body).trim()).replace(/\n/g, '<br>') + '</p></div>';
      }
      if (b.style === 'marked') {
        return '<div class="a-keyline-marked">' +
          paragraphs(b.body).replace(/<p>/g, '<p class="a-marked">') + '</div>';
      }
      // A closing: the cream band that steps out past the column, for the
      // paragraphs that end the whole article.
      // Its lines may be items: each hung on the green diamond of the
      // parallel lines, so a closing can answer a list made earlier.
      if (b.style === 'band') {
        var bandItems = (Array.isArray(b.items) ? b.items : [])
          .filter(function (i) { return String(i || '').trim(); })
          .map(function (i) { return '<li>' + inline(String(i).trim()) + '</li>'; }).join('');
        return '<div class="a-keyline a-keyline-band">' +
          '<div class="a-band-mark" aria-hidden="true"><i></i><b></b><i></i></div>' +
          paragraphs(b.body) +
          (bandItems ? '<ul class="a-band-list">' + bandItems + '</ul>' : '') +
          // b.close: a closing sentence under the list, still in the band
          (String(b.close || '').trim() ? paragraphs(b.close, 'a-band-close') : '') + '</div>';
      }
      return '<p class="a-keyline">' + inline(String(b.body).trim()).replace(/\n/g, '<br>') + '</p>';

    // Several voices in a row — the design's own treatment, ported from
    // article.dc.html: the name in gold at the start of the first paragraph,
    // thin rules between them. Six quote panels in a row would be a wall.
    case 'voices': {
      var voices = (Array.isArray(b.items) ? b.items : [])
        .filter(function (v) { return v && String(v.body || '').trim(); })
        .map(function (v) {
          var html = paragraphs(v.body);
          if (v.name) {
            html = html.replace('<p>', '<p><span class="a-voice-name">' + esc(v.name) + '</span> ');
          }
          return '<div class="a-voice">' + html + '</div>';
        }).join('');
      if (!voices) return '';
      return '<section class="a-voices">' +
        (b.source ? '<div class="a-voices-src">' + esc(b.source) + '</div>' : '') +
        voices + '</section>';
    }

    case 'divider':
      return '<div class="a-seam" aria-hidden="true"><i></i><b></b><i></i></div>';

    // A part of the article, opened by a large heading (it may run over two
    // lines) and an optional line under it. Everything after it, up to the
    // next part, belongs to it: renderBlocks wraps them in its section, so
    // this returns the section OPEN.
    case 'part': {
      var ph = String(b.heading || '').trim();
      if (!ph) return '';
      return '<div class="a-seam" aria-hidden="true"><i></i><b></b><i></i></div>' +
        '<section class="a-part"><header class="a-part-head">' +
        '<h2 class="a-part-title">' + quoted(ph, b.cite) + '</h2>' +
        citeLine(b.cite, 'a-part-cite') +
        (String(b.sub || '').trim() ? '<p class="a-part-sub">' + inline(String(b.sub).trim()) + '</p>' : '') +
        '</header>';
    }

    // A unit inside a part, opened by a verse (centred) or by a heading. It
    // runs until the next unit, part or divider, and the design shows that
    // reach: the opener is the top of the unit, not a pause between
    // paragraphs. Returned OPEN, like a part. An empty unit opens nothing; it
    // only closes the one before it.
    case 'unit': {
      var verse = String(b.verse || '').trim();
      var uh = String(b.heading || '').trim();
      if (verse) {
        return '<section class="a-unit a-unit-verse"><header class="a-unit-head">' +
          '<p class="a-verse">' + quoted(verse, b.cite) + '</p>' +
          citeLine(b.cite, 'a-verse-cite') +
          '<div class="a-unit-mark" aria-hidden="true"><i></i><b></b><i></i></div>' +
          '</header>';
      }
      if (uh) {
        return '<section class="a-unit a-unit-heading"><header class="a-unit-head">' +
          '<h3 class="a-unit-title">' + inline(uh) + '</h3></header>';
      }
      return '';
    }

    // הערות צד. In the margin beside their marker on a wide screen, in a
    // popover on a phone — article-notes.js does both. Without the script,
    // and on paper, they stand here as a numbered list.
    case 'sidenotes': {
      var sn = (Array.isArray(b.items) ? b.items : [])
        .filter(function (i) { return i && (String(i.label || '').trim() || String(i.body || '').trim()); })
        .map(function (it, i) {
          var n = i + 1;
          var label = String(it.label || '').trim();
          var body = String(it.body || '').trim();
          // The closing reference is Latin inside Hebrew. Isolated, it keeps
          // its own order and its brackets when the line breaks inside it.
          // A note may end in a working marker in bold brackets, after the
          // reference; the reference is still the one isolated.
          var src = body.match(/^([\s\S]*?)\s*(\([^()]*[A-Za-z][^()]*\))(\s*\*\*\[[^\]]*\]\*\*)?\s*$/);
          return '<li class="a-sn" id="sn-' + n + '" data-sn="' + n + '">' +
            '<span class="a-sn-num">' + n + '</span>' +
            (label ? '<b class="a-sn-label">' + inline(label) + '</b>' + (body ? ' – ' : '') : '') +
            (src ? inline(src[1]) + ' <span class="a-sn-src" dir="ltr">' + inline(src[2]) + '</span>' +
                   (src[3] ? ' ' + inline(src[3].trim()) : '')
                 : inline(body)) + '</li>';
        }).join('');
      if (!sn) return '';
      return '<section class="a-sidenotes" aria-label="הערות צד"><ol>' + sn + '</ol></section>';
    }

    // The sources at the end: small, and part of the article. A reference
    // list (items, APA) is set left to right with hanging indents under its
    // Hebrew title; a plain body stays a single line.
    case 'sources': {
      var refs = (Array.isArray(b.items) ? b.items : [])
        .filter(function (i) { return String(i || '').trim(); })
        .map(function (i) { return '<li>' + inline(String(i).trim()) + '</li>'; }).join('');
      if (refs) {
        return '<section class="a-refs"><h3 class="a-refs-title">' +
          esc(String(b.title || '').trim() || 'מקורות') + '</h3>' +
          '<ul dir="ltr" lang="en">' + refs + '</ul></section>';
      }
      if (!String(b.body || '').trim()) return '';
      return '<p class="a-sources">' + inline(String(b.body).trim()) + '</p>';
    }

    // תיבה יפנית: a term, a few terms, or a paragraph from Japanese culture.
    // Each term carries its characters in a red-ink seal (a hanko) that runs
    // the height of its entry; a fine line in the same ink stands just outside
    // the box's reading edge, with a diamond at its middle.
    case 'jbox': {
      var rows = (Array.isArray(b.items) ? b.items : [])
        .filter(function (it) { return it && (String(it.name || '').trim() || String(it.body || '').trim()); })
        .map(function (it) {
          var seal = String(it.seal || '').trim();
          return '<div class="a-jbox-row' + (seal ? '' : ' a-jbox-noseal') + '">' +
            (seal ? '<div class="a-jbox-seal" lang="ja">' + esc(seal) + '</div>' : '') +
            '<div class="a-jbox-entry">' +
              (String(it.name || '').trim() ? '<div class="a-jbox-name">' + inline(String(it.name).trim()) + '</div>' : '') +
              paragraphs(it.body) +
            '</div></div>';
        }).join('');
      var jt = String(b.title || '').trim();
      var jl = String(b.lead || '').trim();
      var jb = String(b.body || '').trim();
      if (!rows && !jl && !jb) return '';
      return '<aside class="a-jbox">' +
        (jt ? '<div class="a-jbox-title">' + inline(jt) + '</div>' : '') +
        (jl ? paragraphs(jl, 'a-jbox-lead') : '') +
        paragraphs(jb) + rows +
        '</aside>';
    }

    // A passage from the book, as the pages it is printed on. Each page is
    // the whole page: paper and the spine's shadow run all of it, the ink
    // outside the passage is lighter (in the image), and a gold line stands
    // beside the passage (b.pages[].mark, % of the page's height). Two pages
    // are an open spread, stepping out past the column where there is room.
    // Until the scans are in, an empty frame holds the place; the passage's
    // text (b.text) is the scan's description, not shown on the page.
    case 'scan': {
      var pages = (Array.isArray(b.pages) ? b.pages : []).filter(function (pg) { return pg && pg.src; });
      if (pages.length) {
        var nums = pages.map(function (pg) { return pg.page; }).filter(Boolean);
        var cap = b.credit ? esc(b.credit)
          : 'מתוך <b>״עיניים גדולות זה לא טוב״</b>' + (nums.length
            ? ', עמ׳ ' + (nums.length > 1 ? '<span dir="ltr">' + nums[0] + '–' + nums[nums.length - 1] + '</span>' : nums[0])
            : '');
        var pgs = pages.map(function (pg, i) {
          var m = Array.isArray(pg.mark) ? pg.mark : null;
          return '<div class="a-book-page ' + (pg.page % 2 ? 'a-book-l' : 'a-book-r') + '">' +
            '<img src="' + esc(pg.src) + '"' + (pg.w ? ' width="' + pg.w + '" height="' + pg.h + '"' : '') +
            ' alt="' + (i === 0 ? esc(b.alt || b.text || '') : '') + '" loading="lazy">' +
            (m ? '<span class="a-book-mark" style="top:' + (+m[0]).toFixed(2) + '%;height:' + (m[1] - m[0]).toFixed(2) + '%"></span>' : '') +
            '</div>';
        }).join('');
        return '<figure class="a-book' + (pages.length > 1 ? ' a-book-spread' : '') + '">' +
          '<div class="a-book-pages">' + pgs + '</div><figcaption>' + cap + '</figcaption></figure>';
      }
      if (!b.src) return '<div class="a-scan a-scan-empty" aria-hidden="true"></div>';
      return '<figure class="a-scan"><img src="' + esc(b.src) + '" alt="' + esc(b.alt || '') + '" loading="lazy">' +
        (b.credit ? '<figcaption>' + esc(b.credit) + '</figcaption>' : '') + '</figure>';
    }

    case 'footnotes': {
      var notes = (Array.isArray(b.items) ? b.items : [])
        .filter(function (i) { return String(i || '').trim(); })
        .map(function (t, i) {
          var n = i + 1;
          return '<li id="fn-' + n + '"><span class="fn-num">' + n + '</span>' +
            inline(t) + ' <a class="fn-back" href="#fnref-' + n + '">↩</a></li>';
        }).join('');
      if (!notes) return '';
      return '<section class="a-footnotes"><ol>' + notes + '</ol></section>';
    }
  }
  return '';
}

// Parts and units are opened by their block and closed here, by whatever
// comes next: a unit by the next unit, part, domino or divider; a part by the
// next part or a divider. A contract runs to the next divider (or another
// contract), with its parts and units inside it. The editor stays a flat list
// of blocks.
function renderBlocks(blocks) {
  if (!Array.isArray(blocks)) return '';
  var out = [], inPart = false, inUnit = false, inContract = false;
  function closeUnit() { if (inUnit) { out.push('</section>'); inUnit = false; } }
  function closePart() { closeUnit(); if (inPart) { out.push('</section>'); inPart = false; } }
  function closeContract() {
    closePart();
    if (inContract) { out.push('</section>'); inContract = false; CONTRACT = false; }
  }

  SIDENOTES = blocks.some(function (b) {
    return b && b.type === 'sidenotes' && Array.isArray(b.items) && b.items.length;
  });
  try {
    blocks.forEach(function (b) {
      if (!b || BLOCK_TYPES.indexOf(b.type) < 0) return;
      var html;
      if (b.type === 'contract') {
        closeContract();
        html = renderBlock(b);
        if (html) { out.push(html); inContract = true; CONTRACT = true; }
        return;
      }
      if (b.type === 'part') {
        closePart();
        html = renderBlock(b);
        if (html) { out.push(html); inPart = true; }
        return;
      }
      if (b.type === 'unit') {
        closeUnit();
        html = renderBlock(b);
        if (html) { out.push(html); inUnit = true; }
        return;
      }
      if (b.type === 'domino') closeUnit();
      if (b.type === 'divider') closeContract();
      html = renderBlock(b);
      if (html) out.push(html);
    });
    closeContract();
  } finally {
    SIDENOTES = false;
    CONTRACT = false;
  }
  return out.join('\n');
}

module.exports = { renderBlocks, renderBlock, motto, BLOCK_TYPES, OPENING_SOURCES, IMAGE_LAYOUTS, esc, inline, paragraphs, titleLead };
