/* A-NADIR readers' ratings: stars from 1 to 5 with a comment.
   <div data-rv-box="BOOK_ID"></div>   full block: average, comments and the form to rate
   <span data-rv-stars="BOOK_ID"></span>  small average under a cover (empty until the book has a rating)
   Only readers who opened the book with their unlock code can rate; each code rates once; the admin approves each rating first. */
(function () {
  var TX = {
    ar: { h: 'آراء القرّاء', none: 'لا توجد تقييمات بعد. كن أول من يقيّم هذا الكتاب.', n1: 'تقييم واحد', nn: '{n} تقييمات', ver: 'قارئ موثَّق', rate: 'قيّم هذا الكتاب', yours: 'تقييمك', name: 'اسمك (يظهر مع تعليقك)', code: 'رمز الكتاب الذي فتحت به الكتاب', codeh: 'هو الرمز نفسه الذي كتبته في تطبيق القارئ. يُقبل تقييم واحد لكل رمز.', cm: 'تعليقك (اختياري)', send: 'أرسل التقييم', ok: 'شكرًا لك! سيظهر تقييمك بعد أن نراجعه.', e_stars: 'اختر عدد النجوم من 1 إلى 5.', e_name: 'اكتب اسمك.', e_code: 'هذا الرمز غير صحيح لهذا الكتاب. تأكد أنه رمز هذا الجزء بالذات.', e_unused: 'افتح الكتاب أولًا في تطبيق القارئ بهذا الرمز، ثم عد لتقييمه.', e_already: 'سبق أن قُيِّم هذا الكتاب بهذا الرمز.', e_slow: 'محاولات كثيرة. أعد المحاولة بعد ساعة.', e_fail: 'تعذّر الإرسال. أعد المحاولة.', star: 'نجمة' },
    fr: { h: 'Avis des lecteurs', none: 'Pas encore d’avis. Soyez le premier à noter ce livre.', n1: '1 avis', nn: '{n} avis', ver: 'Lecteur vérifié', rate: 'Noter ce livre', yours: 'Votre note', name: 'Votre nom (affiché avec votre commentaire)', code: 'Le code avec lequel vous avez ouvert le livre', codeh: 'C’est le code saisi dans l’application Lecteur. Une seule note par code.', cm: 'Votre commentaire (facultatif)', send: 'Envoyer mon avis', ok: 'Merci ! Votre avis apparaîtra après vérification.', e_stars: 'Choisissez de 1 à 5 étoiles.', e_name: 'Écrivez votre nom.', e_code: 'Ce code n’est pas valable pour ce livre. Vérifiez qu’il s’agit bien du code de ce tome.', e_unused: 'Ouvrez d’abord le livre dans l’application Lecteur avec ce code, puis revenez le noter.', e_already: 'Ce livre a déjà été noté avec ce code.', e_slow: 'Trop d’essais. Réessayez dans une heure.', e_fail: 'Envoi impossible. Réessayez.', star: 'étoile' },
    en: { h: 'Readers’ reviews', none: 'No ratings yet. Be the first to rate this book.', n1: '1 rating', nn: '{n} ratings', ver: 'Verified reader', rate: 'Rate this book', yours: 'Your rating', name: 'Your name (shown with your comment)', code: 'The code you opened the book with', codeh: 'It is the same code you typed in the Reader app. One rating per code.', cm: 'Your comment (optional)', send: 'Send my review', ok: 'Thank you! Your review will appear after we check it.', e_stars: 'Choose from 1 to 5 stars.', e_name: 'Write your name.', e_code: 'This code is not valid for this book. Check that it is the code for this exact volume.', e_unused: 'First open the book in the Reader app with this code, then come back to rate it.', e_already: 'This book has already been rated with this code.', e_slow: 'Too many tries. Try again in an hour.', e_fail: 'Could not send. Please try again.', star: 'star' }
  };
  var css = '.rv-st{display:inline-block;direction:ltr;letter-spacing:2px;line-height:1;background:linear-gradient(90deg,#e0a526 var(--p,0%),#d9d4c4 var(--p,0%));-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;font-size:1em}' +
    '.rv-mini{font-size:15px;color:#4a5568;display:flex;gap:8px;align-items:center;min-height:0}.rv-mini:empty{display:none}.rv-mini .rv-st{font-size:18px}' +
    '.rv{margin-top:26px;padding-top:22px;border-top:1px solid #e3e0d6;font-size:16px;color:#1b2a4a;line-height:1.6}.rv h3{margin:0 0 8px;font-size:22px}' +
    '.rv-sum{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.rv-sum .rv-st{font-size:26px}.rv-sum b{font-size:22px}.rv-sum span.c{color:#4a5568;font-size:15px}' +
    '.rv-list{display:flex;flex-direction:column;gap:12px;margin:10px 0 16px}.rv-item{background:#fff;border:1px solid #e3e0d6;border-radius:12px;padding:12px 14px}.rv-item .t{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rv-item .rv-st{font-size:17px}.rv-item .who{font-weight:700}.rv-item .ver{font-size:12.5px;background:#e6f5ec;color:#14663c;border-radius:99px;padding:1px 9px;font-weight:600}.rv-item .d{color:#6b7280;font-size:13.5px}.rv-item p{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}' +
    '.rv-none{color:#4a5568;margin:6px 0 14px}.rv-open{font:inherit;font-weight:600;padding:10px 18px;border-radius:12px;border:1.5px solid #1b2a4a;background:#fff;color:#1b2a4a;cursor:pointer}' +
    '.rv-form{position:relative;margin-top:14px;background:#f7f5ee;border:1px solid #e3e0d6;border-radius:14px;padding:16px;display:grid;gap:12px}.rv-form label{display:grid;gap:4px;font-weight:600;font-size:15px}.rv-form small{font-weight:400;color:#4a5568}' +
    '.rv-form input[type=text],.rv-form textarea{font:inherit;font-weight:400;padding:10px 12px;border:1px solid #cfcab9;border-radius:10px;background:#fff;color:#1b2a4a;width:100%}.rv-form textarea{min-height:90px;resize:vertical}' +
    '.rv-pick{display:flex;gap:4px;direction:ltr;justify-content:flex-start}.rv-pick button{font-size:34px;line-height:1;background:none;border:0;cursor:pointer;padding:0 2px;color:#d9d4c4}.rv-pick button.on{color:#e0a526}[dir=rtl] .rv-pick{justify-content:flex-end}' +
    '.rv-hp{position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;clip:rect(0 0 0 0)}.rv-send{font:inherit;font-weight:700;padding:12px 18px;border-radius:12px;border:0;background:#1b2a4a;color:#fff;cursor:pointer}.rv-send:disabled{opacity:.6}' +
    '.rv-msg{padding:10px 12px;border-radius:10px;font-size:15px}.rv-msg.ok{background:#e6f5ec;color:#14663c}.rv-msg.err{background:#fdecea;color:#922b21}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function L() { var l = document.documentElement.lang; return TX[l] ? l : 'ar'; }
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function stars(avg, label) { var s = el('span', 'rv-st', '★★★★★'); s.style.setProperty('--p', Math.max(0, Math.min(100, avg * 20)) + '%'); if (label) s.setAttribute('role', 'img'), s.setAttribute('aria-label', label); return s; }
  function count(n) { var t = TX[L()]; return n === 1 ? t.n1 : t.nn.replace('{n}', n); }
  function num(a) { return a.toLocaleString(L() === 'ar' ? 'ar' : L(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  var summary = null, summaryP = null;
  function loadSummary() { if (!summaryP) summaryP = fetch('api/reviews?all=1').then(function (r) { return r.ok ? r.json() : { summary: {} }; }).then(function (j) { summary = j.summary || {}; return summary; }).catch(function () { summary = {}; return summary; }); return summaryP; }
  function paintMini() {
    document.querySelectorAll('[data-rv-stars]').forEach(function (e) {
      var s = (summary || {})[e.getAttribute('data-rv-stars')]; e.textContent = ''; e.className = 'rv-mini';
      if (s && s.n) { e.append(stars(s.avg, num(s.avg) + ' / 5'), el('span', null, num(s.avg) + ' · ' + count(s.n))); }
    });
  }

  function box(host) {
    var id = host.getAttribute('data-rv-box'), data = null, open = false, done = false, pick = 0, keep = { n: '', c: '', m: '' };
    function render() {
      var t = TX[L()]; host.textContent = ''; host.className = 'rv';
      host.append(el('h3', null, t.h));
      if (data && data.n) { var sm = el('div', 'rv-sum'); sm.append(stars(data.avg, num(data.avg) + ' / 5'), (function () { var b = el('b', null, num(data.avg) + ' / 5'); b.dir = 'ltr'; return b; })(), el('span', 'c', count(data.n))); host.append(sm); }
      var list = el('div', 'rv-list');
      if (data && data.reviews.length) data.reviews.forEach(function (r) {
        var it = el('div', 'rv-item'), tp = el('div', 't'), who = el('span', 'who', r.name); who.dir = 'auto';
        tp.append(stars(r.stars, r.stars + ' / 5'), who, el('span', 'ver', t.ver), el('span', 'd', r.date)); it.append(tp);
        if (r.comment) { var p = el('p', null, r.comment); p.dir = 'auto'; it.append(p); }
        list.append(it);
      });
      if (data && !data.reviews.length) host.append(el('div', 'rv-none', t.none));
      host.append(list);
      if (done) { host.append(el('div', 'rv-msg ok', t.ok)); return; }
      var b = el('button', 'rv-open', t.rate); b.type = 'button'; b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.onclick = function () { open = !open; render(); }; host.append(b);
      if (open) host.append(form(t));
    }
    function form(t) {
      var f = el('form', 'rv-form'); f.noValidate = true;
      var row = el('div'), lab = el('div', null, t.yours); lab.style.fontWeight = '600'; var pk = el('div', 'rv-pick'); pk.setAttribute('role', 'radiogroup');
      var btns = []; for (var i = 1; i < 6; i++) (function (n) { var b = el('button', pick >= n ? 'on' : '', '★'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', n + ' ' + t.star); b.setAttribute('aria-checked', pick === n ? 'true' : 'false'); b.onclick = function () { pick = n; btns.forEach(function (x, k) { x.className = pick >= k + 1 ? 'on' : ''; x.setAttribute('aria-checked', pick === k + 1 ? 'true' : 'false'); }); }; btns.push(b); pk.append(b); })(i);
      row.append(lab, pk);
      var l1 = el('label'), n = el('input'); n.type = 'text'; n.maxLength = 40; n.autocomplete = 'given-name'; n.value = keep.n; n.oninput = function () { keep.n = n.value; }; l1.append(el('span', null, t.name), n);
      var l2 = el('label'), c = el('input'); c.type = 'text'; c.maxLength = 30; c.dir = 'ltr'; c.autocomplete = 'off'; c.setAttribute('autocapitalize', 'characters'); c.placeholder = 'XXXX-XXXX-XXXX-XXXX'; c.value = keep.c; c.oninput = function () { keep.c = c.value; }; l2.append(el('span', null, t.code), c, el('small', null, t.codeh));
      var l3 = el('label'), m = el('textarea'); m.maxLength = 1000; m.dir = 'auto'; m.value = keep.m; m.oninput = function () { keep.m = m.value; }; l3.append(el('span', null, t.cm), m);
      var hp = el('input', 'rv-hp'); hp.type = 'text'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
      var send = el('button', 'rv-send', t.send); send.type = 'submit'; var msg = el('div', 'rv-msg err'); msg.hidden = true;
      var say = function (k) { msg.hidden = false; msg.textContent = t[k] || t.e_fail; };
      f.append(row, l1, l2, l3, hp, send, msg);
      f.onsubmit = function (ev) {
        ev.preventDefault(); msg.hidden = true;
        if (!pick) return say('e_stars'); if (n.value.trim().length < 2) return say('e_name');
        send.disabled = true;
        fetch('api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ book: id, stars: pick, name: n.value.trim(), code: c.value, comment: m.value.trim(), website: hp.value, lang: L() }) })
          .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
          .then(function (x) { if (x.s === 200) { done = true; render(); return; } send.disabled = false; var e = x.j && x.j.error; say(x.s === 429 ? 'e_slow' : e === 'stars' ? 'e_stars' : e === 'name' ? 'e_name' : e === 'code' ? 'e_code' : e === 'unused' ? 'e_unused' : e === 'already' ? 'e_already' : 'e_fail'); })
          .catch(function () { send.disabled = false; say('e_fail'); });
      };
      return f;
    }
    render();
    fetch('api/reviews?book=' + encodeURIComponent(id)).then(function (r) { if (r.status === 404) host.hidden = true; return r.ok ? r.json() : null; }).then(function (j) { if (j) { data = j; if (!done) render(); } }).catch(function () {});
    host._rvRender = render;
  }

  function init() {
    document.querySelectorAll('[data-rv-box]').forEach(function (h) { if (!h._rvInit) { h._rvInit = 1; box(h); } });
    if (document.querySelector('[data-rv-stars]')) loadSummary().then(paintMini);
  }
  new MutationObserver(function () { document.querySelectorAll('[data-rv-box]').forEach(function (h) { if (h._rvRender) h._rvRender(); }); paintMini(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.AnadirReviews = { init: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
