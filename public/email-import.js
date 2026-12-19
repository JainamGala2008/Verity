// Finds past purchases in order-confirmation emails.
// Runs entirely in the browser (also loadable in Node for tests): email content never leaves the device.
// Only the purchases the person ticks on the review screen are sent to the server.
(function (root) {
  'use strict';

  // ---------- which emails look like purchases ----------
  const ORDER_HINT = /\b(order|purchase|receipt|invoice|shipped|dispatched|delivered|payment (?:received|successful|confirmation)|subscription|membership|enrol(?:l)?(?:ed|ment)?|booking confirmed|thank(?:s| you) for (?:your )?(?:order|purchase|shopping|subscribing|joining)|welcome to)\b/i;
  const NOT_ORDER = /\b(refund|cancel(?:l)?ed|cancellation|return (?:request|initiated)|out for delivery|rate (?:your|us)|review your|how was your|left in your cart|your cart|% off|flash sale|deals? of the|coupon|recommended for you|price drop|wishlist|otp|one[- ]time password|verify your|password)\b/i;

  // ---------- MIME decoding ----------
  function bytesToString(bytes, charset) {
    const cs = (charset || 'utf-8').toLowerCase().replace(/^(us-ascii|ascii)$/, 'utf-8');
    try { return new TextDecoder(cs).decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
  }
  function base64ToBytes(s) {
    const clean = s.replace(/[^A-Za-z0-9+/=]/g, '');
    if (typeof atob === 'function') {
      const bin = atob(clean);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  function qpToBytes(s, header) {
    if (header) s = s.replace(/_/g, ' ');
    s = s.replace(/=\r?\n/g, '');
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
      else {
        const code = s.charCodeAt(i);
        if (code < 128) out.push(code);
        else for (const b of new TextEncoder().encode(c)) out.push(b);
      }
    }
    return new Uint8Array(out);
  }
  function decodeWords(str) {
    return String(str || '')
      .replace(/\?=\s+=\?/g, '?==?')
      .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs, enc, txt) =>
        bytesToString(enc.toUpperCase() === 'B' ? base64ToBytes(txt) : qpToBytes(txt, true), cs));
  }
  function parseHeaders(text) {
    const h = {};
    text.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach((line) => {
      const i = line.indexOf(':');
      if (i > 0) {
        const k = line.slice(0, i).trim().toLowerCase();
        if (!(k in h)) h[k] = line.slice(i + 1).trim();
      }
    });
    return h;
  }
  function splitHeadBody(raw) {
    const m = /\r?\n\r?\n/.exec(raw);
    return m ? [raw.slice(0, m.index), raw.slice(m.index + m[0].length)] : [raw, ''];
  }
  const param = (value, name) => {
    const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, 'i').exec(value || '');
    return m ? (m[2] != null ? m[2] : m[1]) : null;
  };
  function decodeBody(body, headers) {
    const cte = (headers['content-transfer-encoding'] || '').toLowerCase();
    const cs = param(headers['content-type'], 'charset');
    if (cte === 'base64') return bytesToString(base64ToBytes(body), cs);
    if (cte === 'quoted-printable') return bytesToString(qpToBytes(body), cs);
    return body;
  }

  const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', rupee: '₹' };
  function htmlToText(html) {
    return html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|table|section)>/gi, '\n')
      .replace(/<\/t[dh]>/gi, '  ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
      .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
      .replace(/[ \t ]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // Walks a MIME tree and returns the best readable text (plain preferred, else HTML converted).
  function extractText(headers, body, depth = 0) {
    const ct = (headers['content-type'] || 'text/plain').toLowerCase();
    if (ct.startsWith('multipart/') && depth < 6) {
      const boundary = param(headers['content-type'], 'boundary');
      if (!boundary) return { plain: '', html: '' };
      const parts = body.split(`--${boundary}`).slice(1);
      const acc = { plain: '', html: '' };
      for (const part of parts) {
        if (part.startsWith('--')) break;
        const [ph, pb] = splitHeadBody(part.replace(/^\r?\n/, ''));
        const sub = extractText(parseHeaders(ph), pb, depth + 1);
        if (!acc.plain && sub.plain) acc.plain = sub.plain;
        if (!acc.html && sub.html) acc.html = sub.html;
      }
      return acc;
    }
    if ((headers['content-disposition'] || '').toLowerCase().startsWith('attachment')) return { plain: '', html: '' };
    if (ct.startsWith('text/html')) return { plain: '', html: decodeBody(body, headers) };
    if (ct.startsWith('text/plain') || !headers['content-type']) return { plain: decodeBody(body, headers), html: '' };
    return { plain: '', html: '' };
  }

  // ---------- pulling out the purchase ----------
  const SUBJECT_PATTERNS = [
    /order (?:of|for)\s+["“']?(.+?)["”']?(?:\s*(?:\.\.\.|…))?(?:\s+and \d+ (?:more|other) items?)?(?:\s+(?:has been|is|was|will)\b.*)?$/i,
    /(?:order|purchase) (?:confirmed|confirmation|placed|received|successful)\s*[:\-–|]\s*(.+)$/i,
    /(?:thank you|thanks) for (?:purchasing|buying|your purchase of|subscribing to|joining|enrolling in|choosing)\s+(.+?)[.!]*$/i,
    /(?:you(?:'|’)re|you are|you have been|you've been) (?:now )?(?:enrolled|subscribed|registered) (?:in|to|for)\s+(.+?)[.!]*$/i,
    /welcome to (?:the )?(.+?)[.!]*$/i,
    /(?:receipt|invoice) for (?:your )?(.+?)$/i,
    /(?:shipped|dispatched|delivered)\s*[:\-–|]\s*(.+)$/i,
  ];

  function cleanName(s) {
    return String(s || '')
      .replace(/\s*(?:#|\bno\.|\bnumber\b|\border id\b)\s*:?\s*[A-Z0-9-]*\d[A-Z0-9-]*/gi, '')
      .replace(/^(?:your|the)\s+/i, '')
      .replace(/\s+(?:order|purchase|subscription receipt)$/i, '')
      .replace(/["“”]/g, '')
      .replace(/\s*(?:\.\.\.|…)$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 100);
  }

  function nameFromBody(text) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    for (let i = 0; i < lines.length; i++) {
      // "Sitwell Ergo Chair   Qty: 1   ₹21,000"
      let m = /^(.{4,90}?)\s+(?:qty|quantity)\s*[:x]?\s*\d+/i.exec(lines[i]);
      if (m && !/^(item|product|description)s?$/i.test(m[1].trim())) return m[1];
      // "Qty: 1" on its own line: the name is usually the line before
      if (/^(?:qty|quantity)\s*[:x]?\s*\d+/i.test(lines[i]) && i > 0 && lines[i - 1].length > 3 && lines[i - 1].length < 100) return lines[i - 1];
      // "Item: Foo" / "Product: Foo" / "Course: Foo" / "Plan: Foo"
      m = /^(?:item|product|course|plan|membership|programme|program)(?: name)?\s*[:\-]\s*(.{3,100})$/i.exec(lines[i]);
      if (m) return m[1];
    }
    return null;
  }

  const CURRENCY = /(₹|rs\.?|inr|\$|usd|us\$|€|eur|£|gbp)\s?([\d,]+(?:\.\d{1,2})?)/gi;
  const CURRENCY_AFTER = /([\d,]+(?:\.\d{1,2})?)\s?(inr|rs\.?|usd|eur|gbp)\b/gi;
  const curCode = (s) => {
    s = s.toLowerCase();
    if (s === '₹' || s.startsWith('rs') || s === 'inr') return 'INR';
    if (s === '$' || s === 'usd' || s === 'us$') return 'USD';
    if (s === '€' || s === 'eur') return 'EUR';
    return 'GBP';
  };
  const num = (s) => Number(s.replace(/,/g, ''));

  function findPrice(text) {
    const labelled = /(grand total|order total|total amount|amount paid|total paid|total charged|you paid|amount charged|order amount|total payable|net amount|total)\s*(?:\(incl[^)]*\))?\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|us\$|€|eur|£|gbp)\s?([\d,]+(?:\.\d{1,2})?)/gi;
    const found = [];
    let m;
    while ((m = labelled.exec(text))) found.push({ label: m[1].toLowerCase(), currency: curCode(m[2]), sign: m[2] === '$' ? '$' : null, amount: num(m[3]) });
    const rank = ['grand total', 'order total', 'total amount', 'amount paid', 'total paid', 'total charged', 'you paid', 'amount charged', 'order amount', 'total payable', 'net amount', 'total'];
    found.sort((a, b) => rank.indexOf(a.label) - rank.indexOf(b.label));
    if (found.length && found[0].amount > 0) return { amount: found[0].amount, currency: found[0].currency, sign: found[0].sign, sure: true };
    const all = [];
    while ((m = CURRENCY.exec(text))) all.push({ currency: curCode(m[1]), sign: m[1] === '$' ? '$' : null, amount: num(m[2]) });
    while ((m = CURRENCY_AFTER.exec(text))) all.push({ currency: curCode(m[2]), amount: num(m[1]) });
    const positive = all.filter((x) => x.amount > 0 && x.amount < 1e7);
    if (!positive.length) return null;
    const max = positive.reduce((a, b) => (b.amount > a.amount ? b : a));
    return { amount: max.amount, currency: max.currency, sign: max.sign || null, sure: false };
  }

  const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec';
  function parseLooseDate(s) {
    let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`);
    m = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[ \\-]+(${MONTHS})[a-z]*[ ,\\-]+(\\d{4})`, 'i').exec(s);
    if (m) return new Date(`${m[2].slice(0, 3)} ${m[1]} ${m[3]} 12:00 UTC`);
    m = new RegExp(`(${MONTHS})[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})`, 'i').exec(s);
    if (m) return new Date(`${m[1].slice(0, 3)} ${m[2]} ${m[3]} 12:00 UTC`);
    m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); // assume DD/MM/YYYY (India)
    if (m && Number(m[2]) <= 12) return new Date(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T12:00:00Z`);
    return null;
  }
  // Forwarded emails carry the forward date in their header, so a labelled order date in the body wins.
  function findBodyDate(text) {
    const m = /(?:order(?:ed)? (?:date|placed|on)|date of (?:order|purchase)|purchase(?:d)? (?:date|on)|invoice date|placed on|payment date)\s*[:\-]?\s*([^\n]{6,40})/i.exec(text);
    if (!m) return null;
    const d = parseLooseDate(m[1]);
    return d && !isNaN(d) ? d : null;
  }

  const CATEGORY_WORDS = [
    ['mattress', /\b(mattress|topper)\b/i],
    ['membership', /\b(gym|fitness|membership|club|yoga studio|swimming|cult\.?fit)\b/i],
    ['course', /\b(course|bootcamp|enrol|enroll|class(?:es)?|masterclass|certification|programme|program|tuition|lessons?)\b/i],
    ['app', /\b(subscription|premium|streaming|annual plan|yearly plan|monthly plan|pro plan|app store|google play)\b/i],
    ['audio', /\b(earbuds?|earphones?|headphones?|headset|speaker|soundbar|airpods|tws)\b/i],
    ['electronics', /\b(laptop|notebook|phone|smartphone|tablet|ipad|macbook|watch|smartwatch|camera|monitor|tv|television|console|kindle|e-?reader|router|charger|power bank|ssd|keyboard|mouse)\b/i],
    ['furniture', /\b(chair|desk|sofa|couch|table|bed ?frame|wardrobe|bookshelf|shelf|cabinet|recliner)\b/i],
    ['kitchen', /\b(air ?fryer|blender|mixer|grinder|juicer|kettle|microwave|oven|toaster|cooker|induction|coffee (?:machine|maker)|dishwasher|refrigerator|fridge|water purifier|vacuum|washing machine|iron)\b/i],
  ];
  function guessCategory(s) {
    for (const [id, re] of CATEGORY_WORDS) if (re.test(s)) return id;
    return 'other';
  }

  function merchantOf(from) {
    const f = decodeWords(from || '');
    const m = /^\s*"?([^"<]+?)"?\s*</.exec(f);
    if (m && !/no-?reply|notification|order|auto-?confirm|info|support/i.test(m[1])) return m[1].trim();
    const d = /@([^>\s]+)/.exec(f);
    if (!d) return m ? m[1].trim() : '';
    const parts = d[1].toLowerCase().split('.').filter((p) => !/^(mail|email|e|info|orders?|shop|store|news|m|em|mailer|notifications?)$/.test(p));
    const base = parts.length >= 2 ? parts[parts.length - (/(co|com|org|net)$/.test(parts[parts.length - 2]) && parts.length > 2 ? 3 : 2)] : parts[0];
    return base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
  }

  // Returns a candidate purchase for one raw email, or null when it isn't one.
  function parseMessage(raw, opts = {}) {
    let [head, body] = splitHeadBody(raw);
    let headers = parseHeaders(head);
    if (!headers.subject && !headers.from) {
      // Pasted text without headers: first line is the subject.
      const lines = raw.trim().split(/\r?\n/);
      headers = { subject: lines[0] };
      body = lines.slice(1).join('\n');
    }
    const subject = decodeWords(headers.subject || '').replace(/^(?:\s*(?:fwd?|fw|re)\s*:\s*)+/i, '').trim();
    if (!opts.force) {
      if (!ORDER_HINT.test(subject) || NOT_ORDER.test(subject)) return null;
    }
    const parts = extractText(headers, body);
    const text = parts.plain && parts.plain.trim().length > 40 ? parts.plain : parts.html ? htmlToText(parts.html) : parts.plain;
    const textHead = text.slice(0, 20000);

    let name = null, nameSure = false;
    for (const re of SUBJECT_PATTERNS) {
      const m = re.exec(subject);
      if (m && cleanName(m[1]).length >= 3) { name = cleanName(m[1]); nameSure = true; break; }
    }
    const fromBody = nameFromBody(textHead);
    if (fromBody && (!name || /^(?:order|purchase|items?)$/i.test(name))) { name = cleanName(fromBody); nameSure = true; }
    const merchant = merchantOf(headers.from);
    if (!name) {
      name = cleanName(subject.replace(/\b(your|order|confirmation|confirmed|receipt|invoice|from|thank(?:s| you)( for)?|purchase|placed|has been|is)\b/gi, ' ').replace(/[#:|\-–]+/g, ' ')) || (merchant ? `${merchant} purchase` : 'Purchase');
    }

    const price = findPrice(textHead);
    const headerDate = headers.date ? new Date(headers.date) : null;
    const bodyDate = findBodyDate(textHead);
    let date = bodyDate || (headerDate && !isNaN(headerDate) ? headerDate : null);
    if (!date && opts.force) date = parseLooseDate(textHead);
    if (date && isNaN(date)) date = null;

    return {
      name,
      merchant,
      subject: subject.slice(0, 160),
      category: guessCategory(`${name} ${subject} ${textHead.slice(0, 2000)}`),
      price: price ? price.amount : null,
      currency: price ? price.currency : null,
      sign: price ? price.sign : null, // '$' alone could be any dollar
      priceSure: !!(price && price.sure),
      date: date ? date.toISOString().slice(0, 10) : null,
      confidence: (nameSure ? 1 : 0) + (price && price.sure ? 1 : price ? 0.5 : 0) + (date ? 0.5 : 0),
      shipping: /\b(shipped|dispatched|delivered)\b/i.test(subject),
    };
  }

  // Shipping and delivery emails repeat the order. Keep one per product, with the earliest date.
  const keyOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 40);
  function dedupe(cands) {
    const map = new Map();
    for (const c of cands) {
      const k = keyOf(c.name);
      const prev = map.get(k);
      if (!prev) { map.set(k, { ...c }); continue; }
      if (c.date && (!prev.date || c.date < prev.date)) prev.date = c.date;
      if (c.price != null && (prev.price == null || (c.priceSure && !prev.priceSure) || (prev.shipping && !c.shipping))) {
        prev.price = c.price; prev.currency = c.currency; prev.sign = c.sign; prev.priceSure = c.priceSure;
      }
      prev.confidence = Math.max(prev.confidence, c.confidence);
      prev.shipping = prev.shipping && c.shipping;
    }
    return [...map.values()];
  }

  // Splits an mbox stream into messages without holding the whole file. Calls onMessage for each.
  async function scanMbox(file, { onMessage, onProgress } = {}) {
    const reader = file.stream().getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '', read = 0, count = 0;
    const flush = (final) => {
      const sep = /\r?\nFrom [^\r\n]*\r?\n/g;
      let last = 0, m;
      while ((m = sep.exec(buf))) {
        const msg = buf.slice(last, m.index);
        if (msg.trim()) { count++; onMessage(msg.replace(/^From [^\r\n]*\r?\n/, '')); }
        last = m.index + m[0].length;
      }
      buf = buf.slice(last);
      if (final && buf.trim()) { count++; onMessage(buf.replace(/^From [^\r\n]*\r?\n/, '')); buf = ''; }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      read += value.length;
      buf += decoder.decode(value, { stream: true });
      if (buf.length > 4e6) flush(false);
      if (onProgress) onProgress(read / file.size);
    }
    buf += decoder.decode();
    flush(true);
    return count;
  }

  // Quick header-only check so a multi-gigabyte mailbox is fast: bodies are only decoded for likely orders.
  function looksLikeOrder(raw) {
    const head = raw.slice(0, Math.min(raw.length, 8000));
    const [h] = splitHeadBody(head);
    const subject = decodeWords(parseHeaders(h).subject || '');
    return ORDER_HINT.test(subject) && !NOT_ORDER.test(subject);
  }

  const api = { parseMessage, dedupe, scanMbox, looksLikeOrder, guessCategory, htmlToText, decodeWords, parseLooseDate };
  root.VerityEmail = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
