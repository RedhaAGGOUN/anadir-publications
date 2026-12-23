/* Day / night / reading (sepia) modes. The choice is kept in the visitor's browser. */
(function () {
  var root = document.documentElement, KEY = 'anadir-theme';
  var MODES = [['day', '\u2600\uFE0F'], ['night', '\uD83C\uDF19'], ['sepia', '\uD83D\uDCD6']];
  var NAMES = {
    ar: { day: 'وضع النهار', night: 'وضع الليل', sepia: 'وضع القراءة' },
    fr: { day: 'Mode jour', night: 'Mode nuit', sepia: 'Mode lecture' },
    en: { day: 'Day mode', night: 'Night mode', sepia: 'Reading mode' }
  };
  var mode = 'day';
  try { mode = localStorage.getItem(KEY) || 'day'; } catch (e) {}
  root.setAttribute('data-theme', mode);

  document.addEventListener('DOMContentLoaded', function () {
    var box = document.createElement('div');
    box.className = 'themes';
    box.setAttribute('role', 'group');
    function paint() {
      var names = NAMES[(root.lang || 'ar').slice(0, 2)] || NAMES.en;
      [].forEach.call(box.children, function (b) {
        var m = b.getAttribute('data-mode');
        b.title = names[m];
        b.setAttribute('aria-label', names[m]);
        b.setAttribute('aria-pressed', String(m === mode));
      });
    }
    MODES.forEach(function (x) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = x[1];
      b.setAttribute('data-mode', x[0]);
      b.onclick = function () {
        mode = x[0];
        root.setAttribute('data-theme', mode);
        try { localStorage.setItem(KEY, mode); } catch (e) {}
        paint();
      };
      box.appendChild(b);
    });
    var langs = document.querySelector('.langs');
    if (langs) langs.parentNode.insertBefore(box, langs.nextSibling);
    else { box.className += ' float'; document.body.appendChild(box); }
    paint();
    new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['lang'] });
  });
})();
