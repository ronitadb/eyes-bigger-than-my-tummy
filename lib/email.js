const crypto = require('crypto');

// `attachments` is an optional array of { filename, path } where path is a
// public URL. Resend fetches it server-side — the only workable route from a
// serverless function, which has no local disk to read a file from.
async function sendEmail({ to, subject, html, attachments }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('RESEND_API_KEY not configured');

  // Mail clients show the display name if there is one, and fall back to the
  // local part of the address otherwise — which is why a bare address like
  // info@… shows up in the inbox as just "info". RESEND_FROM_EMAIL may already
  // contain a display name, in which case it is used as-is.
  const fromAddress = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  const fromName = process.env.RESEND_FROM_NAME || '';
  const from = (fromName && !fromAddress.includes('<'))
    ? `${fromName} <${fromAddress}>`
    : fromAddress;

  const payload = { from, to: [to], subject, html };
  if (Array.isArray(attachments) && attachments.length) {
    payload.attachments = attachments
      .filter(function (a) { return a && a.filename && a.path; })
      .map(function (a) { return { filename: a.filename, path: a.path }; });
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error ${res.status}: ${body}`);
  }

  return res.json();
}

function unsubscribeToken(email) {
  const secret = process.env.UNSUBSCRIBE_SECRET || 'fallback-secret';
  return crypto.createHmac('sha256', secret).update(email.toLowerCase()).digest('hex').slice(0, 32);
}

function unsubscribeUrl(email) {
  const base = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : 'https://www.beityeladim.co.il';
  const token = unsubscribeToken(email);
  return `${base}/api/unsubscribe?email=${encodeURIComponent(email)}&token=${token}`;
}

const MONTHS = ['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
var DAYS_HE = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
var ORDINALS_HE = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שביעי','שמיני'];

function toLocalDate(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  return new Date(String(val).slice(0, 10) + 'T00:00:00');
}

function formatDate(val) {
  var d = toLocalDate(val);
  if (!d || isNaN(d.getTime())) return '';
  return d.getDate() + ' ב' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
}

function formatDayName(val) {
  var d = toLocalDate(val);
  if (!d || isNaN(d.getTime())) return '';
  return 'יום ' + DAYS_HE[d.getDay()];
}

function formatTime(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return String(val.getHours()).padStart(2, '0') + ':' + String(val.getMinutes()).padStart(2, '0');
  }
  return String(val).slice(0, 5);
}

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// A paragraph written between [[ and ]] is set in a box, as the meeting
// details are: for the one line in a letter that must not be missed.
function textToHtmlParagraphs(text) {
  return text
    .split(/\n\n+/)
    .map(function (para) {
      var box = /^\[\[[\s\S]*\]\]$/.test(para.trim());
      if (box) para = para.trim().slice(2, -2).trim();
      var lines = para.split(/\n/).map(function (line) {
        var escaped = escHtml(line);
        return escaped.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, function (_, linkText, url) {
          return '<a href="' + url + '" style="color: #3D7468; text-decoration: underline;" target="_blank">' + linkText + '</a>';
        });
      }).join('<br>');
      if (box) {
        return '<div style="background: #EEF3EF; border: 1px solid rgba(34,48,47,.12); border-radius: 4px; padding: 18px 22px; margin: 8px 0 24px; text-align: right; direction: rtl;">' +
          '<p style="font-size: 17px; line-height: 1.8; margin: 0; color: #2F5248; text-align: right; direction: rtl;">' + lines + '</p></div>';
      }
      return '<p style="font-size: 17px; line-height: 1.8; margin: 0 0 16px; text-align: right; direction: rtl;">' + lines + '</p>';
    })
    .join('\n    ');
}

function renderSeriesScheduleBlock(meetings) {
  if (!meetings || !meetings.length) return '';

  var today = new Date();
  today.setHours(0, 0, 0, 0);

  var rowsHtml = '';
  for (var i = 0; i < meetings.length; i++) {
    var m = meetings[i];
    var ordinal = ORDINALS_HE[i] || String(i + 1);
    var meetingDate = toLocalDate(m.meeting_date);
    var isPast = meetingDate && meetingDate < today;

    var sep = (i < meetings.length - 1)
      ? '<div style="border-bottom: 1px solid rgba(61,116,104,.06); margin: 10px 0;"></div>'
      : '';

    if (isPast) {
      rowsHtml +=
        '<div style="text-align: right; direction: rtl;">' +
          '<div style="font-size: 12px; color: #B0BAB7;">' +
            '<span style="color: #9AADA6;">מפגש ' + escHtml(ordinal) + '</span> · ' + escHtml(m.title) +
          '</div>' +
          '<div style="font-size: 11px; color: #C0C8C5; margin-top: 1px;">התקיים</div>' +
        '</div>' + sep;
    } else {
      var dayName = formatDayName(m.meeting_date);
      var dateStr = formatDate(m.meeting_date);
      var timeStr = formatTime(m.meeting_time);
      var when = [dayName, dateStr, timeStr].filter(Boolean).join(' · ');

      rowsHtml +=
        '<div style="text-align: right; direction: rtl;">' +
          '<div style="font-size: 12px; color: #3A4744;">' +
            '<span style="color: #3D7468;">מפגש ' + escHtml(ordinal) + '</span> · ' + escHtml(m.title) +
          '</div>' +
          '<div style="font-size: 11px; color: #8A9692; margin-top: 1px;">' + escHtml(when) + '</div>' +
        '</div>' + sep;
    }
  }

  return '<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top: 28px;"><tr><td align="center">' +
    '<table cellpadding="0" cellspacing="0" border="0" style="background: #EEF3EF; border-radius: 6px;"><tr><td style="padding: 14px 20px 10px; text-align: right; direction: rtl;">' +
      '<div style="font-size: 11px; font-weight: 500; color: #8A9E98; margin-bottom: 8px;">' +
        'סדרת מפגשי ״בואו נחזור לביתלדים״' +
      '</div>' +
      rowsHtml +
    '</td></tr></table>' +
  '</td></tr></table>';
}

// The meeting box's actions, redesigned 2026-11-22 (Ronit: buttons added one
// at a time had made the box look unprofessional). One clear primary action,
// "כניסה לזום", as a full-width button; everything else as quiet text links
// under a thin rule: add to calendar (Google, or an .ics file for Apple /
// Outlook — lib/calendar.js) and pass the link on by WhatsApp. Tables and
// inline CSS only, which is what Gmail on desktop and phone keeps.
var LINK_CSS = 'color: #3D7468; font-weight: 600; text-decoration: underline;';
var LABEL_CSS = 'color: #8A9692; font-size: 14px;';

function calendarLinks(cal) {
  if (!cal || !cal.google) return '';
  return '<div style="font-size: 15px; line-height: 1.7; margin-top: 4px;">' +
    '<span style="' + LABEL_CSS + '">הוספה ליומן: </span>' +
    '<a href="' + escHtml(cal.google) + '" target="_blank" style="' + LINK_CSS + '">גוגל</a>' +
    (cal.ics ? '<span style="color: #B0BAB7;"> · </span><a href="' + escHtml(cal.ics) + '" target="_blank" style="' + LINK_CSS + '">אפל / Outlook</a>' : '') +
    '</div>';
}

// Opens the reader's WhatsApp with the meeting and its Zoom link ready to
// send. Ronit's choice (2026-11-22): passing the link on to people who did not
// register is fine. Only when the meeting has a link.
function whatsappLink(vars) {
  if (!vars.zoom_link) return '';
  var when = [vars.date, vars.time ? vars.time + ' (שעון ישראל)' : ''].filter(Boolean).join(', ');
  var text = [vars.title, when, 'קישור לזום: ' + vars.zoom_link, 'בואו נחזור לבֶּיתֶלָדִים · beityeladim.co.il']
    .filter(Boolean).join('\n');
  var url = 'https://wa.me/?text=' + encodeURIComponent(text);
  return '<div style="font-size: 15px; line-height: 1.7; margin-top: 4px;">' +
    '<span style="' + LABEL_CSS + '">להעביר את הקישור: </span>' +
    '<a href="' + escHtml(url) + '" target="_blank" style="' + LINK_CSS + '">בווטסאפ</a>' +
    '</div>';
}

function meetingBox(vars) {
  var when = [vars.date, vars.time ? vars.time + ' · שעון ישראל' : ''].filter(Boolean).join(' · ');
  var extras = calendarLinks(vars.calendar) + whatsappLink(vars);
  var cta = vars.zoom_link
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top: 20px;"><tr>' +
        '<td align="center" style="background: #3D7468; border-radius: 6px;">' +
        '<a href="' + escHtml(vars.zoom_link) + '" target="_blank" style="display: block; padding: 13px 18px; color: #FFFFFF; ' +
        'font-size: 17px; font-weight: 700; text-decoration: none; text-align: center;">כניסה למפגש בזום</a>' +
        '</td></tr></table>'
    // No link yet (it is often made only days before): say it will come.
    : '<div style="margin-top: 16px; font-size: 15px; color: #3A4744;">הקישור לזום יישלח בסמוך למפגש.</div>';
  return '\n    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 8px 0 24px; ' +
      'background: #EEF3EF; border: 1px solid rgba(34,48,47,.10); border-radius: 8px;"><tr>' +
      '<td style="padding: 24px 24px 20px; text-align: right; direction: rtl; font-family: -apple-system, sans-serif;">' +
      '<div style="font-weight: 700; font-size: 19px; line-height: 1.4; color: #2F5248;">' + escHtml(vars.title) + '</div>' +
      (vars.description ? '<div style="font-size: 15px; line-height: 1.6; color: #6B7A76; margin-top: 4px;">' + escHtml(vars.description) + '</div>' : '') +
      (when ? '<div style="font-size: 16px; line-height: 1.6; color: #3A4744; margin-top: 12px;">' + escHtml(when) + '</div>' : '') +
      cta +
      (extras ? '<div style="border-top: 1px solid rgba(34,48,47,.12); margin-top: 18px; padding-top: 12px;">' + extras + '</div>' : '') +
      '</td></tr></table>';
}

function renderTemplate(templateBody, templateSubject, vars) {
  var replacements = {
    '{{name}}': vars.name || '',
    // Falls back to the full name so a template can use {{first_name}} safely
    // even for someone registered before the column existed.
    '{{first_name}}': vars.first_name || vars.name || '',
    // New letters used to open with this Hebrew spelling, which nothing
    // replaced, so it reached the inbox as typed. Accepted as the same thing.
    '{{שם פרטי}}': vars.first_name || vars.name || '',
    '{{title}}': vars.title || '',
    '{{date}}': vars.date || '',
    '{{time}}': vars.time || '',
    '{{zoom_link}}': vars.zoom_link || '',
    '{{unsubscribe_url}}': vars.unsubscribe_url || '',
    '{{materials}}': vars.materials || '',
    '{{description}}': vars.description || '',
    // A personal letter's own link — e.g. the private preview of a story page.
    '{{link}}': vars.link || '',
  };

  var bodyText = templateBody;
  var subject = templateSubject;
  for (var key in replacements) {
    bodyText = bodyText.split(key).join(replacements[key]);
    subject = subject.split(key).join(replacements[key]);
  }

  var meetingBlock = (vars.title && (vars.date || vars.time)) ? meetingBox(vars) : '';

  // {{details}} marks where the meeting box goes. Written on a line of its
  // own, it puts the box exactly there; with no meeting behind the letter it
  // simply disappears. Without it, the old rule below still applies, so the
  // templates written before this existed keep their layout.
  var DETAILS_RE = /\{\{\s*details\s*\}\}/g;
  subject = subject.replace(DETAILS_RE, '').replace(/\s{2,}/g, ' ').trim();
  var paragraphs = textToHtmlParagraphs(bodyText.trim());
  var bodyHtml;
  if (/\{\{\s*details\s*\}\}/.test(bodyText)) {
    bodyHtml = bodyText.split(DETAILS_RE)
      .map(function (part) { part = part.trim(); return part ? textToHtmlParagraphs(part) : ''; })
      .join('\n' + meetingBlock + '\n    ');
  } else if (meetingBlock) {
    var firstClose = paragraphs.indexOf('</p>');
    var secondClose = firstClose !== -1 ? paragraphs.indexOf('</p>', firstClose + 4) : -1;
    var insertAt = secondClose !== -1 ? secondClose : firstClose;
    if (insertAt !== -1) {
      bodyHtml = paragraphs.slice(0, insertAt + 4) + '\n' + meetingBlock + '\n    ' + paragraphs.slice(insertAt + 4).replace(/^\s+/, '');
    } else {
      bodyHtml = paragraphs + '\n' + meetingBlock;
    }
  } else {
    bodyHtml = paragraphs;
  }

  var materialsBlock = '';
  if (vars.materials) {
    materialsBlock = '\n    <div style="margin: 16px 0; padding: 16px; background: #f5f5f0; border-radius: 4px; font-size: 15px; line-height: 1.7; color: #3A4744; text-align: right; direction: rtl;">' + escHtml(vars.materials) + '</div>';
  }

  var html = '<!DOCTYPE html>\n' +
    '<html dir="rtl" lang="he">\n' +
    '<head><meta charset="utf-8"></head>\n' +
    '<body style="font-family: -apple-system, sans-serif; color: #22302F; background: #FAF8F4; margin: 0; padding: 40px 20px; direction: rtl; text-align: right;">\n' +
    '  <div dir="rtl" style="max-width: 520px; margin: 0 auto; direction: rtl; text-align: right;">\n' +
    '    <div style="font-size: 20px; font-weight: 700; color: #3D7468; margin-bottom: 24px; text-align: right;">בואו נחזור לבֶּיתֶלָדִים</div>\n' +
    '    ' + bodyHtml + '\n' +
    materialsBlock + '\n' +
    (vars.scheduleBlock || '') + '\n' +
    '    <a href="https://www.beityeladim.co.il" style="text-decoration: none; border: 0;"><img src="https://www.beityeladim.co.il/assets/beityeladim-email-banner.jpg" width="520" alt="חדר האוכל, חדר הילדים והמקלחות — איורים מתוך ״עיניים גדולות זה לא טוב״" style="display: block; width: 100%; max-width: 520px; height: auto; border: 0; border-radius: 6px; margin: 34px 0 0;"></a>\n' +
    // A personal letter to one person is not a mailing, so it carries no
    // "remove me from the list" line.
    // Nor does a letter to someone who never registered: there is no list
    // to remove them from.
    (vars.personal || vars.external ? '' :
    '    <div style="margin-top: 40px; padding-top: 16px; border-top: 1px solid rgba(34,48,47,.12); font-size: 13px; color: #8A9692; text-align: right; direction: rtl;">\n' +
    '      <a href="' + escHtml(vars.unsubscribe_url || '') + '" style="color: #8A9692;">להסרה מרשימת התפוצה</a>\n' +
    '    </div>\n') +
    '  </div>\n' +
    '</body>\n' +
    '</html>';

  return { subject, html };
}

module.exports = { sendEmail, unsubscribeToken, unsubscribeUrl, formatDate, formatTime, renderTemplate, renderSeriesScheduleBlock };
