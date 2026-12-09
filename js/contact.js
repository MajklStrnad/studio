// Inquiry form: the Vue contact component, ported to plain JavaScript for this page.
// Same fields, same validation and the same request: a row in the Supabase "inquiries" table
// ({ name, contact, contact_type, package, message }), so inquiries show up in the existing admin panel.
// Settings are in js/config.js.
(function () {
  var form = document.getElementById('inq'); if (!form) return;
  var CFG = window.SITE_CONFIG || {};

  // ---- country codes (best guess from the browser language, no network calls) ----
  var countries = [
    ['CZ', 'Czech Republic', '+420', '🇨🇿'], ['SK', 'Slovakia', '+421', '🇸🇰'], ['DE', 'Germany', '+49', '🇩🇪'], ['AT', 'Austria', '+43', '🇦🇹'],
    ['PL', 'Poland', '+48', '🇵🇱'], ['GB', 'United Kingdom', '+44', '🇬🇧'], ['IE', 'Ireland', '+353', '🇮🇪'], ['US', 'United States', '+1', '🇺🇸'],
    ['CA', 'Canada', '+1', '🇨🇦'], ['FR', 'France', '+33', '🇫🇷'], ['ES', 'Spain', '+34', '🇪🇸'], ['IT', 'Italy', '+39', '🇮🇹'],
    ['PT', 'Portugal', '+351', '🇵🇹'], ['NL', 'Netherlands', '+31', '🇳🇱'], ['BE', 'Belgium', '+32', '🇧🇪'], ['CH', 'Switzerland', '+41', '🇨🇭'],
    ['SE', 'Sweden', '+46', '🇸🇪'], ['NO', 'Norway', '+47', '🇳🇴'], ['DK', 'Denmark', '+45', '🇩🇰'], ['FI', 'Finland', '+358', '🇫🇮'],
    ['GR', 'Greece', '+30', '🇬🇷'], ['HU', 'Hungary', '+36', '🇭🇺'], ['RO', 'Romania', '+40', '🇷🇴'], ['BG', 'Bulgaria', '+359', '🇧🇬'],
    ['HR', 'Croatia', '+385', '🇭🇷'], ['SI', 'Slovenia', '+386', '🇸🇮'], ['UA', 'Ukraine', '+380', '🇺🇦'], ['EE', 'Estonia', '+372', '🇪🇪'],
    ['LV', 'Latvia', '+371', '🇱🇻'], ['LT', 'Lithuania', '+370', '🇱🇹'], ['IS', 'Iceland', '+354', '🇮🇸'], ['TR', 'Turkey', '+90', '🇹🇷'],
    ['IL', 'Israel', '+972', '🇮🇱'], ['AE', 'United Arab Emirates', '+971', '🇦🇪'], ['IN', 'India', '+91', '🇮🇳'], ['CN', 'China', '+86', '🇨🇳'],
    ['JP', 'Japan', '+81', '🇯🇵'], ['KR', 'South Korea', '+82', '🇰🇷'], ['SG', 'Singapore', '+65', '🇸🇬'], ['AU', 'Australia', '+61', '🇦🇺'],
    ['NZ', 'New Zealand', '+64', '🇳🇿'], ['BR', 'Brazil', '+55', '🇧🇷'], ['MX', 'Mexico', '+52', '🇲🇽'], ['ZA', 'South Africa', '+27', '🇿🇦']
  ].map(function (c) { return { code: c[0], name: c[1], dial: c[2], flag: c[3] }; });

  var $ = function (s, r) { return (r || form).querySelector(s); };
  // flags are small self-hosted images (flags/xx.svg): flag emoji don't render on Windows or most Linux setups
  function flagImg(c, lazy) { return '<img class="cc-flag" src="flags/' + c.code.toLowerCase() + '.svg" alt=""' + (lazy ? ' loading="lazy"' : '') + ' width="20" height="15">'; }
  var nameIn = $('#inp-name'), contactIn = $('#inp-contact'), msgIn = $('#inp-msg');
  var contactField = $('[data-f=contact]'), contactLbl = $('label', contactField);
  var chip = $('.cc-chip'), panel = $('.cc-panel'), search = $('.cc-search'), list = $('.cc-list');
  var sendBtn = $('.send'), sendTxt = $('.send-text'), statusEl = $('.status');
  var state = { contactType: 'phone', country: countries[0], status: 'idle' };
  var errors = { name: '', contact: '', package: '', message: '' };

  // pre-fill the dialling code from the visitor's time zone (set by their device: no IP lookup, no network call),
  // falling back to the browser language (e.g. sk-SK, or a bare "sk"); the visitor can always change it
  (function guessCountry() {
    var TZ = {
      'Europe/Bratislava': 'SK', 'Europe/Prague': 'CZ', 'Europe/Berlin': 'DE', 'Europe/Busingen': 'DE', 'Europe/Vienna': 'AT', 'Europe/Warsaw': 'PL',
      'Europe/London': 'GB', 'Europe/Belfast': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES',
      'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Zurich': 'CH', 'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT',
      'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Athens': 'GR', 'Europe/Budapest': 'HU',
      'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Zagreb': 'HR', 'Europe/Ljubljana': 'SI', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Tallinn': 'EE',
      'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Atlantic/Reykjavik': 'IS', 'Europe/Istanbul': 'TR', 'Asia/Jerusalem': 'IL', 'Asia/Tel_Aviv': 'IL', 'Asia/Dubai': 'AE',
      'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Shanghai': 'CN', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Singapore': 'SG',
      'Pacific/Auckland': 'NZ', 'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX', 'Africa/Johannesburg': 'ZA'
    };
    var LANG = { sk: 'SK', cs: 'CZ', de: 'DE', pl: 'PL', hu: 'HU', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', pt: 'PT', sv: 'SE', nb: 'NO', no: 'NO', da: 'DK',
      fi: 'FI', el: 'GR', ro: 'RO', bg: 'BG', hr: 'HR', sl: 'SI', uk: 'UA', et: 'EE', lv: 'LV', lt: 'LT', is: 'IS', tr: 'TR', he: 'IL', ja: 'JP', ko: 'KR', zh: 'CN' };
    function pick(code) { var m = code && countries.filter(function (c) { return c.code === code; })[0]; if (m) state.country = m; return !!m; }
    var tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    // Windows reports one zone for several countries (e.g. Bratislava, Prague and Budapest all as Europe/Budapest):
    // within those groups, let the browser language choose between the neighbours
    var GROUPS = { 'Europe/Budapest': 'HU SK CZ SI', 'Europe/Prague': 'CZ SK HU SI', 'Europe/Bratislava': 'SK CZ HU', 'Europe/Warsaw': 'PL HR',
      'Europe/Berlin': 'DE NL AT CH IT SE', 'Europe/Paris': 'FR BE DK ES', 'Europe/Helsinki': 'FI UA LV EE LT BG', 'Europe/Kyiv': 'UA LV EE LT BG FI' };
    if (GROUPS[tz]) {
      var hit = null;
      langs.some(function (l) { var p = (l || '').split('-'), c = [(p[1] || '').toUpperCase(), LANG[p[0].toLowerCase()]];
        return c.some(function (x) { if (x && GROUPS[tz].split(' ').indexOf(x) >= 0) { hit = x; return true; } }); });
      if (hit && pick(hit)) return;
    }
    if (pick(TZ[tz])) return;
    if (/^Australia\//.test(tz) && pick('AU')) return;
    if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)$/.test(tz) && pick('CA')) return;
    if (/^(America\/|US\/|Pacific\/Honolulu)/.test(tz) && pick('US')) return;
    langs.some(function (l) { var p = (l || '').split('-'); return pick((p[1] || '').toUpperCase()) || pick(LANG[p[0].toLowerCase()]); });
  })();

  // ---- focus underline + label colour ----
  [nameIn, contactIn, msgIn].forEach(function (el) {
    var f = el.closest('.ufield'), key = f.dataset.f;
    el.addEventListener('focus', function () { f.classList.add('focused'); });
    el.addEventListener('blur', function () { f.classList.remove('focused'); validate(key); });
  });

  // ---- phone / email tabs ----
  form.querySelectorAll('.contact-tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.contactType = b.dataset.type;
      form.querySelectorAll('.contact-tabs button').forEach(function (x) { var on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-pressed', on); });
      contactIn.value = ''; setError('contact', ''); closeCc();
      var phone = state.contactType === 'phone';
      contactLbl.textContent = phone ? 'Phone number' : 'Email address';
      contactIn.type = phone ? 'tel' : 'email';
      contactIn.autocomplete = phone ? 'tel-national' : 'email';
      chip.hidden = !phone;
    });
  });

  // ---- country picker ----
  function paintChip() { $('.cc-flag', chip).outerHTML = flagImg(state.country); $('.cc-code', chip).textContent = state.country.dial; }
  function renderList() {
    var q = search.value.trim().toLowerCase();
    var items = !q ? countries : countries.filter(function (c) {
      return c.name.toLowerCase().indexOf(q) >= 0 || c.dial.replace('+', '').indexOf(q.replace('+', '')) >= 0;
    });
    list.innerHTML = '';
    if (!items.length) { list.innerHTML = '<p class="cc-empty">No match</p>'; return; }
    items.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'cc-item' + (c.code === state.country.code ? ' sel' : '');
      b.setAttribute('role', 'option'); b.setAttribute('aria-selected', c.code === state.country.code);
      b.innerHTML = flagImg(c, true) + '<span class="cc-name"></span><span class="cc-dial"></span>';
      b.children[1].textContent = c.name; b.children[2].textContent = c.dial;
      b.addEventListener('click', function () { state.country = c; paintChip(); closeCc(); contactIn.focus(); });
      list.appendChild(b);
    });
  }
  function openCc() {
    search.value = ''; renderList();
    panel.hidden = false; chip.classList.add('open'); chip.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(function () { panel.classList.add('show'); });
    search.focus();
  }
  function closeCc() {
    if (panel.hidden) return;
    panel.classList.remove('show'); chip.classList.remove('open'); chip.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
  }
  chip.addEventListener('click', function (e) { e.stopPropagation(); panel.hidden ? openCc() : closeCc(); });
  search.addEventListener('input', renderList);
  panel.addEventListener('click', function (e) { e.stopPropagation(); });
  document.addEventListener('click', function (e) { if (!contactField.contains(e.target)) closeCc(); });
  paintChip();

  // ---- package ----
  var pkgBlock = $('[data-f=package]');
  form.querySelectorAll('input[name=package]').forEach(function (r) {
    r.addEventListener('change', function () { setError('package', ''); markPlan(r.value); });
  });
  function markPlan(v) { document.querySelectorAll('.plan').forEach(function (p) { p.classList.toggle('on', p.dataset.pkg === v); }); }
  // "Choose" on a pricing card picks that package here, then brings the form into view
  document.querySelectorAll('.plan [data-pkg]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      var r = form.querySelector('input[name=package][value="' + a.dataset.pkg + '"]');
      r.checked = true; setError('package', ''); markPlan(r.value);
      var r2 = form.getBoundingClientRect(), top = 84, room = window.innerHeight - top - 16;
      var y = window.scrollY + r2.top - top - Math.max(0, (room - r2.height) / 2);
      window.scrollTo({ top: Math.max(0, y), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      setTimeout(function () { nameIn.focus({ preventScroll: true }); }, 700);
    });
  });
  // pricing cards rise in like the work notes
  var plans = document.querySelectorAll('.plan');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0 });
    plans.forEach(function (p) { io.observe(p); });
  } else plans.forEach(function (p) { p.classList.add('in'); });

  // ---- validation (same rules and messages as before) ----
  function pkgValue() { var r = form.querySelector('input[name=package]:checked'); return r ? r.value : ''; }
  function setError(key, msg) {
    errors[key] = msg;
    var host = form.querySelector('[data-f=' + key + ']');
    host.classList.toggle('err', !!msg);
    document.getElementById('err-' + key).textContent = msg;
    var inp = host.querySelector('input:not([type=radio]), textarea'); if (inp) inp.setAttribute('aria-invalid', !!msg);
  }
  function validate(key) {
    switch (key) {
      case 'name': setError('name', nameIn.value.trim() ? '' : 'Name is required'); break;
      case 'contact':
        var v = contactIn.value.trim();
        if (!v) setError('contact', (state.contactType === 'phone' ? 'Phone' : 'Email') + ' is required');
        else if (state.contactType === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) setError('contact', 'Enter a valid email');
        else setError('contact', '');
        break;
      case 'package': setError('package', pkgValue() ? '' : 'Please pick a package'); break;
      case 'message': setError('message', msgIn.value.trim() ? '' : 'Message is required'); break;
    }
  }
  function validateAll() {
    ['name', 'contact', 'package', 'message'].forEach(validate);
    return !Object.keys(errors).some(function (k) { return errors[k]; });
  }

  // ---- submit ----
  function setStatus(s) {
    state.status = s;
    sendBtn.disabled = s === 'loading';
    sendTxt.textContent = s === 'loading' ? 'Sending…' : 'Send message';
    statusEl.className = 'status' + (s === 'success' ? ' ok' : s === 'error' ? ' fail' : '');
    statusEl.textContent = s === 'success' ? 'Got it — I’ll be in touch soon.' : s === 'error' ? 'Something went wrong. Try again.' : '';
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.status === 'loading') return;
    if (!validateAll()) {
      var first = form.querySelector('.err input:not([type=radio]), .err textarea, .err input[type=radio]');
      if (first) first.focus();
      return;
    }
    if (!CFG.SUPABASE_URL || /YOUR-/.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY)) console.warn('Inquiry form: set SUPABASE_URL and SUPABASE_ANON_KEY in js/config.js');
    setStatus('loading');
    fetch(CFG.SUPABASE_URL + '/rest/v1/inquiries', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': CFG.SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + CFG.SUPABASE_ANON_KEY,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        name: nameIn.value.trim(),
        contact: state.contactType === 'phone' ? state.country.dial + ' ' + contactIn.value.trim() : contactIn.value.trim(),
        contact_type: state.contactType,
        package: pkgValue(),
        message: msgIn.value.trim()
      })
    }).then(function (res) {
      if (!res.ok) throw new Error(res.status);
      setStatus('success');
      form.reset();
      form.querySelector('.contact-tabs [data-type=phone]').click();
      markPlan('');
    }).catch(function () { setStatus('error'); });
  });

  // ---- privacy notice ----
  var pv = document.getElementById('privacy'), pvLink = $('.form-legal-link'), pvClose = pv.querySelector('.pv-close');
  function openPrivacy() {
    pv.hidden = false; document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(function () { pv.classList.add('show'); });
    pvClose.focus();
  }
  function closePrivacy() {
    if (pv.hidden) return;
    pv.classList.remove('show'); document.documentElement.style.overflow = '';
    setTimeout(function () { pv.hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300);
    pvLink.focus({ preventScroll: true });
  }
  pvLink.addEventListener('click', openPrivacy);
  pvClose.addEventListener('click', closePrivacy);
  pv.addEventListener('click', function (e) { if (e.target === pv) closePrivacy(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    closeCc(); closePrivacy();
  });
  pv.addEventListener('keydown', function (e) {   // keep Tab inside the notice
    if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === pvClose ? pv.querySelector('.pv-body') : pvClose).focus(); }
  });
})();
