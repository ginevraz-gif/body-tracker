/* Body tracker: a private cycle and symptom tracker.
   All data lives in this browser (localStorage). No accounts, no servers. */
(function () {
  'use strict';

  /* ---------- Dates ---------- */
  var DAY = 86400000;
  var MONTHS, MON_SHORT, WEEKDAYS, DOWS;
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayIso() { return iso(new Date()); }
  function diffDays(a, b) { return Math.round((parse(a) - parse(b)) / DAY); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
  function shortDate(s) { var d = parse(s); return d.getDate() + ' ' + MON_SHORT[d.getMonth()]; }
  function longToday() { var d = new Date(); return cap(WEEKDAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Math.random().toString(36).slice(2, 10); }

  /* ---------- Language (English or Italian) ---------- */
  var LANG_KEY = 'healthtracker.lang';
  var I18N = window.I18N || { it: {}, months: {}, monShort: {}, weekdays: {}, dows: {} };
  var lang = 'en';
  function detectLang() {
    try { var s = localStorage.getItem(LANG_KEY); if (s === 'en' || s === 'it') return s; } catch (e) { /* ignore */ }
    var n = String((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase();
    return n.indexOf('it') === 0 ? 'it' : 'en';
  }
  /* tr('English text', {name: value}) returns the text in the chosen language. Unknown text (e.g. typed by the user) is returned as is. */
  function tr(s, v) {
    var o = s;
    if (lang !== 'en' && I18N[lang] && Object.prototype.hasOwnProperty.call(I18N[lang], s)) o = I18N[lang][s];
    if (v) o = o.replace(/\{(\w+)\}/g, function (m, k) { return v[k] !== undefined ? v[k] : m; });
    return o;
  }
  /* Singular or plural form of a counted phrase: tn('{n} day', '{n} days', 3). */
  function tn(one, many, n, v) { var o = { n: n }; if (v) for (var k in v) o[k] = v[k]; return tr(n === 1 ? one : many, o); }
  function applyLang(l) {
    lang = l;
    MONTHS = I18N.months[l] || I18N.months.en; MON_SHORT = I18N.monShort[l] || I18N.monShort.en;
    WEEKDAYS = I18N.weekdays[l] || I18N.weekdays.en; DOWS = I18N.dows[l] || I18N.dows.en;
    document.documentElement.lang = l;
  }
  applyLang(detectLang());

  /* ---------- Storage ---------- */
  var KEY = 'healthtracker.v1';
  function defaultIssues() {
    return [
      { id: 'period', name: 'My period started today', sub: 'Tap once to mark today as day 1', kind: 'period', icon: 'drop', tile: 'tile-pink', pinned: true },
      { id: 'poop', name: 'Poo tracker', sub: 'Bristol scale, or note that you didn’t poo', kind: 'poop', icon: 'poop', tile: 'tile-orange', pinned: true }
    ];
  }
  /* Ready-made issues offered under "Add an issue". */
  var PRESETS = [
    { id: 'back', name: 'Lower back pain', kind: 'pain', icon: 'spine', tile: 'tile-yellow', where: ['Left', 'Right'] },
    { id: 'headache', name: 'Headache', kind: 'pain', icon: 'headache', tile: 'tile-yellow' },
    { id: 'neck', name: 'Neck pain', kind: 'pain', icon: 'neck', tile: 'tile-yellow' },
    { id: 'cramps', name: 'Period cramps', kind: 'pain', icon: 'uterus', tile: 'tile-pink', where: ['Lower belly', 'Left side', 'Right side', 'Lower back'] },
    { id: 'breast', name: 'Breast tenderness', kind: 'pain', icon: 'breast', tile: 'tile-pink', where: ['Left', 'Right', 'Both'] },
    { id: 'gut', name: 'Gut pain', sub: 'Bloating, stomach burning, nausea', kind: 'gut', icon: 'gut', tile: 'tile-lilac', symptoms: ['Bloating', 'Stomach burning', 'Nausea'] },
    { id: 'cystitis', name: 'Cystitis', kind: 'pain', icon: 'bladder', tile: 'tile-lilac' },
    { id: 'seizure', name: 'Epileptic seizure', kind: 'seizure', icon: 'pulse', tile: 'tile-green', whereLabel: 'Type', where: ['Total', 'Partial'] },
    { id: 'tiredness', name: 'Tiredness', kind: 'custom', icon: 'moon', tile: 'tile-blue' },
    { id: 'irritability', name: 'Irritability', kind: 'custom', icon: 'bolt', tile: 'tile-blue' },
    { id: 'itching', name: 'Itching', kind: 'custom', icon: 'itch', tile: 'tile-pink' }
  ];
  function defaultDb() {
    return { settings: { cycleLength: 28, periodLength: 5, birthControl: 'none' }, periodStarts: [], periodFlow: {}, periodEnds: [], issues: defaultIssues().concat(PRESETS.map(function (c) { var x = JSON.parse(JSON.stringify(c)); x.hidden = c.id !== 'itching'; return x; })), entries: [] };
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.settings && s.issues && s.entries && s.periodStarts) {
        if (!s.periodFlow) s.periodFlow = {};
        if (!s.periodEnds) s.periodEnds = [];
        // Keep names and subtitles of built-in issues current.
        var canon = defaultIssues().concat(PRESETS);
        s.issues.forEach(function (i) {
          canon.forEach(function (c) { if (c.id === i.id) { i.name = c.name; i.sub = c.sub; i.where = c.where ? c.where.slice() : undefined; i.whereLabel = c.whereLabel; i.kind = c.kind; i.pinned = !!c.pinned; if (c.icon) { i.icon = c.icon; i.tile = c.tile; } } });
        });
        // Older entries used a 1-5 strength; convert to the 0-10 scale.
        s.entries.forEach(function (e) { if (typeof e.strength === 'number' && e.scale !== 10) { e.strength = e.strength * 2; e.scale = 10; } });
        // Period and Poo tracker are always present and pinned.
        defaultIssues().filter(function (c) { return c.pinned; }).reverse().forEach(function (c) {
          if (!s.issues.some(function (i) { return i.id === c.id; })) s.issues.unshift(c);
        });
        // Pre-create the library so every common pain is always in the log list.
        s.issues.forEach(function (i) { if (i.hidden === undefined) i.hidden = false; });
        PRESETS.forEach(function (c) { if (!s.issues.some(function (i) { return i.id === c.id; })) { var x = JSON.parse(JSON.stringify(c)); x.hidden = c.id !== 'itching'; s.issues.push(x); } });
        var rank = function (i) { var p = ['period', 'poop'].indexOf(i.id); if (i.pinned) return p === -1 ? 2 : p; var o = ['back', 'headache', 'neck', 'cramps', 'breast', 'gut', 'cystitis', 'seizure', 'tiredness', 'irritability', 'itching'].indexOf(i.id); return o === -1 ? 100 : 3 + o; };
        s.issues.sort(function (a, b) { return s.customOrder && !a.pinned && !b.pinned ? 0 : rank(a) - rank(b); });
        return s;
      }
    } catch (e) { /* ignore */ }
    return defaultDb();
  }
  var db = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast(tr('Could not save. Storage may be full or blocked.')); } }
  function issueById(id) { for (var i = 0; i < db.issues.length; i++) if (db.issues[i].id === id) return db.issues[i]; return null; }

  /* ---------- Icons ---------- */
  var ICONS = {
    snow: '<path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5M5.4 10.3l3.4-.9-.9-3.4M18.6 13.7l-3.4.9.9 3.4M5.4 13.7l3.4.9-.9 3.4M18.6 10.3l-3.4-.9.9-3.4"/>',
    sprout: '<path d="M12 21v-8"/><path d="M12 13c0-4-3-6-7-6 0 4 3 6 7 6z"/><path d="M12 11c0-3 2-5 6-5 0 3-2 5-6 5z"/>',
    sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
    leaf: '<path d="M5 19C5 10 10 5 20 4c0 10-5 15-14 15z"/><path d="M5 19l8-8"/>',
    drop: '<path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z"/>',
    poop: '<rect x="3" y="9" width="18" height="7" rx="3.5"/>',
    cyst: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
    bloat: '<circle cx="12" cy="12" r="9"/><path d="M8 13c1.3-1.3 2.7 1.3 4 0s2.7 1.3 4 0"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    moon: '<path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.800h.01"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
    grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g>',
    leaf: '<path d="M5 19c0-9 5-14 14-14 0 9-5 14-14 14zM5 19l8-8"/>',
    itch: '<path d="M5 8c2-2 4 2 6 0s4 2 6 0M5 13c2-2 4 2 6 0s4 2 6 0M5 18c2-2 4 2 6 0s4 2 6 0"/>',
    bowl: '<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 4.500v2M12 3.500v3M15 4.500v2"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z M13.500 6.500l4 4"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    head: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    ear: '<path d="M7 10a5 5 0 0 1 10 0c0 3-3 3-3 6a2.5 2.5 0 0 1-5 0"/><path d="M12 10a2 2 0 0 1 2 2"/>',
    tooth: '<path d="M7 3c-2 0-3 2-3 4 0 3 2 4 2 7 0 3 1 7 3 7 2 0 1-4 3-4s1 4 3 4c2 0 3-4 3-7 0-3 2-4 2-7 0-2-1-4-3-4-2 0-3 1-5 1S9 3 7 3z"/>',
    lungs: '<path d="M12 4v8M10 9C6 9 4 14 4 18c0 1.5 1.5 2 3 1.5L10 18zM14 9c4 0 6 5 6 9 0 1.5-1.5 2-3 1.5L14 18z"/>',
    stomach: '<path d="M9 3v4c-3 2-4 5-4 8a5 5 0 0 0 10 0c0-2-2-3-4-3-1 0-2-1-2-3V3"/>',
    bone: '<path d="M8 16L16 8"/><circle cx="6" cy="16" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="16" cy="6" r="2"/><circle cx="18" cy="8" r="2"/>',
    womb: '<path d="M12 21v-5M8 4c-3 0-4 3-4 5s2 3 4 3M16 4c3 0 4 3 4 5s-2 3-4 3M8 12c0 3 1.5 4 4 4s4-1 4-4"/>',
    spine: '<rect x="6.5" y="1.8" width="8" height="3.6" rx="1.8" fill="currentColor" fill-opacity=".22"/><rect x="6.5" y="6.3" width="8" height="3.6" rx="1.8" fill="currentColor" fill-opacity=".22"/><rect x="6.5" y="10.8" width="8" height="3.6" rx="1.8" fill="currentColor" fill-opacity=".22"/><rect x="6.5" y="15.3" width="8" height="3.6" rx="1.8" fill="currentColor" fill-opacity=".22"/><path d="M14.5 3.6h3.5M14.5 8.1h3.5M14.5 12.6h3.5M14.5 17.1h3.5"/><path d="M8 20.2h5l-2.5 3z" fill="currentColor" fill-opacity=".22"/>',
    headache: '<path d="M7 21.5v-4.3C4.8 15.8 3.5 13.6 3.5 10.8A8 8 0 0 1 12 3a8 8 0 0 1 8 7.8c0 1 .5 1.7 1.2 2.7l-1.7 1v2.8l-2.5.5v3.7z" fill="currentColor" fill-opacity=".22"/><path d="M12.8 6.3L9.3 11.3h3.4l-2.5 4.9"/>',
    neck: '<circle cx="12" cy="5.2" r="2.8" fill="currentColor" fill-opacity=".22"/><rect x="10.3" y="8.2" width="3.4" height="6.2" rx=".8" fill="currentColor" fill-opacity=".22"/><path d="M10.6 10.3h2.8M10.6 12.3h2.8"/><path d="M3 21c0-3.600 2.800-5.600 7.300-6.300h3.400c4.500.7 7.300 2.700 7.300 6.300z" fill="currentColor" fill-opacity=".22"/>',
    uterus: '<path d="M12 3.500c-2.800 0-4.200 1.800-4.200 4 0 2.800 1.800 4.200 1.800 6.700h4.800c0-2.500 1.800-3.900 1.800-6.700 0-2.200-1.400-4-4.200-4z" fill="currentColor" fill-opacity=".22"/><path d="M12 14.200V21M7.900 7.200C5.400 6.700 3.800 8.200 3.800 10.400M16.100 7.200c2.500-.5 4.100 1 4.100 3.200"/><circle cx="3.800" cy="12.700" r="2" fill="currentColor" fill-opacity=".22"/><circle cx="20.200" cy="12.700" r="2" fill="currentColor" fill-opacity=".22"/>',
    breast: '<path d="M4 11.500C4 7 7.600 4.500 12 4.500s8 2.500 8 7c0 4.500-3.500 8-8 8s-8-3.500-8-8z" fill="currentColor" fill-opacity=".22"/><circle cx="12" cy="12" r="3.200" fill="currentColor" fill-opacity=".22"/><circle cx="12" cy="12" r="1" fill="currentColor"/><path d="M3.200 3.800L4.800 5.400M20.800 3.800L19.200 5.400M12 1.500v1.800"/>',
    gut: '<defs><mask id="gutm"><rect width="24" height="24" fill="#fff"/><path d="M7 3.8h10a3.2 3.2 0 0 1 0 6.4H7a3.2 3.2 0 0 0 0 6.4h8a1.9 1.9 0 0 1 0 3.8h-3" fill="none" stroke="#000" stroke-width="1.8"/></mask></defs><path d="M7 3.8h10a3.2 3.2 0 0 1 0 6.4H7a3.2 3.2 0 0 0 0 6.4h8a1.9 1.9 0 0 1 0 3.8h-3" fill="none" stroke-width="4" mask="url(#gutm)"/><path d="M7 3.8h10a3.2 3.2 0 0 1 0 6.4H7a3.2 3.2 0 0 0 0 6.4h8a1.9 1.9 0 0 1 0 3.8h-3" fill="none" stroke-width="1.8" stroke-opacity=".22"/>',
    bladder: '<path d="M12 2.500V6M7.500 9C7.500 7 9.300 6 12 6s4.500 1 4.500 3c0 4.500-1 8.500-2 11.500h-5c-1-3-2-7-2-11.500z" fill="currentColor" fill-opacity=".22"/><path d="M9.500 12.500c1-1 2 1 3 0s2 1 2.500 0M7.800 7.800L4.800 4.500M16.200 7.800l3-3.300"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
  };
  var FINE = ['spine', 'headache', 'neck', 'uterus', 'breast', 'gut', 'bladder'];
  function icon(name) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (FINE.indexOf(name) !== -1 ? '1.5' : '2') + '"' + (FINE.indexOf(name) !== -1 ? ' class="fine"' : '') + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.pulse) + '</svg>'; }

  /* ---------- Cycle maths ---------- */
  var PHASES = {
    period: { label: 'Period', color: 'var(--period)', hex: '#4A6FA5', pale: '#C9D2E3', text: '#2E4A7D', season: 'winter' },
    follicular: { label: 'Follicular', color: 'var(--follicular)', hex: '#6FA044', pale: '#D3E1C3', text: '#447528', season: 'spring' },
    ovulation: { label: 'Ovulation', color: 'var(--ovulation)', hex: '#E8A425', pale: '#F6DFB1', text: '#A84A0A', season: 'summer' },
    luteal: { label: 'Luteal', color: 'var(--luteal)', hex: '#B34E25', pale: '#E8C9B9', text: '#A3441E', season: 'autumn' }
  };
  function pl(k) { return tr(PHASES[k].label); }
  function pt(k) { return tr(PHASES[k].label + ' phase'); }
  function iname(i) { return tr(i.name); }
  function strengthWord(v) { return v === 0 ? tr('None') : v <= 3 ? tr('Mild') : v <= 6 ? tr('Medium') : tr('Strong'); }
  function phaseLayout() {
    var cl = db.settings.cycleLength, pl = Math.min(db.settings.periodLength, cl - 8);
    var ov = cl - 14;
    var ovStart = Math.max(pl + 1, ov - 1), ovEnd = Math.min(cl - 1, ov + 1);
    return [
      { key: 'period', from: 1, to: pl },
      { key: 'follicular', from: pl + 1, to: ovStart - 1 },
      { key: 'ovulation', from: ovStart, to: ovEnd },
      { key: 'luteal', from: ovEnd + 1, to: cl }
    ].filter(function (p) { return p.to >= p.from; });
  }
  function phaseOfDay(day) {
    var L = phaseLayout();
    for (var i = 0; i < L.length; i++) if (day >= L[i].from && day <= L[i].to) return L[i].key;
    return 'luteal';
  }
  function lastStartOnOrBefore(d) {
    var best = null;
    db.periodStarts.forEach(function (s) { if (s <= d && (!best || s > best)) best = s; });
    return best;
  }
  function cycleInfo(dateIso) {
    var st = lastStartOnOrBefore(dateIso);
    if (!st) return null;
    var cl = db.settings.cycleLength;
    var raw = diffDays(dateIso, st) + 1;
    var late = raw > cl;
    var day = late ? cl : raw;
    return { start: st, rawDay: raw, day: day, late: late, phase: late ? 'luteal' : phaseOfDay(day), toPeriod: cl - raw + 1, cl: cl };
  }
  function isHormonal() { return ['combined', 'progestin', 'patch', 'hiud', 'implant', 'injection'].indexOf(db.settings.birthControl) !== -1; }

  var PHASE_TEXT = {
    period: {
      likely: 'Hormone levels are at their lowest and the lining of the womb is shedding. Cramps, tiredness and a dip in energy are common.',
      notice: ['Cramps', 'Lower back ache', 'Tiredness', 'Headache', 'Heavier flow', 'Low mood'],
      know: [
        ['Body', ['The length, heaviness and pain of your period can reflect how the past month went', 'Very painful, heavy or missing periods are worth talking to a doctor about']],
        ['Eat', ['Simple, warm meals with iron and B vitamins feel best', 'Warm drinks, warmth and slow breathing help you settle']],
        ['Sleep', ['Lie down and rest instead of pushing through']],
        ['Mind', ['Good for planning and reflecting: lists, big-picture thinking', 'Do not force social events or presentations']]
      ],
      todo: [
        ['Eat', 'Simple, warm meals with iron and B vitamins, like lentils, eggs and leafy greens, plus something vitamin C-rich to help absorption.'],
        ['Move', 'Gentle walks or stretching. Heat on your belly or back can ease cramps.'],
        ['Sleep', 'You may need a little more rest. An earlier night can help.'],
        ['Mind', 'Be kind to yourself. It is fine to say no to extras.'],
        ['Plan', 'Keep the first couple of days light if you can.']
      ]
    },
    follicular: {
      likely: 'Oestrogen is rising. Energy, mood and clarity often pick up, appetite tends to be lower, and the body copes better with carbohydrates. Skin often looks brighter.',
      notice: ['Rising energy', 'Clearer head', 'Better mood', 'Feeling social'],
      know: [
        ['Eat', ['Complex carbs (wholegrains, oats, legumes) tend to sit well now', 'Bitter greens, artichokes, ginger and turmeric add fibre and flavour and may support digestion', 'Colourful, lighter meals with lean protein (fish, legumes, eggs) suit the higher energy', 'Drink plenty of water, for example with mint or cucumber', 'A good moment to notice how food makes you feel, without judging yourself']],
        ['Move', ['Good time for harder workouts']],
        ['Mind', ['Motivation and clarity tend to rise', 'Good for demanding projects, social plans and learning something new', 'Brainstorming and drafting feel easier']]
      ],
      todo: [
        ['Eat', 'Complex carbs like wholegrains and oats, colourful vegetables and light protein such as fish, legumes or eggs. Bitter greens and plenty of water.'],
        ['Move', 'A good time to try something new or push a little harder.'],
        ['Sleep', 'Sleep is often deeper now. Keep a steady bedtime.'],
        ['Mind', 'Good days for learning, starting things and making plans.'],
        ['Plan', 'Schedule the demanding or social things here.']
      ]
    },
    ovulation: {
      likely: 'Oestrogen peaks and an egg is released. Many people feel energetic and social. Some notice a one-sided twinge or more discharge. Stress can make this phase feel less smooth, with headache or bloating for some people.',
      notice: ['High energy', 'One-sided twinge', 'More discharge', 'Higher libido'],
      know: [
        ['Eat', ['Digestion and energy are often at their best, so light but nourishing meals suit you: wholegrains, raw and cooked vegetables, lean protein', 'Beetroot, artichoke, lemon and parsley add fibre and freshness', 'Protein and fibre at breakfast and in snacks help avoid blood sugar spikes and crashes', 'You may want to do everything at once: slow down, chew and eat with attention', 'Noting how you feel before and after meals is easier now, and it is a good time to set new habits']],
        ['Move', ['Intense workouts often feel good']],
        ['Mind', ['Energy and confidence often peak', 'Good for presentations and negotiations', 'Watch for impulsive spending, snacking or decisions', 'Save pitches and social plans for now, not lonely, dull work']]
      ],
      todo: [
        ['Eat', 'Light, nourishing meals with vegetables, wholegrains and lean protein. Protein and fibre at breakfast keep blood sugar steadier.'],
        ['Move', 'Strong, energetic workouts often feel good. Warm up well.'],
        ['Sleep', 'Sleep can be a little lighter. Keep evenings calm.'],
        ['Mind', 'Confidence is often high, so good timing for important conversations.'],
        ['Plan', 'Make the most of the extra energy.']
      ]
    },
    luteal: {
      likely: 'Progesterone rises, then falls before your period. Many people feel calmer and more inward at first, then more sensitive. As hormones fall, irritability, lighter sleep, cravings for carbs or salty food, bloating and fluid retention are common.',
      notice: ['Bloating', 'Sore breasts', 'Cravings', 'Lighter sleep', 'Low energy', 'Irritability'],
      know: [
        ['Body', ['Early: progesterone rises, so you feel warmer, sleepier and hungrier', 'Progesterone has a calming effect on mood and sleep, so when it dips you may notice irritability, poorer sleep and stronger cravings', 'Digestion slows, so bloating and constipation are common', 'Late: hormones drop before your period, which can feel turbulent, with fluid retention and cravings for carbs or salty food', 'Your body is getting ready to slow down: it needs calm more than performance', 'You burn a bit more energy and blood sugar is touchier', 'Cardio can feel harder than usual', 'Stress tolerance may be lower']],
        ['Eat', ['Warm, regular meals, and do not skip dinner', 'Include a natural source of magnesium every day: cocoa, pumpkin seeds, almonds, legumes or spinach', 'A savoury breakfast with protein steadies energy better than a sugary one', 'Meet sweet cravings on purpose instead of fighting them: for example dark chocolate with fruit or protein', 'Ginger and omega-3 foods (oily fish, flaxseed) may ease pain and bloating', 'A warm, calming evening meal with wholegrains and good fats helps you wind down']],
        ['Move', ['Steady cardio instead of HIIT', 'Moderate weights, more reps', 'Take an extra rest day if you need it']],
        ['Sleep', ['Earlier bedtime, a calm wind-down', 'You may need more sleep, and that is normal', 'Aim for 7 to 9 hours']],
        ['Mind', ['Feeling more sensitive or less social is common', 'Strong feelings are not always "just hormones"', 'Ask what the feeling is telling you', 'Good time to notice what drains you and set boundaries', 'Journal instead of pushing the feeling away', 'Stress and poor sleep hit harder now, so rest more and say no more often', 'Cut back on social commitments', 'Delay big decisions if emotions run high']],
        ['Plan', ['Finish demanding tasks early', 'Tidy up and prepare for your period', 'Organise your home and routines', 'Keep the first days of your period light']]
      ],
      todo: [
        ['Eat', 'Warm, regular meals, and do not skip dinner. Add a magnesium-rich food each day (cocoa, pumpkin seeds, almonds, legumes, spinach), start the day with something savoury, and go easy on salt if you bloat.'],
        ['Move', 'Keep it gentle: walks, yoga, lighter strength sessions. Steady cardio and moderate weights suit better than HIIT. Hard cardio can feel tougher now.'],
        ['Sleep', 'Keep a steady bedtime and a cool room. Sleep can get lighter before your period.'],
        ['Mind', 'Mood can dip, so go easy on yourself and avoid stacking demanding plans.'],
        ['Plan', 'Finish demanding tasks early and keep the first two days of your period light if you can.']
      ]
    }
  };

  /* ---------- Entries ---------- */
  function entryDays(e, limitIso) {
    var out = [], t = limitIso || todayIso();
    var end = e.end || t;
    if (end > t) end = t;
    var d = e.start, n = 0;
    while (d <= end && n < 400) { out.push(d); d = addDays(d, 1); n++; }
    return out;
  }
  function dayLevels(onlyIssueId) {
    var map = {};
    db.entries.forEach(function (e) {
      if (onlyIssueId && e.issueId !== onlyIssueId) return;
      entryDays(e).forEach(function (d) { if (!map[d] || map[d] < e.level) map[d] = e.level; });
    });
    return map;
  }
  function firstDataDate() {
    var first = null;
    db.entries.forEach(function (e) { if (!first || e.start < first) first = e.start; });
    db.periodStarts.forEach(function (s) { if (!first || s < first) first = s; });
    return first;
  }
  function lastLoggedText(issueId) {
    var last = null;
    db.entries.forEach(function (e) { if (e.issueId === issueId) { var d = e.end || todayIso(); if (!last || d > last) last = d; } });
    if (!last) return tr('Not logged yet');
    var n = diffDays(todayIso(), last);
    return n <= 0 ? tr('Last logged today') : n === 1 ? tr('Last logged yesterday') : tr('Last logged {n} days ago', { n: n });
  }
  function levelFor(issue, draft) {
    if (issue.kind === 'bloat') return draft.bloat || 2;
    if (issue.kind === 'poop') return draft.noPoo ? 2 : { 1: 3, 2: 2, 3: 1, 4: 1, 5: 2, 6: 3, 7: 3 }[draft.bristol] || 1;
    var s = typeof draft.strength === 'number' ? draft.strength : 5;
    return s <= 3 ? 1 : s <= 6 ? 2 : 3;
  }

  /* ---------- UI state ---------- */
  var ui = { view: 'today', patMonth: null, patIssue: null, patCycle: true, eatMonth: null, draft: null };
  var app = document.getElementById('app');

  /* ---------- First-run onboarding ----------
     Only shown when nothing has ever been saved on this device. Anyone who already has data or a chosen language is never interrupted. */
  var ONB_KEY = 'healthtracker.onboarded';
  var onboarding = (function () {
    try { return !localStorage.getItem(KEY) && !localStorage.getItem(LANG_KEY) && !localStorage.getItem(ONB_KEY); } catch (e) { return false; }
  })();
  if (onboarding) applyLang('en');
  function isInstalled() {
    try { return !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)); } catch (e) { return false; }
  }
  var ONB_BC = [['combined', 'Combined pill'], ['progestin', 'Progestin-only pill'], ['patch', 'Patch or ring'], ['hiud', 'Hormonal IUD'], ['copper', 'Copper IUD'], ['implant', 'Implant'], ['injection', 'Injection'], ['other', 'Other or not sure']];
  function newOnbState() { return { step: 0, date: null, month: todayIso().slice(0, 8) + '01', bcYes: false, bc: 'combined', os: /android/i.test(navigator.userAgent) ? 'android' : 'ios' }; }
  ui.onb = newOnbState();
  function viewOnboarding() {
    var o = ui.onb, s = o.step, total = isInstalled() ? 3 : 4, h = '<div class="onb">';
    h += '<button class="onb-back' + (s > 0 ? ' show' : '') + '" data-act="onbBack">‹ ' + tr('Back') + '</button><div class="onb-dots">';
    for (var i = 0; i < total; i++) h += '<i' + (i <= s ? ' class="on"' : '') + '></i>';
    h += '</div>';
    if (s === 0) {
      h += '<svg class="onb-moon" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" style="fill:var(--tint)"/><circle cx="50" cy="50" r="40" fill="none" style="stroke:var(--primary)" stroke-width="6"/><path d="M50 10a40 40 0 0 1 0 80a24 40 0 0 0 0-80z" fill="#E8823F"/></svg>' +
        '<h1>' + tr('Welcome') + '</h1><p class="onb-lead">' + tr('Choose your language. It also sets which seasonal produce you see.') + '</p>' +
        '<button class="radio ' + (lang === 'en' ? 'on' : '') + '" data-act="onbLang" data-l="en" aria-pressed="' + (lang === 'en') + '"><i></i><span>English<br><small class="onb-sub">Dutch seasonal produce</small></span></button>' +
        '<button class="radio ' + (lang === 'it' ? 'on' : '') + '" data-act="onbLang" data-l="it" aria-pressed="' + (lang === 'it') + '"><i></i><span>Italiano<br><small class="onb-sub">Prodotti di stagione italiani</small></span></button>' +
        '<div class="onb-spacer"></div><button class="btn" data-act="onbNext">' + tr('Set up my cycle') + '</button>' +
        '<p class="onb-or">' + tr('or') + '</p>' +
        '<button class="btn secondary" style="margin-top:0" data-act="import">' + tr('Restore from a backup') + '</button>';
    } else if (s === 1) {
      var y = +o.month.slice(0, 4), m = +o.month.slice(5, 7) - 1, first = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate(), t = todayIso();
      var atNow = o.month === t.slice(0, 8) + '01';
      h += '<h1>' + tr('When did your last period start?') + '</h1><p class="onb-lead">' + tr('Tap the first day. A rough date is fine.') + '</p>' +
        '<div class="onb-cal"><div class="onb-calhead"><button data-act="onbMonth" data-n="-1" aria-label="' + tr('Previous month') + '">‹</button><b>' + esc(cap(MONTHS[m])) + ' ' + y + '</b><button data-act="onbMonth" data-n="1" ' + (atNow ? 'disabled' : '') + ' aria-label="' + tr('Next month') + '">›</button></div>' +
        '<div class="onb-grid wd">' + DOWS.map(function (d) { return '<span>' + esc(d.charAt(0)) + '</span>'; }).join('') + '</div><div class="onb-grid">';
      for (i = 0; i < first; i++) h += '<span></span>';
      for (i = 1; i <= n; i++) {
        var di = y + '-' + pad(m + 1) + '-' + pad(i);
        h += '<button data-act="onbDay" data-d="' + di + '" class="' + (di === t ? 'today ' : '') + (di === o.date ? 'sel' : '') + '"' + (di > t ? ' disabled' : '') + '>' + i + '</button>';
      }
      h += '</div></div><div class="onb-spacer"></div><button class="btn" data-act="onbNext" ' + (o.date ? '' : 'disabled') + '>' + tr('Continue') + '</button>' +
        '<button class="btn onb-ghost" data-act="onbUnsure">' + tr('I’m not sure') + '</button>';
    } else if (s === 2) {
      h += '<h1>' + tr('Do you use any contraception?') + '</h1><p class="onb-lead">' + tr('Hormonal methods change your cycle, so the phases become only a rough guide.') + '</p>' +
        '<div class="onb-row2"><button class="opt big ' + (o.bcYes ? '' : 'on') + '" data-act="onbBcg" data-v="no">' + tr('No') + '<small>' + tr('Natural cycle') + '</small></button>' +
        '<button class="opt big ' + (o.bcYes ? 'on' : '') + '" data-act="onbBcg" data-v="yes">' + tr('Yes') + '<small>' + tr('Choose which') + '</small></button></div>';
      if (o.bcYes) h += ONB_BC.map(function (b) { return '<button class="radio ' + (o.bc === b[0] ? 'on' : '') + '" data-act="onbBc" data-v="' + b[0] + '"><i></i>' + tr(b[1]) + '</button>'; }).join('');
      h += '<div class="onb-info">' + tr(o.bcYes ? 'Hormones keep ovulation quiet, so phases are only a rough guide.' : 'Cycle phases and phase-based tips work as shown.') + '</div>' +
        '<div class="onb-spacer"></div><button class="btn" data-act="onbNext">' + tr('Continue') + '</button>';
    } else {
      var I = {
        share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8"/></svg>',
        add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
        menu: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>'
      };
      function B(x) { return '<b>' + esc(tr(x)) + '</b>'; }
      var steps = o.os === 'ios' ? [
        tr('Open this page in {b}', { b: '<b>Safari</b>' }),
        tr('Tap the Share button {i} at the bottom', { i: I.share }),
        tr('Scroll down and tap {b} {i}', { b: B('Add to Home Screen'), i: I.add }),
        tr('Tap {b}, then open the app from your home screen', { b: B('Add') })
      ] : [
        tr('Open this page in {b}', { b: '<b>Chrome</b>' }),
        tr('Tap the menu {i} at the top right', { i: I.menu }),
        tr('Tap {b} or {c}', { b: B('Install app'), c: B('Add to Home screen') }),
        tr('Confirm, then open the app from your home screen')
      ];
      h += '<h1>' + tr('Add it to your home screen') + '</h1>' +
        '<div class="onb-seg"><button class="' + (o.os === 'ios' ? 'on' : '') + '" data-act="onbOs" data-v="ios">iPhone (Safari)</button><button class="' + (o.os === 'android' ? 'on' : '') + '" data-act="onbOs" data-v="android">Android (Chrome)</button></div>' +
        '<ol class="onb-how">' + steps.map(function (x) { return '<li><span>' + x + '</span></li>'; }).join('') + '</ol>' +
        '<div class="onb-alert" role="alert"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01"/></svg><span><b>' + tr('Careful:') + '</b> ' + tr('clearing your browser history or data also deletes your data in this app. Make a backup in Settings first.') + '</span></div>' +
        '<div class="onb-spacer"></div><button class="btn" data-act="onbFinish">' + tr('Start tracking') + '</button><button class="btn onb-ghost" data-act="onbFinish">' + tr('I’ll do this later') + '</button>';
    }
    return h + '</div>';
  }
  function onbFinish() {
    var o = ui.onb;
    if (o.date) { db.periodStarts.push(o.date); db.periodStarts.sort(); }
    db.settings.birthControl = o.bcYes ? o.bc : 'none';
    try { localStorage.setItem(LANG_KEY, lang); localStorage.setItem(ONB_KEY, '1'); } catch (e) { /* ignore */ }
    onboarding = false; save(); go('today');
  }

  /* ---------- Confirmation dialog for "Delete all my data" ---------- */
  function closeDialog() { var d = document.getElementById('dlg'); if (d) d.remove(); }
  function askWipe() {
    closeDialog();
    var d = document.createElement('div');
    d.id = 'dlg'; d.className = 'dlg';
    d.innerHTML = '<div class="dlg-box" role="alertdialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgB">' +
      '<h2 id="dlgT">' + tr('Are you sure?') + '</h2>' +
      '<p id="dlgB">' + tr('This permanently deletes everything stored on this device: your cycle dates, symptoms, notes and settings. It cannot be undone.') + '</p>' +
      '<p class="dlg-tip">' + tr('Tip: download a backup first if you might want your data back.') + '</p>' +
      '<button class="btn dlg-yes" data-act="wipeYes">' + tr('Yes, delete everything') + '</button>' +
      '<button class="btn secondary" data-act="dlgCancel">' + tr('Cancel') + '</button></div>';
    d.addEventListener('click', function (ev) { if (ev.target === d) closeDialog(); });
    document.body.appendChild(d);
    var c = d.querySelector('[data-act="dlgCancel"]'); if (c) c.focus();
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDialog(); });

  function go(view, extra) {
    if (view === 'settings') ui.bcOpen = false;
    if (view === 'eat') ui.eatMore = false;
    if (view !== ui.view) { ui.dayPick = null; ui.reorder = false; }
    ui.view = view;
    if (extra) for (var k in extra) ui[k] = extra[k];
    render();
    window.scrollTo(0, 0);
  }

  var toastTimer = null, toastUndo = null;
  function toast(msg, undoFn) {
    var el = document.getElementById('toast');
    toastUndo = undoFn || null;
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undoFn ? '<button data-act="undo">' + tr('Undo') + '</button>' : '');
    el.className = 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = ''; }, 4500);
  }

  /* ---------- Views ---------- */
  function navBar(active) {
    function tab(v, ic, label, group) {
      var on = group ? group.indexOf(active) !== -1 : active === v;
      return '<button class="' + (on ? 'on' : '') + '" data-act="go" data-v="' + v + '"' + (on ? ' aria-current="page"' : '') + '>' + icon(ic) + '<span>' + tr(label) + '</span></button>';
    }
    return '<nav class="nav" aria-label="' + tr('Main') + '">' +
      tab('today', 'target', 'Today') + tab('eat', 'leaf', 'Eat') +
      '<button class="fab" data-act="go" data-v="log" aria-label="' + tr('Log something') + '">' + icon('plus') + '</button>' +
      tab('patterns', 'trend', 'Patterns', ['patterns', 'history']) + tab('settings', 'sliders', 'Settings') +
      '</nav>';
  }

  function arc(cx, cy, r, a0, a1) {
    function p(a) { var t = (a - 90) * Math.PI / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; }
    var s = p(a0), e = p(a1), large = (a1 - a0) > 180 ? 1 : 0;
    return 'M' + s[0].toFixed(2) + ' ' + s[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + e[0].toFixed(2) + ' ' + e[1].toFixed(2);
  }
  function donut(info) {
    var cl = info.cl, per = 360 / cl, gap = 3, parts = '';
    phaseLayout().forEach(function (ph) {
      var a0 = (ph.from - 1) * per + gap / 2, a1 = ph.to * per - gap / 2;
      parts += '<path d="' + arc(150, 150, 108, a0, a1) + '" stroke="' + PHASES[ph.key].hex + '" stroke-width="30" fill="none"/>';
    });
    var ma = (info.day - 0.5) * per, t = (ma - 90) * Math.PI / 180;
    var mx = 150 + 108 * Math.cos(t), my = 150 + 108 * Math.sin(t);
    return '<svg class="donut" viewBox="0 0 300 300" role="img" aria-label="' + tr('Cycle day {d} of about {cl}', { d: info.rawDay, cl: cl }) + '">' + parts +
      '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="13" fill="#fff" stroke="' + PHASES[info.phase].hex + '" stroke-width="3"/>' +
      '<text x="150" y="152" text-anchor="middle" font-size="44" font-weight="700" style="fill:var(--ink)">' + tr('Day {n}', { n: info.rawDay }) + '</text>' +
      '<text x="150" y="182" text-anchor="middle" font-size="16" fill="#5F5868">' + tr('of about {n}', { n: cl }) + '</text></svg>';
  }

  /* ---------- Moon ring and hormone chart ---------- */
  function moonPath(cx, cy, r, k, waning) {
    if (k <= 0.02) return '';
    if (k >= 0.98) return 'M' + (cx - r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 1 1 ' + (cx + r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 1 1 ' + (cx - r) + ' ' + cy + 'Z';
    var rx = Math.abs(1 - 2 * k) * r, top = cy - r, bot = cy + r, s = waning ? -1 : 1;
    var x = cx;
    // lit side is right (waxing) or left (waning)
    var outer = 'M' + x + ' ' + top + 'A' + r + ' ' + r + ' 0 0 ' + (waning ? 0 : 1) + ' ' + x + ' ' + bot;
    var sweep = k < 0.5 ? (waning ? 1 : 0) : (waning ? 0 : 1);
    return outer + 'A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + sweep + ' ' + x + ' ' + top + 'Z';
  }
  /* Today ring: phase segments with a marker on the selected day. Tap a spot or drag to pick a day. */
  function phaseRing(info) {
    var cl = info.cl, per = 360 / cl, gap = 3, parts = '', hits = '';
    var pick = ui.dayPick && ui.dayPick !== info.day ? ui.dayPick : null, shown = pick || info.day;
    phaseLayout().forEach(function (ph) {
      var a0 = (ph.from - 1) * per + gap / 2, a1 = ph.to * per - gap / 2;
      parts += '<path d="' + arc(150, 150, 108, a0, a1) + '" stroke="' + (ph.key === phaseOfDay(shown) ? PHASES[ph.key].hex : PHASES[ph.key].pale) + '" stroke-width="30" fill="none"/>';
    });
    for (var d = 1; d <= cl; d++) {
      hits += '<path data-act="moonDay" data-d="' + d + '" style="cursor:pointer" d="' + arc(150, 150, 108, (d - 1) * per, d * per) + '" stroke="transparent" stroke-width="34" fill="none" role="button" aria-label="' + tr('Cycle day {n}', { n: d }) + '"/>';
    }
    var dt = parse(addDays(info.start, shown - 1));
    var t = ((shown - 0.5) * per - 90) * Math.PI / 180, mx = 150 + 108 * Math.cos(t), my = 150 + 108 * Math.sin(t);
    return '<svg class="donut" viewBox="0 0 300 300" role="img" aria-label="' + tr('Cycle day {d} of about {cl}, {phase}', { d: info.rawDay, cl: cl, phase: pt(info.phase) }) + '">' + parts + hits +
      '<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="13" style="fill:var(--accent);stroke:var(--ink)" stroke-width="3" pointer-events="none"/>' +
      '<text x="150" y="128" text-anchor="middle" font-size="24" font-weight="500" style="fill:var(--ink)" pointer-events="none">' + tr('Day') + '</text>' +
      '<text x="150" y="196" text-anchor="middle" font-size="76" font-weight="700" style="font-family:var(--serif);fill:var(--ink)" pointer-events="none">' + (pick ? shown : info.rawDay) + '</text></svg>';
  }
  function moonRing(info, whenShort, compact) {
    if (compact) return phaseRing(info);
    var cl = info.cl, R = 140, C = 170, mr = Math.min(13.5, 0.4 * 2 * Math.PI * R / cl), parts = '';
    var pick = compact && ui.dayPick && ui.dayPick !== info.day ? ui.dayPick : null;
    for (var d = 1; d <= cl; d++) {
      var a = (d - 0.5) / cl * 2 * Math.PI - Math.PI / 2, cx = C + R * Math.cos(a), cy = C + R * Math.sin(a);
      var f = (d - 0.5) / cl, k = (1 - Math.cos(f * 2 * Math.PI)) / 2, waning = f > 0.5;
      var pk = phaseOfDay(d), col = pk === info.phase ? PHASES[pk].hex : PHASES[pk].pale;
      if (compact) parts += '<g data-act="moonDay" data-d="' + d + '" style="cursor:pointer" role="button" aria-label="' + tr('Cycle day {n}', { n: d }) + '">';
      parts += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + mr.toFixed(1) + '" style="fill:var(--card)" stroke="' + col + '" stroke-width="2"/>';
      var p = moonPath(0, 0, mr - 1, k, waning);
      if (p) parts += '<path transform="translate(' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ')" d="' + p + '" fill="' + col + '"/>';
      if (d === info.day) parts += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (mr + 6).toFixed(1) + '" fill="none" style="stroke:var(--ink)" stroke-width="' + (pick ? 1.5 : 3) + '"' + (pick ? ' stroke-dasharray="3 3"' : '') + '/>';
      if (d === pick) parts += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (mr + 6).toFixed(1) + '" fill="none" style="stroke:var(--ink)" stroke-width="3"/>';
      if (compact) parts += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (mr + 6).toFixed(1) + '" fill="transparent"/></g>';
    }
    var ph = PHASES[info.phase];
    if (compact) return '<svg class="donut" viewBox="0 0 340 340" role="img" aria-label="' + tr('Cycle day {d} of about {cl}, {phase}', { d: info.rawDay, cl: cl, phase: pt(info.phase) }) + '">' + parts +
      '<text x="170" y="150" text-anchor="middle" font-size="26" font-weight="500" style="fill:var(--ink)" pointer-events="none">' + tr('Day') + '</text>' +
      '<text x="170" y="206" text-anchor="middle" font-size="62" font-weight="700" style="font-family:var(--serif);fill:var(--ink)" pointer-events="none">' + (pick || info.rawDay) + '</text></svg>';
    return '<svg class="donut" viewBox="0 0 340 340" role="img" aria-label="' + tr('Cycle day {d} of about {cl}, {phase}', { d: info.rawDay, cl: cl, phase: pt(info.phase) }) + '">' + parts +
      '<text x="170" y="138" text-anchor="middle" font-size="15" font-weight="700" letter-spacing="2" fill="' + ph.text + '">' + pt(info.phase).toUpperCase() + '</text>' +
      '<text x="170" y="192" text-anchor="middle" font-size="48" font-weight="700" style="font-family:var(--serif);fill:var(--ink)">' + tr('Day {n}', { n: info.rawDay }) + '</text>' +
      '<text x="170" y="224" text-anchor="middle" font-size="16" style="fill:var(--ink)">' + esc(whenShort) + '</text></svg>';
  }
  function gauss(t, mu, sl, sr) { var s = t < mu ? sl : sr, z = (t - mu) / s; return Math.exp(-z * z / 2); }
  var HORMONES = [
    { key: 'Estrogen', hex: '#A03A6A', area: true, f: function (t, od) { return 0.1 + 0.9 * gauss(t, od - 1, 4.4, 2) + 0.5 * gauss(t, od + 7, 3.6, 3.6); } },
    { key: 'Progesterone', hex: '#4B40B0', area: true, f: function (t, od) { return 0.03 + 0.85 * gauss(t, od + 7, 3.4, 3.6); } },
    { key: 'Testosterone', hex: '#A87A18', area: false, f: function (t, od) { return 0.2 + 0.14 * gauss(t, od, 3, 3); } },
    { key: 'LH', hex: '#2E7D50', area: true, f: function (t, od) { return 0.04 + 0.96 * gauss(t, od - 0.5, 0.9, 0.9); } }
  ];
  function hormoneNote(info) {
    var od = info.cl - 14, d = info.rawDay;
    if (info.late) return 'Your period is a little late, so hormone levels are likely still low and about to turn over.';
    if (info.phase === 'period') return 'Both main hormones are at their lowest, which is why energy can dip.';
    if (info.phase === 'follicular') return 'Estrogen is climbing, which often brings more energy and a clearer head.';
    if (info.phase === 'ovulation') return 'Estrogen peaks and LH spikes briefly, which triggers ovulation.';
    return d <= od + 8 ? 'Progesterone is rising and high, which can make you warmer, sleepier and hungrier.' : 'Both main hormones are falling before your period.';
  }
  function hormoneCard(info) {
    var cl = info.cl, od = cl - 14, W = 340, H = 92, x0 = 4, x1 = W - 4, yb = 76, yt = 10;
    function X(t) { return x0 + (t - 1) / (cl - 1) * (x1 - x0); }
    function Y(v) { return yb - v * (yb - yt); }
    var svg = '', i, t, pts, dpath;
    var sel = ui.hSel || null;
    var ordered = HORMONES.slice().sort(function (a, b) { return (a.key === sel) - (b.key === sel); });
    ordered.forEach(function (hm) {
      var line = '', dim = sel && sel !== hm.key, on = sel === hm.key;
      for (t = 1, i = 0; t <= cl + 0.001; t += 0.25, i++) line += (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(hm.f(t, od)).toFixed(1);
      if (hm.area) svg += '<path d="' + line + 'L' + X(cl).toFixed(1) + ' ' + yb + 'L' + X(1).toFixed(1) + ' ' + yb + 'Z" fill="' + hm.hex + '" opacity="' + (dim ? 0.03 : on ? 0.28 : 0.14) + '"/>';
      svg += '<path d="' + line + '" fill="none" stroke="' + hm.hex + '" stroke-width="' + (on ? 3.5 : 2.5) + '" stroke-linejoin="round" opacity="' + (dim ? 0.18 : 1) + '"/>';
    });
    var mx = X(Math.min(info.day, cl)).toFixed(1);
    svg += '<line x1="' + mx + '" y1="' + (yt - 2) + '" x2="' + mx + '" y2="' + yb + '" style="stroke:var(--ink)" stroke-width="2"/><circle cx="' + mx + '" cy="' + (yt - 2) + '" r="5" style="fill:var(--ink)"/>';
    var bars = phaseLayout().map(function (p) {
      var a = X(p.from - 0.5 < 1 ? 1 : p.from - 0.5), b = X(p.to + 0.5 > cl ? cl : p.to + 0.5);
      return '<rect x="' + (a + 1).toFixed(1) + '" y="' + (yb + 6) + '" width="' + Math.max(2, b - a - 2).toFixed(1) + '" height="7" rx="3.5" fill="' + (p.key === info.phase ? PHASES[p.key].hex : PHASES[p.key].pale) + '"/><text x="' + ((a + b) / 2).toFixed(1) + '" y="' + (yb + 24) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#6B6573">' + pl(p.key) + '</text>';
    }).join('');
    var legend = HORMONES.map(function (hm) { return '<button class="hleg' + (sel === hm.key ? ' on' : sel ? ' off' : '') + '" data-act="hormone" data-k="' + hm.key + '" aria-pressed="' + (sel === hm.key) + '"><i style="background:' + hm.hex + '"></i>' + tr(hm.key) + '</button>'; }).join('');
    return '<section class="card hpage"><div class="legend">' + legend + '</div>' +
      '<svg viewBox="0 0 ' + W + ' ' + (H + 22) + '" class="hchart" data-act="chart" role="img" aria-label="' + tr('Typical hormone levels across your cycle') + '">' + svg + bars + '</svg>' +
      hormoneDesc(info) +
      '</section>';
  }

  var HORMONE_INFO = [
    ['Estrogen', '#E4572E', 'The main building hormone of the cycle. It builds up the womb lining, helps an egg mature, and supports bone strength, skin, and mood-lifting brain chemicals like serotonin. It is also why many people feel brighter and more social when it is high.'],
    ['Progesterone', '#D6479B', 'The calming, protective hormone. It prepares and holds the womb lining in place in case of pregnancy, and it raises body temperature slightly. It also acts on the brain in a sedating way, which is why it can bring sleepiness, a bigger appetite, bloating and sore breasts.'],
    ['Testosterone', '#5F6B7A', 'Yes, you make it too, in smaller amounts. It supports sex drive, muscle and bone, and motivation and energy. It is fairly steady through the cycle, with a small lift around ovulation.'],
    ['LH', '#1EA3C2', 'Short for luteinizing hormone. It is the trigger that makes the ovary release a mature egg, which is ovulation. After that it helps the empty follicle turn into the structure that makes progesterone.']
  ];
  function highestText(hm, info) {
    var cl = info.cl, od = cl - 14, vals = [], t;
    for (t = 1; t <= cl; t++) vals.push(hm.f(t, od));
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var hit = phaseLayout().filter(function (p) {
      var pk = 0; for (var d = p.from; d <= p.to; d++) pk = Math.max(pk, hm.f(d, od));
      return (pk - mn) / (mx - mn) >= 0.85;
    });
    if (!hit.length) return '';
    var from = hit[0].from, to = hit[hit.length - 1].to;
    return tr(hit.length > 1 ? 'Highest in the {phases} phases, around days {a} to {b}.' : 'Highest in the {phases} phase, around days {a} to {b}.', { phases: hit.map(function (p) { return pl(p.key).toLowerCase(); }).join(tr(' and ')), a: from, b: to });
  }
  function hormoneDesc(info) {
    var sel = ui.hSel, r = HORMONE_INFO.filter(function (x) { return x[0] === sel; })[0], hm = HORMONES.filter(function (x) { return x.key === sel; })[0];
    if (!r || !hm) return '<p class="hhint">' + tr('Tap a hormone, or a line on the chart, to see what it does.') + '</p>';
    return '<div class="hdesc" style="border-left-color:' + r[1] + '"><b style="color:' + r[1] + '">' + esc(tr(r[0])) + '</b><p>' + esc(tr(r[2])) + '</p><p class="hhigh">' + esc(highestText(hm, info)) + '</p></div>';
  }
  function viewHormones() {
    var info = cycleInfo(todayIso());
    var h = banner('Learn', 'Your hormones', 'today');
    if (!info) return h + '<p class="sub">' + tr('Add your last period start on the Today screen to see your hormone chart.') + '</p>' + navBar('today');
    h += '<p class="sub">' + tr('A typical pattern across a {n}-day cycle. The black line shows where you are today. Everyone is different, so treat it as a guide.', { n: info.cl }) + '</p>';
    h += hormoneCard(info);
    return h + navBar('today');
  }
  function hasGroups(T, body) { return !!T.know && T.know.some(function (g) { return (g[0] === 'Body') === body; }); }
  function phaseTxt(info) {
    if (ui.dayPick && ui.dayPick !== info.day) return dayDetails(info, ui.dayPick);
    var ph = PHASES[info.phase];
    var whenShort = info.late ? tr('Period may be late') : info.phase === 'period' ? tr('Your period is here') : info.phase === 'follicular' ? tr('Energy is building') : info.phase === 'ovulation' ? tr(info.rawDay === db.settings.cycleLength - 14 ? 'Ovulation likely today' : 'Ovulation is close') : tn('Period in about {n} day', 'Period in about {n} days', info.toPeriod);
    return '<span class="plabel" style="color:' + ph.text + '">' + pt(info.phase) + '</span><span class="pwhen">' + esc(whenShort) + '</span>';
  }
  /* Drag around the moon ring to scrub through the cycle days. Updates in place so the dragged element survives. */
  var scrub = null, suppressClick = false;
  function scrubTo(svg, ev) {
    var info = cycleInfo(todayIso()); if (!info) return;
    var r = svg.getBoundingClientRect(), dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    var ang = Math.atan2(dy, dx) + Math.PI / 2; if (ang < 0) ang += 2 * Math.PI;
    var d = Math.min(info.cl, Math.floor(ang / (2 * Math.PI) * info.cl) + 1);
    var want = d === info.day ? null : d;
    if (want === (ui.dayPick || null)) return;
    ui.dayPick = want;
    var tmp = document.createElement('div'); tmp.innerHTML = moonRing(info, '', true);
    svg.innerHTML = tmp.firstChild.innerHTML;
    var txt = document.querySelector('.phase-txt'); if (txt) txt.innerHTML = phaseTxt(info);
  }
  document.addEventListener('pointerdown', function (ev) {
    var svg = ev.target.closest && ev.target.closest('.ring svg.donut');
    if (!svg) return;
    scrub = { svg: svg, x: ev.clientX, y: ev.clientY, moved: false, id: ev.pointerId };
  });
  document.addEventListener('pointermove', function (ev) {
    if (!scrub || ev.pointerId !== scrub.id) return;
    if (!scrub.moved) {
      if (Math.abs(ev.clientX - scrub.x) + Math.abs(ev.clientY - scrub.y) < 8) return;
      scrub.moved = true;
      try { scrub.svg.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    }
    scrubTo(scrub.svg, ev);
  });
  function endScrub() { if (scrub && scrub.moved) { suppressClick = true; setTimeout(function () { suppressClick = false; }, 50); } scrub = null; }
  document.addEventListener('pointerup', endScrub);
  document.addEventListener('pointercancel', endScrub);
  document.addEventListener('click', function (ev) { if (suppressClick) { ev.stopPropagation(); ev.preventDefault(); } }, true);

  /* ---------- Drag to reorder issues ---------- */
  var drag = null;
  function saveOrder() {
    var list = document.getElementById('sortList'); if (!list) return;
    var ids = [].map.call(list.querySelectorAll('.sortable'), function (r) { return r.getAttribute('data-id'); });
    var moved = ids.map(function (id) { return issueById(id) || JSON.parse(JSON.stringify(PRESETS.filter(function (p) { return p.id === id; })[0] || null)); }).filter(Boolean);
    var rest = db.issues.filter(function (i) { return ids.indexOf(i.id) === -1; });
    db.issues = rest.concat(moved); db.customOrder = true; save();
  }
  function moveRow(row, y) {
    var sibs = [].filter.call(row.parentNode.querySelectorAll('.sortable'), function (r) { return r !== row; });
    var before = null;
    for (var k = 0; k < sibs.length; k++) { var b = sibs[k].getBoundingClientRect(); if (y < b.top + b.height / 2) { before = sibs[k]; break; } }
    row.parentNode.insertBefore(row, before);
  }
  document.addEventListener('pointerdown', function (ev) {
    var g = ev.target.closest && ev.target.closest('[data-grip]');
    if (!g) return;
    var row = g.closest('.sortable'); if (!row) return;
    ev.preventDefault();
    drag = { row: row, grip: g, id: ev.pointerId };
    row.classList.add('dragging');
    try { g.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  });
  document.addEventListener('pointermove', function (ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    moveRow(drag.row, ev.clientY);
    if (ev.clientY < 70) window.scrollBy(0, -12); else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
  });
  function endDrag(ev) {
    if (!drag || (ev && ev.pointerId !== drag.id)) return;
    drag.row.classList.remove('dragging'); drag = null; saveOrder();
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
  document.addEventListener('keydown', function (ev) {
    var g = ev.target.closest && ev.target.closest('[data-grip]');
    if (!g || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
    ev.preventDefault();
    var row = g.closest('.sortable'), other = ev.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    if (ev.key === 'ArrowUp') row.parentNode.insertBefore(row, other); else row.parentNode.insertBefore(other, row);
    g.focus(); saveOrder();
  });
  function dayDetails(info, d) {
    var cl = info.cl, od = cl - 14, ph = PHASES[phaseOfDay(d)], date = addDays(info.start, d - 1), n = diffDays(date, todayIso());
    var when = n === 0 ? tr('today') : n === 1 ? tr('tomorrow') : n === -1 ? tr('yesterday') : n > 0 ? tr('in {n} days', { n: n }) : tr('{n} days ago', { n: -n });
    var high = HORMONES.filter(function (hm) {
      var mn = 9, mx = -9, t; for (t = 1; t <= cl; t++) { var v = hm.f(t, od); mn = Math.min(mn, v); mx = Math.max(mx, v); }
      return (hm.f(d, od) - mn) / (mx - mn) >= 0.7;
    }).map(function (hm) { return hm.key; });
    return '<span class="plabel" style="color:' + ph.text + '">' + pt(phaseOfDay(d)) + '</span><span class="pwhen sm">' + esc(when) + '</span>' +
      (n <= 0 ? '<span class="pmini">' + esc(tr('Next one on {d}', { d: shortDate(addDays(info.start, cl + d - 1)) })) + '</span>' : '') +

      '<button class="plink" data-act="moonDay" data-d="' + d + '">' + tr('Back to today') + '</button>';
  }
  var FOCUS = {
    period: ['Rest first.', 'Eat warm.'],
    follicular: ['Eat fresh.', 'Try something new.'],
    ovulation: ['Eat colourful.', 'Go big.'],
    luteal: ['Eat regularly.', 'Keep it gentle.']
  };
  function hormoneShortNote(info) {
    if (info.late) return 'Hormones are likely still low.';
    if (info.phase === 'period') return 'All hormones are at their lowest.';
    if (info.phase === 'follicular') return 'Estrogen is climbing.';
    if (info.phase === 'ovulation') return 'Estrogen peaks, then LH surges.';
    return info.rawDay <= info.cl - 6 ? 'Progesterone is high.' : 'Both main hormones are falling.';
  }
  /* Compact hormone card for the Today screen. Tap to open the full chart. The chart stretches to the space left on screen. */
  function hormoneToday(info) {
    var cl = info.cl, od = cl - 14, W = 340, H = 100, i, t;
    function X(d) { return (d - 1) / (cl - 1) * W; }
    function Y(v) { return H - 2 - v * (H - 6); }
    var svg = '';
    HORMONES.forEach(function (hm) {
      var line = '';
      for (t = 1, i = 0; t <= cl + 0.001; t += 0.25, i++) line += (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(hm.f(t, od)).toFixed(1);
      svg += '<path d="' + line + '" fill="none" stroke="' + hm.hex + '" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
    });
    var mx = X(Math.min(info.day, cl));
    svg += '<line x1="' + mx.toFixed(1) + '" y1="0" x2="' + mx.toFixed(1) + '" y2="' + H + '" style="stroke:var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    var bars = phaseLayout().map(function (p) {
      return '<i style="flex:' + (p.to - p.from + 1) + ';background:' + (p.key === info.phase ? PHASES[p.key].hex : PHASES[p.key].pale) + '"></i>';
    }).join('');
    var legend = HORMONES.map(function (hm) { return '<span><i style="background:' + hm.hex + '"></i>' + tr(hm.key) + '</span>'; }).join('');
    return '<section class="card hcard tap" data-act="hormones" role="button" tabindex="0" aria-label="' + tr('Your hormones') + '"><div class="hhead"><h2>' + tr('Your hormones') + '</h2><button class="goinglink" data-act="learn" data-k="going">' + tr('What’s likely going on') + ' ' + icon('chevR') + '</button></div><div class="legend">' + legend + '</div>' +
      '<div class="hwrap"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" class="hchart" role="img" aria-label="' + tr('Typical hormone levels across your cycle') + '">' + svg + '</svg>' +
      '<b class="mdot" style="left:' + (mx / W * 100).toFixed(2) + '%"></b></div><div class="hbars">' + bars + '</div>' +
      '<p class="hnote">' + tr(hormoneShortNote(info)) + '</p></section>';
  }
  function viewToday() {
    var info = cycleInfo(todayIso());
    var h = '<div class="banner">' + seasonIco() + '<h1>' + tr('Today') + '</h1><small>' + esc(longToday()) + '</small></div>';
    if (!info) {
      return h + '<div class="card setup">' + langPicker('margin-top:0') + '<h2 style="margin-top:20px">' + tr('When did your last period start?') + '</h2><p>' + tr('Add the first day and I will work out where you are in your cycle. You can change it any time.') + '</p>' +
        '<input type="date" id="firstStart" max="' + todayIso() + '" value="' + todayIso() + '">' +
        '<button class="btn" data-act="firstStart">' + tr('Save') + '</button></div>' +
        '<p class="quiet">' + tr('Your data stays on this device.') + '</p>' + navBar('today');
    }
    var T = PHASE_TEXT[info.phase], ph = PHASES[info.phase];
    h += '<section class="hero phase-hero"><div class="ph-top"><div class="ring">' + moonRing(info, '', true) + '</div><div class="phase-txt">' + phaseTxt(info) + '</div></div></section>';
    if (isHormonal()) h += '<p class="quiet hbc"><b>' + tr('Hormonal method:') + '</b> ' + tr('phases are only a rough guide.') + '</p>';
    var F = FOCUS[info.phase];
    h += '<section class="focus"><small>' + tr('Today’s focus') + '</small><h2>' + esc(tr(F[0])) + '<br>' + esc(tr(F[1])) + '</h2><div class="fbtns">' +
      [['Eat', 'bowl'], ['Move', 'pulse'], ['Sleep', 'moon'], ['Mind', 'heart']].map(function (b) {
        return '<button data-act="learn" data-k="do"><span>' + icon(b[1]) + '</span>' + tr(b[0]) + '</button>';
      }).join('') + '</div></section>';
    h += hormoneToday(info);
    return h + navBar('today');
  }

  function banner(small, title, backTo) {
    return '<div class="banner' + (backTo ? ' has-back' : '') + '">' + (backTo ? '' : seasonIco()) +
      (backTo ? '<button class="round-btn back-btn" data-act="go" data-v="' + backTo + '" aria-label="' + tr('Go back') + '">' + icon('back') + '</button>' : '') +
      '<h1>' + esc(tr(title)) + '</h1><small>' + esc(tr(small)) + '</small></div>';
  }
  function viewLog() {
    function row(i) {
      var sub = (i.pinned && i.sub) ? tr(i.sub) : lastLoggedText(i.id);
      if (ui.reorder && !i.pinned) return '<div class="big-row sortable" data-id="' + esc(i.id) + '"><span class="icon-tile ' + i.tile + '">' + icon(i.icon) + '</span><span><span class="t">' + esc(iname(i)) + '</span></span><button class="hide-btn" data-act="hide" data-id="' + esc(i.id) + '" aria-label="' + esc(tr('Hide from my list') + ': ' + iname(i)) + '">' + icon('minus') + '</button><button class="grip" data-grip="1" aria-label="' + esc(tr('Drag to reorder') + ': ' + iname(i)) + '">' + icon('grip') + '</button></div>';
      return '<button class="big-row" data-act="pick" data-id="' + esc(i.id) + '"' + (i.preset ? ' data-preset="1"' : '') + '><span class="icon-tile ' + i.tile + '">' + icon(i.icon) + '</span><span><span class="t">' + esc(iname(i)) + '</span><span class="s">' + esc(sub) + '</span></span>' +
        (i.kind === 'period' || i.kind === 'tap' ? '' : '<span class="chev">' + icon('chevR') + '</span>') + '</button>';
    }
    var pinned = db.issues.filter(function (i) { return i.pinned; });
    var yours = db.issues.filter(function (i) { return !i.pinned && !i.hidden; });
    var h = banner('Log', 'What’s worth noting?', 'today') +
      '<div class="section-h" style="color:var(--muted);font-weight:500">' + tr('Pinned') + '</div>' + pinned.map(function (i) { return i.kind === 'period' && activePeriodStart() ? flowCard() : row(i); }).join('');
    if (!yours.length) ui.reorder = false;
    h += '<div class="section-h section-row" style="color:var(--muted);font-weight:500"><span>' + tr('Your issues') + '</span>' + (yours.length ? '<button class="link-btn" data-act="reorder">' + (ui.reorder ? tr('Done') : tr('Edit')) + '</button>' : '') + '</div>';
    if (ui.reorder) h += '<p class="sub" style="margin:0 0 8px">' + tr('Drag the handles to reorder, or tap the minus to take an issue off your list.') + '</p>';
    if (!yours.length) h += '<p class="sub" style="margin:0 0 8px">' + tr('Nothing here yet. Tap Add to choose what you want to keep track of.') + '</p>';
    h += '<div id="sortList">' + yours.map(row).join('') + '</div>';
    h += '<button class="dashed" data-act="addPick">' + icon('plus') + ' ' + tr('Add an issue') + '</button>';
    return h;
  }

  var BRISTOL = [
    [1, 'Separate hard lumps', 'Constipated'],
    [2, 'Lumpy sausage', 'Leaning constipated'],
    [3, 'Sausage with cracks', 'Typical'],
    [4, 'Smooth, soft sausage', 'Typical'],
    [5, 'Soft blobs', 'Leaning loose'],
    [6, 'Mushy, ragged pieces', 'Loose'],
    [7, 'Watery, no solid pieces', 'Diarrhoea']
  ];
  function bristolArt(n) {
    var c = '#7A4A26', s;
    if (n === 1) s = '<circle cx="8" cy="12" r="4" fill="' + c + '"/><circle cx="22" cy="12" r="4" fill="' + c + '"/><circle cx="36" cy="12" r="4" fill="' + c + '"/>';
    else if (n === 2) s = '<rect x="4" y="6" width="36" height="12" rx="6" fill="' + c + '"/><path d="M12 6v12M22 6v12M31 6v12" stroke="#F4E6D7" stroke-width="2"/>';
    else if (n === 3) s = '<rect x="4" y="6" width="36" height="12" rx="6" fill="' + c + '"/><path d="M14 6l2 5M26 18l2-5" stroke="#F4E6D7" stroke-width="2"/>';
    else if (n === 4) s = '<rect x="4" y="6" width="36" height="12" rx="6" fill="' + c + '"/>';
    else if (n === 5) s = '<ellipse cx="9" cy="12" rx="5" ry="5" fill="' + c + '"/><ellipse cx="22" cy="12" rx="5" ry="5" fill="' + c + '"/><ellipse cx="35" cy="12" rx="5" ry="5" fill="' + c + '"/>';
    else if (n === 6) s = '<path d="M4 18c2-10 8-14 14-8 4-8 12-6 14 2 3-2 7 2 8 6z" fill="' + c + '"/>';
    else s = '<path d="M3 14c6-6 8 2 13-2s8 4 13 0 8 2 12-2v7H3z" fill="' + c + '" opacity=".8"/>';
    return '<svg viewBox="0 0 44 24" aria-hidden="true">' + s + '</svg>';
  }

  function calendarHtml(d) {
    var m = d.calMonth.split('-'), y = +m[0], mo = +m[1] - 1;
    var first = new Date(y, mo, 1), startOffset = (first.getDay() + 6) % 7;
    var days = new Date(y, mo + 1, 0).getDate(), t = todayIso();
    var thisMonth = t.slice(0, 7) === d.calMonth;
    var cells = DOWS.map(function (w) { return '<div class="dow">' + w + '</div>'; }).join('');
    for (var i = 0; i < startOffset; i++) cells += '<div></div>';
    for (var n = 1; n <= days; n++) {
      var ds = y + '-' + pad(mo + 1) + '-' + pad(n), cls = '', dis = ds > t;
      var end = d.end || (d.ongoing ? t : d.start);
      if (ds === d.start || ds === d.end) cls = 'sel';
      else if (d.start && ds > d.start && ds < end) cls = 'mid';
      if (ds === t && !cls) cls = 'today';
      cells += '<button class="' + cls + '" ' + (dis ? 'disabled' : 'data-act="day" data-d="' + ds + '"') + '>' + n + '</button>';
    }
    return '<div class="cal"><div class="cal-head"><button data-act="month" data-n="-1" aria-label="' + tr('Previous month') + '">' + icon('back') + '</button><span>' + cap(MONTHS[mo]) + ' ' + y + '</span>' +
      '<button data-act="month" data-n="1" ' + (thisMonth ? 'disabled' : '') + ' aria-label="' + tr('Next month') + '">' + icon('chevR') + '</button></div><div class="cal-grid">' + cells + '</div></div>';
  }
  function dayWord(s) {
    var n = diffDays(todayIso(), s);
    return n === 0 ? tr('Today') : n === 1 ? tr('Yesterday') : shortDate(s);
  }
  function whenText(d) {
    if (d.ongoing) return tr('{a} to now, ongoing', { a: shortDate(d.start) });
    if (!d.end || d.end === d.start) return dayWord(d.start);
    return tr('{a} to {b}', { a: shortDate(d.start), b: shortDate(d.end) });
  }
  function insightText(issue) {
    var cl = db.settings.cycleLength, since = addDays(todayIso(), -cl * 3);
    // Only speak of patterns once there is more than one cycle of data.
    if (diffDays(todayIso(), firstDataDate() || todayIso()) < cl) return '';
    var list = db.entries.filter(function (e) { return e.issueId === issue.id && e.start >= since; });
    if (!list.length) return '';
    var cycles = Math.max(1, Math.min(3, Math.ceil(diffDays(todayIso(), firstDataDate() || todayIso()) / cl) || 1));
    var durs = list.map(function (e) { return entryDays(e).length; });
    var lo = Math.min.apply(null, durs), hi = Math.max.apply(null, durs);
    var txt;
    if (issue.kind === 'bloat') {
      var totalDays = durs.reduce(function (a, b) { return a + b; }, 0);
      txt = tr('So far: {n} ' + (totalDays === 1 ? 'day' : 'days') + ' in {c} ' + (cycles === 1 ? 'cycle' : 'cycles'), { n: totalDays, c: cycles });
      var pre = list.filter(function (e) { var c = cycleInfo(e.start); return c && c.rawDay > cl - 7; }).length;
      if (db.periodStarts.length && pre / list.length >= 0.6) txt += tr(', mostly before your period');
    } else {
      txt = tr('So far: {n} ' + (list.length === 1 ? 'time' : 'times') + ' in {c} ' + (cycles === 1 ? 'cycle' : 'cycles') + ', usually {r}', { n: list.length, c: cycles, r: tn('{n} day', '{n} days', hi, { n: lo === hi ? lo : lo + '–' + hi }) });
    }
    return '<div class="insight">' + esc(txt) + '</div>';
  }

  function historyCard(issue) {
    var list = db.entries.filter(function (e) { return e.issueId === issue.id; }).sort(function (a, b) { return a.start < b.start ? 1 : a.start > b.start ? -1 : 0; });
    if (!list.length) return '<div class="last-card"><b>' + tr('First time logging this') + '</b><span>' + tr('Next time you will see your history here.') + '</span></div>';
    var l = list[0], last = l.end || todayIso(), n = diffDays(todayIso(), last);
    var ago = n <= 0 ? tr('Today') : n === 1 ? tr('Yesterday') : tr('{n} days ago', { n: n });
    var head = (n <= 0 && !l.end) ? tr('Still going since {d}', { d: shortDate(l.start) }) : tr('Last time: {ago}', { ago: ago.toLowerCase() });
    var rows = list.slice(0, 3).map(function (e) {
      var dt = e.end && e.end !== e.start ? tr('{a} to {b}', { a: shortDate(e.start), b: shortDate(e.end) }) : shortDate(e.start);
      return '<li><span>' + esc(dt) + '</span><em>' + esc(describeEntry(e).detail || '—') + '</em></li>';
    }).join('');
    return '<div class="last-card"><b>' + esc(head) + '</b><ul>' + rows + '</ul><button class="link-btn last-all" data-act="history">' + tr('View all') + '</button></div>';
  }
  function viewIssue() {
    var d = ui.draft, issue = issueById(d.issueId);
    var h = d.editId ? banner('Edit', iname(issue), 'history') : banner('Log', iname(issue), 'log');
    if (!d.editId) h += insightText(issue);
    if (!d.editId && issue.kind !== 'period') h += historyCard(issue);

    if (issue.kind === 'poop') {
      h += '<button class="btn-outline warn ' + (d.noPoo ? 'on' : '') + '" style="margin-top:18px" data-act="noPoo">' + (d.noPoo ? '✓ ' : '') + tr('I didn’t poo') + '</button>';
    }
    if (issue.kind === 'poop' && !d.noPoo) {
      h += '<div class="label">' + tr('What did it look like?') + '</div>';
      h += BRISTOL.map(function (b) { return '<button class="bristol t-' + ({ 1: 'red', 2: 'yellow', 3: 'green', 4: 'green', 5: 'yellow', 6: 'red', 7: 'red' }[b[0]]) + ' ' + (d.bristol === b[0] ? 'on' : '') + '" data-act="bristol" data-n="' + b[0] + '"><span class="art">' + bristolArt(b[0]) + '</span><span><span class="n">' + tr(b[1]) + '</span><span class="d">' + tr(b[2]) + '</span></span></button>'; }).join('');
    }
    if (issue.where && issue.where.length) {
      h += '<div class="label">' + tr(issue.whereLabel || 'Where') + '</div><div class="opts">' + issue.where.map(function (w) { return '<button class="opt ' + (d.where === w ? 'on' : '') + '" data-act="where" data-w="' + esc(w) + '">' + esc(tr(w)) + '</button>'; }).join('') + '</div>';
    }
    if (issue.symptoms && issue.symptoms.length) {
      h += '<div class="label">' + tr('What are you feeling? Pick any') + '</div><div class="opts">' + issue.symptoms.map(function (s) { return '<button class="opt ' + (d.symptoms.indexOf(s) !== -1 ? 'on' : '') + '" data-act="symptom" data-s="' + esc(s) + '">' + esc(tr(s)) + '</button>'; }).join('') + '</div>';
    }
    if (issue.kind === 'pain' || issue.kind === 'custom' || issue.kind === 'gut' || issue.kind === 'seizure') {
      var word = strengthWord(d.strength);
      h += '<div class="strong-label"><span>' + (issue.kind === 'pain' ? tr('How bad is the pain') : issue.kind === 'seizure' ? tr('How severe') : tr('How strong')) + '</span><b id="strengthLabel">' + word + '</b></div>';
      h += '<div class="slider-wrap"><div class="bubble" id="bubble" style="--v:' + d.strength + '">' + d.strength + '</div>' +
        '<input type="range" class="slider" min="0" max="10" step="1" value="' + d.strength + '" data-range="strength" aria-label="' + tr('Strength from 0 to 10') + '"></div>';
      h += '<div class="scale-cap"><span>' + (issue.kind === 'pain' ? tr('No pain') : issue.kind === 'seizure' ? tr('Mild') : tr('None')) + '</span><span>' + tr('Worst ever') + '</span></div>';
    }
    if (issue.kind === 'bloat') {
      h += '<div class="label">' + tr('How bloated') + '</div><div class="scale scale3">' + [[1, 'Mild'], [2, 'Noticeable'], [3, 'Heavy']].map(function (o) { return '<button class="opt ' + (d.bloat === o[0] ? 'on' : '') + '" data-act="bloat" data-n="' + o[0] + '">' + tr(o[1]) + '</button>'; }).join('') + '</div>';
    }
    h += '<div class="label" style="margin-bottom:4px">' + tr('When') + '</div><div class="when-row"><div class="when">' + esc(whenText(d)) + '</div>' +
      '<button class="link-btn" data-act="toggleCal">' + (d.showCal ? tr('Done') : tr('Change date or range')) + '</button></div>';
    if (d.showCal) h += '<p class="sub" style="margin:2px 0 0">' + tr('Tap a day. Tap a later day to make it a range.') + '</p>' + calendarHtml(d);
    if (issue.kind === 'seizure') {
      h += '<div class="label">' + tr('Start time') + '</div><input type="time" data-input="time" value="' + esc(d.time || '') + '">';
      h += '<div class="label">' + tr('Duration') + '</div><div class="dur-row">' +
        '<label><input type="number" inputmode="numeric" min="0" max="999" data-input="durMin" placeholder="0" value="' + esc(d.durMin || '') + '"><span>' + tr('Minutes') + '</span></label></div>';
    }
    h += '<div class="label">' + tr('Note for yourself') + '</div><textarea data-input="note" placeholder="' + esc(tr('What you ate, stress, travel, anything')) + '">' + esc(d.note) + '</textarea>';
    h += '<button class="btn" data-act="saveEntry">' + tr('Save') + '</button>';
    return h;
  }

  function viewAddPick() {
    var avail = db.issues.filter(function (i) { return !i.pinned && i.hidden; });
    var h = banner('Log', 'Add an issue', 'log') +
      '<p class="sub">' + tr('Choose what you want to keep track of. You can take any of them off your list again with Edit.') + '</p>';
    if (!avail.length) return h + '<div class="card empty"><p>' + tr('Everything is already on your list.') + '</p></div>';
    return h + avail.map(function (i) {
      return '<button class="big-row" data-act="unhide" data-id="' + esc(i.id) + '"><span class="icon-tile ' + i.tile + '">' + icon(i.icon) + '</span><span><span class="t">' + esc(iname(i)) + '</span>' + (i.sub ? '<span class="s">' + esc(tr(i.sub)) + '</span>' : '') + '</span><span class="chev">' + icon('plus') + '</span></button>';
    }).join('');
  }
  function viewAddIssue() {
    var d = ui.draft;
    var tiles = ISSUE_TILES;
    return banner('Log', 'Add an issue', 'log') +
      '<p class="sub">' + tr('For something that is not in the list. It will then stay there for next time.') + '</p>' +
      '<div class="label" style="margin-top:6px">' + tr('Name') + '</div><input type="text" data-input="name" maxlength="40" placeholder="' + esc(tr('e.g. Headache')) + '" value="' + esc(d.name) + '">' +
      '<div class="label">' + tr('Icon') + '</div><div class="icon-pick">' + tiles.map(function (t, i) { return '<button class="' + (d.tileIdx === i ? 'on' : '') + '" data-act="tile" data-n="' + i + '" aria-label="' + tl(t[2]) + '"><span class="icon-tile ' + t[1] + '">' + icon(t[0]) + '</span><span class="lbl">' + tl(t[2]) + '</span></button>'; }).join('') + '</div>' +
      '<button class="btn" data-act="saveIssue">' + tr('Add issue') + '</button>';
  }
  var ISSUE_TILES = [['headache', 'tile-yellow', 'Head'], ['neck', 'tile-yellow', 'Neck'], ['spine', 'tile-yellow', 'Back'], ['lungs', 'tile-blue', 'Chest'], ['heart', 'tile-pink', 'Heart'],
    ['breast', 'tile-pink', 'Breast'], ['gut', 'tile-lilac', 'Gut'], ['uterus', 'tile-pink', 'Womb'], ['bladder', 'tile-blue', 'Bladder'], ['eye', 'tile-orange', 'Eyes']];

  var BC = [
    ['none', 'No method', 'Natural cycle', 'Cycle phases and phase-based tips work as shown.'],
    ['combined', 'Combined pill', 'Hormonal method', 'Hormones keep ovulation quiet, so phases are only a rough guide. The monthly bleed is a withdrawal bleed.'],
    ['progestin', 'Progestin-only pill', 'Hormonal method', 'Ovulation and bleeding can vary a lot, so phases are only a rough guide.'],
    ['patch', 'Patch or ring', 'Hormonal method', 'Hormones keep ovulation quiet, so phases are only a rough guide.'],
    ['hiud', 'Hormonal IUD', 'Hormonal method', 'Bleeding often gets lighter or stops. Phases are only a rough guide.'],
    ['copper', 'Copper IUD', 'Natural cycle', 'Your hormones are not changed, so phases and tips work as shown. Periods can be heavier.'],
    ['implant', 'Implant', 'Hormonal method', 'Bleeding can be irregular, so phases are only a rough guide.'],
    ['injection', 'Injection', 'Hormonal method', 'Bleeding often becomes irregular or stops. Phases are only a rough guide.'],
    ['other', 'Other or not sure', 'Rough guide', 'Phases are shown as a rough guide.']
  ];
  function langPicker(style) {
    return '<div class="label" style="' + (style || '') + '">' + tr('Language and seasonal produce') + '</div><div class="lang-row">' +
      '<button class="opt ' + (lang === 'en' ? 'on' : '') + '" data-act="setLang" data-l="en" aria-label="English, Dutch seasonal produce" aria-pressed="' + (lang === 'en') + '">EN / NL</button>' +
      '<button class="opt ' + (lang === 'it' ? 'on' : '') + '" data-act="setLang" data-l="it" aria-label="Italiano, prodotti di stagione italiani" aria-pressed="' + (lang === 'it') + '">IT / IT</button></div>';
  }
  function viewSettings() {
    var s = db.settings, cur = BC.filter(function (b) { return b[0] === s.birthControl; })[0] || BC[0];
    var h = banner('Your cycle and data', 'Settings') +
      langPicker('margin-top:14px') +
      '<div class="label">' + tr('Your cycle') + '</div><div class="stepper-card">' +
      '<div class="stepper"><span>' + tr('Cycle length') + '</span><span class="ctl"><button data-act="step" data-k="cycleLength" data-n="-1" aria-label="' + tr('Shorter') + '">−</button><span>' + tr('{n} days', { n: s.cycleLength }) + '</span><button data-act="step" data-k="cycleLength" data-n="1" aria-label="' + tr('Longer') + '">+</button></span></div>' +
      '<div class="stepper"><span>' + tr('Period length') + '</span><span class="ctl"><button data-act="step" data-k="periodLength" data-n="-1" aria-label="' + tr('Shorter') + '">−</button><span>' + tr('{n} days', { n: s.periodLength }) + '</span><button data-act="step" data-k="periodLength" data-n="1" aria-label="' + tr('Longer') + '">+</button></span></div></div>';
    h += '<div class="label">' + tr('Birth control') + '</div>';
    h += '<button class="bc-row ' + (ui.bcOpen ? 'open' : '') + '" data-act="bcToggle" aria-expanded="' + (ui.bcOpen ? 'true' : 'false') + '"><span>' + tr(cur[1]) + '</span>' + icon('chevR') + '</button>';
    if (ui.bcOpen) h += '<div style="margin-top:10px">' + BC.map(function (b) { return '<button class="radio ' + (s.birthControl === b[0] ? 'on' : '') + '" data-act="bc" data-v="' + b[0] + '"><i></i>' + tr(b[1]) + '</button>'; }).join('') + '</div>';
    h += '<div class="note-card"><div class="small">' + tr('What changes in the app') + '</div><span class="chip">' + tr(cur[2]) + '</span><p>' + tr(cur[3]) + '</p></div>';
    h += '<div class="label">' + tr('Last period started') + '</div>';
    var ls = db.periodStarts.slice().sort().pop() || '';
    h += '<input type="date" id="lastStart" max="' + todayIso() + '" value="' + ls + '"><button class="btn secondary" data-act="saveLastStart">' + tr('Update date') + '</button>';
    h += '<div class="label">' + tr('Your data') + '</div><p class="sub">' + tr('Everything is stored only on this device. Make a backup now and then, because clearing browser data would erase it.') + '</p>' +
      '<button class="btn secondary" data-act="importNotes">' + tr('Import data') + '</button>' +
      '<button class="btn secondary" data-act="export">' + tr('Download backup') + '</button>' +
      '<button class="btn danger" data-act="wipe">' + tr('Delete all my data') + '</button>';
    return h + navBar('settings');
  }

  function daysIn(issueId, days) {
    var set = {};
    db.entries.forEach(function (e) { if (e.issueId === issueId) entryDays(e).forEach(function (d) { set[d] = 1; }); });
    return days.filter(function (d) { return set[d]; }).length;
  }
  function monthDays(ym) {
    var n = new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(), out = [];
    for (var i = 1; i <= n; i++) out.push(ym + '-' + pad(i));
    return out;
  }
  function shiftMonth(ym, n) {
    var d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function patHeader(active) {
    return '<div class="banner pat-banner">' + seasonIco() + '<h1>' + tr('Patterns') + '</h1></div>' +
      '<div class="seg" role="tablist">' +
      ['patterns', 'history'].map(function (v) {
        return '<button role="tab" class="' + (active === v ? 'on' : '') + '" aria-selected="' + (active === v) + '" data-act="go" data-v="' + v + '">' + tr(v === 'patterns' ? 'Overview' : 'History') + '</button>';
      }).join('') + '</div>';
  }
  function phaseOn(d) {
    var ci = cycleInfo(d);
    if (!ci) return null;
    if (d > todayIso() || ci.late) {
      var cl = db.settings.cycleLength, n = diffDays(d, ci.start);
      return phaseOfDay((n % cl) + 1);
    }
    return ci.phase;
  }
  function dayStrengths(issueId) {
    var map = {};
    db.entries.forEach(function (e) {
      if (e.issueId !== issueId) return;
      var v = typeof e.strength === 'number' ? e.strength : (e.level || 1) * 3;
      entryDays(e).forEach(function (d) { if (map[d] === undefined || map[d] < v) map[d] = v; });
    });
    return map;
  }
  function smoothPath(pts, lo, hi) {
    if (pts.length < 2) return '';
    function cl(y) { return Math.max(lo, Math.min(hi, y)); }
    var d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += ' C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + cl(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ',' +
        (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + cl(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ',' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
    }
    return d;
  }
  function patCalendar(ym, t, offset, all) {
    var cells = DOWS.map(function (w) { return '<div class="dow">' + w + '</div>'; }).join('');
    for (var b = 0; b < offset; b++) cells += '<div></div>';
    all.forEach(function (d, i) {
      var ph = phaseOn(d), cls = 'pday' + (d === t ? ' today' : '') + (d > t ? ' future' : '');
      cells += '<div class="' + cls + '"' + (ph ? ' style="background:' + PHASES[ph].pale + (d > t ? ';opacity:.65' : '') + '"' : '') + ' title="' + shortDate(d) + (ph ? ' · ' + pl(ph) : '') + '">' + (i + 1) + '</div>';
    });
    var legend = ['period', 'follicular', 'ovulation', 'luteal'].map(function (k) { return '<span><i style="background:' + PHASES[k].hex + '33;border-color:' + PHASES[k].hex + '"></i>' + pl(k) + '</span>'; }).join('');
    return '<div class="pgrid pcal">' + cells + '</div><div class="hlegend phlegend">' + legend + '</div>';
  }
  function patChart(issues, all, t, colors) {
    var W = 340, H = 210, L = 30, R = 8, T = 8, B = 26, pw = W - L - R, ph = H - T - B, n = all.length;
    function X(i) { return L + (n > 1 ? i / (n - 1) : 0) * pw; }
    function Y(v) { return T + ph - v / 10 * ph; }
    var bands = '', i = 0;
    while (i < n) {
      var p = phaseOn(all[i]), j = i;
      while (j + 1 < n && phaseOn(all[j + 1]) === p) j++;
      var x0 = i === 0 ? L : (X(i) + X(i - 1)) / 2, x1 = j === n - 1 ? L + pw : (X(j) + X(j + 1)) / 2;
      bands += '<rect x="' + x0.toFixed(1) + '" y="' + T + '" width="' + (x1 - x0).toFixed(1) + '" height="' + ph + '" fill="' + (p ? PHASES[p].pale : '#EFE9E2') + '" fill-opacity="0.55"/>';
      i = j + 1;
    }
    var grid = '<line x1="' + L + '" x2="' + (L + pw) + '" y1="' + Y(5) + '" y2="' + Y(5) + '" stroke="#9a929f" stroke-dasharray="3 3" stroke-width="1" opacity=".6"/>';
    var ylab = [0, 5, 10].map(function (v) { return '<text x="' + (L - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>'; }).join('');
    var xlab = [1, 8, 15, 22, n].map(function (d) { return '<text x="' + X(d - 1).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (d === n ? 'end' : d === 1 ? 'start' : 'middle') + '">' + d + '</text>'; }).join('');
    var lines = issues.map(function (x, idx) {
      var m = dayStrengths(x.id), pts = [];
      all.forEach(function (d, k) { if (d <= t) pts.push([X(k), Y(m[d] || 0)]); });
      if (pts.length === 1) return '<circle cx="' + pts[0][0] + '" cy="' + pts[0][1] + '" r="3" fill="' + colors[idx % colors.length] + '"/>';
      return '<path d="' + smoothPath(pts, Y(10), Y(0)) + '" fill="none" stroke="' + colors[idx % colors.length] + '" stroke-width="2.5" stroke-linecap="round"' + (idx % 5 === 4 ? ' stroke-dasharray="1 5"' : '') + '/>';
    }).join('');
    var legend = issues.map(function (x, idx) { return '<span><i style="background:' + colors[idx % colors.length] + '"></i>' + esc(iname(x)) + '</span>'; }).join('');
    return '<section class="card pchart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + tr('Symptom strength over the month') + '"><g class="axis">' + bands + grid + ylab + xlab + '</g>' + lines + '</svg><div class="clegend">' + legend + '</div></section>';
  }
  function patHeat(issues, all, t, first) {
    var n = all.length, strip = '<div class="hm-row"><span class="hm-name"></span><div class="hm-cells" style="grid-template-columns:repeat(' + n + ',1fr)">' +
      all.map(function (d) { var p = phaseOn(d); return '<i class="hm-ph" style="background:' + (p ? PHASES[p].hex : '#D8D2CB') + '"></i>'; }).join('') + '</div></div>';
    var rows = issues.map(function (x) {
      var lv = dayLevels(x.id);
      return '<div class="hm-row"><span class="hm-name">' + esc(iname(x)) + '</span><div class="hm-cells" style="grid-template-columns:repeat(' + n + ',1fr)">' +
        all.map(function (d) { var c = d > t || d < first ? 'x' : (lv[d] || 0); return '<i class="hm l' + c + '" title="' + shortDate(d) + '"></i>'; }).join('') + '</div></div>';
    }).join('');
    var xl = '<div class="hm-row"><span class="hm-name"></span><div class="hm-x" style="grid-template-columns:repeat(' + n + ',1fr)">' + [1, 8, 15, 22, n].map(function (d) { return d === n ? '<span style="grid-column:' + (n - 2) + '/span 3;justify-self:end">' + d + '</span>' : '<span style="grid-column:' + d + '/span 3;justify-self:start">' + d + '</span>'; }).join('') + '</div></div>';
    return '<section class="card hmap">' + strip + rows + xl + '<div class="hmlegend"><span>' + tr('Less') + '</span><i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><span>' + tr('More') + '</span></div>' + '</section>';
  }
  function viewPatterns() {
    var t = todayIso(), first = firstDataDate();
    var h = patHeader('patterns');
    if (!first || !db.entries.length) {
      return h + '<div class="card empty"><h2>' + tr('No patterns yet') + '</h2><p>' + tr('Log a few days with the + button and your patterns will show up here.') + '</p></div>' + navBar('patterns');
    }
    var cur = t.slice(0, 7), ym = ui.patMonth || cur;
    if (ym > cur) ym = cur;
    var firstYm = first.slice(0, 7);
    if (ym < firstYm) ym = firstYm;
    var all = monthDays(ym);
    var days = all.filter(function (d) { return d <= t && d >= first; }), N = days.length;
    var prevAll = monthDays(shiftMonth(ym, -1)), comparable = first <= prevAll[0];
    var offset = (new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).getDay() + 6) % 7;
    var dows = DOWS.map(function (w) { return '<div class="dow">' + w + '</div>'; }).join('');
    var colors = ['#B04F1E', '#4B4BA0', '#3F7A63', '#8B3A5A', '#B8862F', '#1F4A78'];

    h += '<div class="cal-head standalone"><span>' + cap(MONTHS[+ym.slice(5, 7) - 1]) + ' ' + ym.slice(0, 4) + '</span><span class="cal-nav">' +
      '<button class="round-nav" data-act="patMonth" data-n="-1" ' + (ym <= firstYm ? 'disabled' : '') + ' aria-label="' + tr('Previous month') + '">' + icon('back') + '</button>' +
      '<button class="round-nav" data-act="patMonth" data-n="1" ' + (ym >= cur ? 'disabled' : '') + ' aria-label="' + tr('Next month') + '">' + icon('chevR') + '</button></span></div>' +
      '<section class="card">' + patCalendar(ym, t, offset, all) + '</section>';
    var loggedIds = {};
    db.entries.forEach(function (e) { loggedIds[e.issueId] = 1; });
    var chartIssues = db.issues.filter(function (x) { return x.kind !== 'period' && x.kind !== 'poop' && loggedIds[x.id]; });
    if (chartIssues.length) { h += patChart(chartIssues, all, t, colors); h += patHeat(chartIssues, all, t, first); }
    return h + navBar('patterns');
  }

  function describeEntry(e) {
    var iss = issueById(e.issueId), bits = [];
    if (e.symptoms && e.symptoms.length) bits.push(e.symptoms.map(function (z) { return tr(z); }).join(', '));
    if (e.where) bits.push(tr(e.where));
    if (e.time) bits.push(e.time);
    if (e.durationSec) bits.push(Math.floor(e.durationSec / 60) ? Math.floor(e.durationSec / 60) + ' min' + (e.durationSec % 60 ? ' ' + e.durationSec % 60 + ' s' : '') : e.durationSec + ' s');
    if (e.noPoo) bits.push(tr('Didn’t poo'));
    else if (e.bristol) bits.push(tr('Type {n}: {name}', { n: e.bristol, name: tr(BRISTOL[e.bristol - 1][1]) }));
    if (e.bloat) bits.push(tr(['', 'Mild', 'Noticeable', 'Heavy'][e.bloat]));
    if (typeof e.strength === 'number') bits.push(e.strength + '/10');
    return { title: iss ? iname(iss) : tr('Deleted issue'), detail: bits.join(' · ') };
  }
  function viewEditPeriod() {
    var dr = ui.draft || {};
    if (dr.kind === 'flow' || dr.kind === 'end') {
      var hh = banner('Edit', dr.kind === 'flow' ? 'Period flow' : 'Period ended', 'history');
      if (dr.kind === 'flow') hh += '<div class="label">' + tr('How strong was it?') + '</div><div class="scale scale3">' + FLOW.map(function (f, i) { return '<button class="opt ' + (dr.n === i + 1 ? 'on' : '') + '" data-act="flowPick" data-n="' + (i + 1) + '">' + tr(f) + '</button>'; }).join('') + '</div>';
      return hh + '<div class="label">' + tr('Date') + '</div><input type="date" id="periodDate" max="' + todayIso() + '" value="' + esc(dr.date || '') + '">' +
        '<button class="btn" data-act="' + (dr.kind === 'flow' ? 'saveFlowEdit' : 'saveEndEdit') + '">' + tr('Save') + '</button>';
    }
    var old = ui.draft && ui.draft.editPeriod;
    return banner('Edit', 'Period started', 'history') +
      '<div class="label">' + tr('Date') + '</div><input type="date" id="periodDate" max="' + todayIso() + '" value="' + esc(old || '') + '">' +
      '<button class="btn" data-act="savePeriod">' + tr('Save') + '</button>';
  }
  function viewHistory() {
    var rows = [];
    db.entries.forEach(function (e) { rows.push({ type: 'entry', date: e.start, e: e }); });
    db.periodStarts.forEach(function (s) { rows.push({ type: 'period', date: s }); });
    Object.keys(db.periodFlow).forEach(function (d) { rows.push({ type: 'flow', date: d }); });
    db.periodEnds.forEach(function (d) { rows.push({ type: 'periodEnd', date: d }); });
    rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var h = patHeader('history');
    if (!rows.length) return h + '<div class="card empty"><p>' + tr('Nothing logged yet.') + '</p></div>' + navBar('history');
    function dayHead(ds) {
      var d = parse(ds), n = diffDays(todayIso(), ds);
      var full = cap(WEEKDAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + (ds.slice(0, 4) !== todayIso().slice(0, 4) ? ' ' + d.getFullYear() : '');
      return '<h2 class="hist-day">' + (n === 0 || n === 1 ? '<b>' + esc(dayWord(ds)) + '</b><span>' + esc(full) + '</span>' : '<b>' + esc(full) + '</b>') + '</h2>';
    }
    var lastDay = null;
    return h + rows.map(function (r) {
      var title, detail, when, note = '', key, edit, head = '';
      if (r.date !== lastDay) { head = dayHead(r.date); lastDay = r.date; }
      if (r.type === 'period') { title = tr('Period started'); detail = ''; when = shortDate(r.date); key = 'data-act="delPeriod" data-d="' + r.date + '"'; edit = 'data-act="editPeriod" data-d="' + r.date + '"'; }
      else if (r.type === 'flow') { title = tr('Period flow'); detail = tr(FLOW[db.periodFlow[r.date] - 1] || 'Medium'); when = shortDate(r.date); key = 'data-act="delFlow" data-d="' + r.date + '"'; edit = 'data-act="editFlow" data-d="' + r.date + '"'; }
      else if (r.type === 'periodEnd') { title = tr('Period ended'); detail = ''; when = shortDate(r.date); key = 'data-act="delEnd" data-d="' + r.date + '"'; edit = 'data-act="editEnd" data-d="' + r.date + '"'; }
      else {
        var d = describeEntry(r.e); title = d.title; detail = d.detail; note = r.e.note || '';
        when = whenText({ start: r.e.start, end: r.e.end, ongoing: !r.e.end }); key = 'data-act="delEntry" data-id="' + r.e.id + '"'; edit = 'data-act="editEntry" data-id="' + r.e.id + '"';
      }
      var multi = r.type === 'entry' && (!r.e.end || r.e.end !== r.e.start), sub = (multi ? when : '') + (multi && detail ? ' · ' : '') + detail;
      return head + '<div class="hist"><div class="hist-main"><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + (note ? '<em>' + esc(note) + '</em>' : '') + '</div>' +
        '<button class="hist-edit" ' + edit + ' aria-label="' + esc(tr('Edit {title} from {when}', { title: title, when: when })) + '">' + icon('pencil') + '</button>' +
        '<button class="hist-del" ' + key + ' aria-label="' + esc(tr('Delete {title} from {when}', { title: title, when: when })) + '">' + icon('trash') + '</button></div>';
    }).join('') + navBar('history');
  }

  /* ---------- Eat: seasonal produce (grown in the Netherlands) ---------- */
  var VEG_ALL = ['mushrooms'];
  var SEASON = {
    1: { veg: ['kale', 'Brussels sprouts', 'chicory', 'leek', 'red cabbage', 'white cabbage', 'savoy cabbage', 'carrot', 'parsnip', 'celeriac', 'beetroot', 'onion', 'salsify', "lamb's lettuce"], fruit: ['apple', 'pear'] },
    2: { veg: ['kale', 'Brussels sprouts', 'chicory', 'leek', 'red cabbage', 'white cabbage', 'savoy cabbage', 'carrot', 'parsnip', 'celeriac', 'beetroot', 'onion', 'salsify', "lamb's lettuce"], fruit: ['apple', 'pear'] },
    3: { veg: ['chicory', 'leek', 'red cabbage', 'white cabbage', 'carrot', 'parsnip', 'celeriac', 'beetroot', 'onion', "lamb's lettuce", 'spinach'], fruit: ['apple', 'pear'] },
    4: { veg: ['spinach', 'radish', 'spring onion', 'lettuce', "lamb's lettuce", 'leek', 'carrot', 'white asparagus'], fruit: ['rhubarb', 'apple'] },
    5: { veg: ['white asparagus', 'green asparagus', 'spinach', 'radish', 'lettuce', 'spring onion', 'new potatoes', 'sorrel'], fruit: ['strawberry', 'rhubarb'] },
    6: { veg: ['green asparagus', 'peas', 'broad beans', 'courgette', 'cucumber', 'tomato', 'lettuce', 'radish', 'spinach', 'new potatoes', 'kohlrabi', 'cauliflower', 'broccoli', 'fennel', 'spring onion'], fruit: ['strawberry', 'cherry', 'raspberry', 'gooseberry', 'redcurrant', 'rhubarb'] },
    7: { veg: ['courgette', 'cucumber', 'tomato', 'bell pepper', 'aubergine', 'green beans', 'peas', 'cauliflower', 'broccoli', 'fennel', 'beetroot', 'carrot', 'lettuce', 'kohlrabi', 'new potatoes'], fruit: ['strawberry', 'raspberry', 'blueberry', 'cherry', 'redcurrant', 'blackcurrant', 'gooseberry'] },
    8: { veg: ['tomato', 'courgette', 'bell pepper', 'aubergine', 'cucumber', 'sweetcorn', 'green beans', 'broccoli', 'cauliflower', 'fennel', 'lettuce', 'beetroot', 'carrot', 'onion', 'leek', 'celery'], fruit: ['plum', 'blackberry', 'blueberry', 'raspberry', 'redcurrant', 'blackcurrant', 'elderberry', 'apple', 'pear'] },
    9: { veg: ['pumpkin', 'sweetcorn', 'tomato', 'bell pepper', 'aubergine', 'courgette', 'broccoli', 'cauliflower', 'savoy cabbage', 'red cabbage', 'white cabbage', 'leek', 'celeriac', 'beetroot', 'carrot', 'onion', 'fennel', 'green beans', 'lettuce'], fruit: ['apple', 'pear', 'plum', 'grapes', 'blackberry', 'raspberry', 'blueberry', 'elderberry'] },
    10: { veg: ['pumpkin', 'Brussels sprouts', 'red cabbage', 'white cabbage', 'savoy cabbage', 'leek', 'celeriac', 'beetroot', 'carrot', 'parsnip', 'chicory', 'fennel', 'cauliflower', 'broccoli', "lamb's lettuce", 'salsify'], fruit: ['apple', 'pear', 'quince', 'grapes', 'medlar'] },
    11: { veg: ['kale', 'Brussels sprouts', 'pumpkin', 'red cabbage', 'white cabbage', 'savoy cabbage', 'leek', 'celeriac', 'parsnip', 'beetroot', 'carrot', 'chicory', 'salsify', "lamb's lettuce", 'onion', 'cauliflower'], fruit: ['apple', 'pear'] },
    12: { veg: ['kale', 'Brussels sprouts', 'pumpkin', 'red cabbage', 'white cabbage', 'savoy cabbage', 'leek', 'celeriac', 'parsnip', 'beetroot', 'carrot', 'chicory', 'salsify', "lamb's lettuce", 'onion'], fruit: ['apple', 'pear'] }
  };
  /* Italian seasonal produce, used when the language is Italian. */
  var SEASON_IT = {
    1: { veg: ['cauliflower', 'broccoli', 'kale', 'savoy cabbage', 'red cabbage', 'white cabbage', 'fennel', 'carrot', 'radicchio', 'chicory', 'spinach', 'chard', 'leek', 'celery', 'pumpkin', 'beetroot', 'cardoon'], fruit: ['orange', 'mandarin', 'clementine', 'lemon', 'grapefruit', 'kiwi', 'apple', 'pear'] },
    2: { veg: ['cauliflower', 'broccoli', 'kale', 'savoy cabbage', 'fennel', 'carrot', 'radicchio', 'chicory', 'spinach', 'chard', 'leek', 'celery', 'artichoke', 'beetroot', 'cardoon'], fruit: ['orange', 'blood orange', 'mandarin', 'clementine', 'lemon', 'grapefruit', 'kiwi', 'apple', 'pear'] },
    3: { veg: ['artichoke', 'spinach', 'chard', 'fennel', 'radicchio', 'leek', 'carrot', 'cauliflower', 'broccoli', 'green asparagus', 'peas', 'lettuce', 'spring onion', 'radish'], fruit: ['orange', 'blood orange', 'lemon', 'grapefruit', 'kiwi', 'apple', 'pear'] },
    4: { veg: ['green asparagus', 'artichoke', 'peas', 'broad beans', 'spinach', 'chard', 'lettuce', 'radish', 'spring onion', 'fennel', 'carrot', 'new potatoes'], fruit: ['strawberry', 'loquat', 'orange', 'lemon', 'kiwi', 'apple'] },
    5: { veg: ['green asparagus', 'artichoke', 'peas', 'broad beans', 'courgette', 'lettuce', 'radish', 'spring onion', 'spinach', 'chard', 'fennel', 'new potatoes', 'cucumber'], fruit: ['strawberry', 'cherry', 'apricot', 'loquat'] },
    6: { veg: ['courgette', 'tomato', 'cucumber', 'bell pepper', 'aubergine', 'green beans', 'peas', 'lettuce', 'carrot', 'fennel', 'new potatoes', 'chard', 'spring onion'], fruit: ['cherry', 'apricot', 'peach', 'nectarine', 'strawberry', 'watermelon', 'melon', 'plum', 'raspberry', 'blueberry'] },
    7: { veg: ['tomato', 'courgette', 'aubergine', 'bell pepper', 'cucumber', 'green beans', 'lettuce', 'carrot', 'chard', 'sweetcorn', 'onion'], fruit: ['peach', 'nectarine', 'apricot', 'watermelon', 'melon', 'plum', 'fig', 'blackberry', 'blueberry', 'raspberry', 'grapes'] },
    8: { veg: ['tomato', 'aubergine', 'bell pepper', 'courgette', 'cucumber', 'green beans', 'sweetcorn', 'carrot', 'lettuce', 'chard', 'onion'], fruit: ['peach', 'nectarine', 'watermelon', 'melon', 'fig', 'plum', 'grapes', 'blackberry', 'pear'] },
    9: { veg: ['tomato', 'aubergine', 'bell pepper', 'pumpkin', 'green beans', 'courgette', 'fennel', 'chard', 'spinach', 'carrot', 'celery', 'sweetcorn', 'broccoli', 'cauliflower'], fruit: ['grapes', 'fig', 'apple', 'pear', 'plum', 'melon', 'peach', 'pomegranate', 'blackberry'] },
    10: { veg: ['pumpkin', 'cauliflower', 'broccoli', 'fennel', 'chard', 'spinach', 'radicchio', 'chicory', 'savoy cabbage', 'kale', 'celery', 'carrot', 'beetroot', 'leek'], fruit: ['apple', 'pear', 'grapes', 'pomegranate', 'persimmon', 'chestnut', 'quince', 'kiwi', 'fig'] },
    11: { veg: ['pumpkin', 'cauliflower', 'broccoli', 'fennel', 'chard', 'spinach', 'radicchio', 'chicory', 'savoy cabbage', 'kale', 'celery', 'carrot', 'beetroot', 'leek', 'cardoon', 'white cabbage', 'red cabbage'], fruit: ['apple', 'pear', 'persimmon', 'kiwi', 'pomegranate', 'clementine', 'mandarin', 'orange', 'chestnut', 'quince'] },
    12: { veg: ['cauliflower', 'broccoli', 'kale', 'savoy cabbage', 'red cabbage', 'white cabbage', 'fennel', 'carrot', 'radicchio', 'chicory', 'spinach', 'chard', 'leek', 'celery', 'pumpkin', 'beetroot', 'cardoon'], fruit: ['orange', 'mandarin', 'clementine', 'lemon', 'kiwi', 'apple', 'pear', 'persimmon', 'pomegranate', 'chestnut'] }
  };
  var IMPORT_IT = ['banana', 'pineapple', 'mango', 'avocado'];
var IMPORT = {
  1: ['clementine', 'orange', 'lemon', 'grapefruit', 'kiwi', 'pomegranate', 'persimmon'],
  2: ['clementine', 'orange', 'lemon', 'grapefruit', 'kiwi', 'blood orange'],
  3: ['orange', 'lemon', 'grapefruit', 'kiwi', 'blood orange'],
  4: ['orange', 'lemon', 'kiwi', 'pineapple'],
  5: ['cherry', 'apricot', 'kiwi', 'pineapple'],
  6: ['cherry', 'apricot', 'peach', 'nectarine', 'watermelon', 'melon'],
  7: ['peach', 'nectarine', 'apricot', 'watermelon', 'melon', 'cherry'],
  8: ['peach', 'nectarine', 'watermelon', 'melon', 'fig', 'grapes'],
  9: ['fig', 'grapes', 'peach', 'melon'],
  10: ['fig', 'pomegranate', 'kiwi', 'persimmon', 'clementine'],
  11: ['clementine', 'orange', 'lemon', 'kiwi', 'pomegranate', 'persimmon'],
  12: ['clementine', 'orange', 'lemon', 'grapefruit', 'kiwi', 'pomegranate', 'persimmon']
};
  var EAT_PHASE = {
    period: {
      why: 'You lose iron with your flow. Pair iron-rich greens with something vitamin C-rich so you absorb more of it. Simple, warm, cooked meals with iron and B vitamins often feel best. Iron from plants is absorbed less well than iron from meat, fish or eggs, and spinach and chard are weaker sources than they look. Lentils, beans, eggs and red meat are the stronger options.',
      foods: ['spinach', 'kale', 'beetroot', "lamb's lettuce", 'broccoli', 'Brussels sprouts', 'sorrel', 'peas', 'broad beans', 'strawberry', 'bell pepper', 'blackcurrant', 'redcurrant', 'cabbage', 'orange', 'kiwi', 'clementine', 'grapefruit', 'lemon', 'chard', 'mandarin']
    },
    follicular: {
      why: 'Energy is building and your body copes well with complex carbs. Colourful, lighter meals with some protein, bitter greens and plenty of water suit this phase.',
      foods: ['white asparagus', 'green asparagus', 'radish', 'spinach', 'lettuce', 'spring onion', 'peas', 'broccoli', 'cauliflower', 'cucumber', 'kohlrabi', 'rhubarb', 'strawberry', 'fennel', 'sorrel', 'artichoke', 'chard', 'chicory', 'radicchio', "lamb's lettuce", 'cabbage', 'carrot', 'apple', 'kiwi', 'orange']
    },
    ovulation: {
      why: 'Fibre, colour and plenty of water. Berries, tomatoes and veg with lots of antioxidants are a good fit. Protein and fibre keep blood sugar steady. In winter, think red cabbage, citrus, kiwi and pomegranate.',
      foods: ['tomato', 'courgette', 'bell pepper', 'fennel', 'cucumber', 'raspberry', 'blueberry', 'strawberry', 'blackberry', 'cherry', 'broccoli', 'cauliflower', 'green beans', 'lettuce', 'radish', 'apricot', 'peach', 'nectarine', 'watermelon', 'cabbage', 'beetroot', 'carrot', 'chicory', 'blood orange', 'kiwi', 'pomegranate', 'persimmon', 'apple', 'pear']
    },
    luteal: {
      why: 'Hunger and sweet cravings often rise as progesterone falls. Warm, regular meals, protein, fibre and magnesium-rich foods help. Plan for cravings instead of fighting them.',
      foods: ['pumpkin', 'sweetcorn', 'spinach', 'kale', 'parsnip', 'carrot', 'beetroot', 'leek', 'celeriac', 'savoy cabbage', 'red cabbage', 'white cabbage', 'cauliflower', 'broccoli', 'apple', 'pear', 'plum', 'new potatoes', 'chestnut', 'chard', 'fennel', 'celery']
    }
  };
  var GUT_FOODS = ['carrot', 'pumpkin', 'courgette', 'parsnip', 'cucumber', 'blueberry', 'strawberry', 'spinach', 'new potatoes'];
  var EAT_WHY = {
    period: {
      spinach: 'Folate, some iron', kale: 'Iron, vitamin C', beetroot: 'Folate', "lamb's lettuce": 'Iron, vitamin C', broccoli: 'Vitamin C, folate',
      'Brussels sprouts': 'Vitamin C, iron', sorrel: 'Iron', peas: 'Plant iron, protein', 'broad beans': 'Plant iron, protein', strawberry: 'Vitamin C',
      'bell pepper': 'Vitamin C', blackcurrant: 'Vitamin C', redcurrant: 'Vitamin C', cabbage: 'Vitamin C, fibre',
      orange: 'Vitamin C', kiwi: 'Vitamin C', clementine: 'Vitamin C', grapefruit: 'Vitamin C', lemon: 'Vitamin C', chard: 'Magnesium, folate', mandarin: 'Vitamin C'
    },
    follicular: {
      'white asparagus': 'Light, folate', 'green asparagus': 'Light, folate', radish: 'Fresh, vitamin C', spinach: 'Folate',
      lettuce: 'Light, hydrating', 'spring onion': 'Light, fresh', peas: 'Protein, fibre', broccoli: 'Fibre, folate',
      cauliflower: 'Fibre, vitamin C', cucumber: 'Hydrating', kohlrabi: 'Vitamin C', rhubarb: 'Fibre',
      strawberry: 'Vitamin C', fennel: 'Gentle digestion', sorrel: 'Fresh greens', artichoke: 'Gentle digestion', chard: 'Folate', chicory: 'Crunchy, fibre', radicchio: 'Crunchy, fibre', "lamb's lettuce": 'Light, folate', cabbage: 'Crunchy, fibre', carrot: 'Crunchy, fibre', apple: 'Crunchy, fibre', kiwi: 'Vitamin C, fibre', orange: 'Vitamin C'
    },
    ovulation: {
      tomato: 'Lycopene', courgette: 'Light, fibre', 'bell pepper': 'Antioxidants, vitamin C', fennel: 'Fibre',
      cucumber: 'Hydrating', raspberry: 'Fibre, antioxidants', blueberry: 'Fibre, antioxidants', strawberry: 'Antioxidants, vitamin C', blackberry: 'Fibre, antioxidants',
      cherry: 'Antioxidants', broccoli: 'Fibre, vitamin C', cauliflower: 'Fibre', 'green beans': 'Fibre', lettuce: 'Water-rich', radish: 'Water-rich', apricot: 'Antioxidants', peach: 'Antioxidants', nectarine: 'Antioxidants', watermelon: 'Hydrating', cabbage: 'Fibre, vitamin C', beetroot: 'Fibre, folate', carrot: 'Fibre', chicory: 'Fibre', 'blood orange': 'Vitamin C, antioxidants', kiwi: 'Vitamin C, fibre', pomegranate: 'Antioxidants, fibre', persimmon: 'Fibre, vitamin C', apple: 'Fibre', pear: 'Fibre'
    },
    luteal: {
      pumpkin: 'Slow carbs, magnesium', sweetcorn: 'Slow carbs', spinach: 'Magnesium, folate', kale: 'Magnesium, calcium',
      parsnip: 'Slow carbs, fibre', carrot: 'Fibre', beetroot: 'Fibre, folate', leek: 'Gentle fibre', celeriac: 'Fibre',
      cabbage: 'Fibre, B vitamins', cauliflower: 'Fibre, B vitamins', broccoli: 'Fibre, B vitamins', apple: 'Fibre', pear: 'Fibre',
      plum: 'Fibre', 'new potatoes': 'Slow carbs', chestnut: 'Slow carbs, fibre', chard: 'Magnesium', fennel: 'Gentle digestion', celery: 'Fibre'
    }
  };
  
function whyFor(phase, n) {
    var w = EAT_WHY[phase] || {};
    if (w[n]) return tr(w[n]);
    for (var k in w) { if (k.length > 4 && n.indexOf(k) !== -1) return tr(w[k]); }
    return '';
  }
  function tl(s) { return tr(s); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function pills(list, cls, hi) {
    return '<div class="chips">' + list.map(function (n) {
      return '<span class="chip pr ' + cls + (hi && hi.indexOf(n) !== -1 ? ' hi' : '') + '">' + esc(cap(tr(n))) + '</span>';
    }).join('') + '</div>';
  }
  function recentGut() {
    var from = addDays(todayIso(), -14);
    return db.entries.some(function (e) {
      var i = issueById(e.issueId);
      return i && (i.kind === 'gut' || i.kind === 'bloat' || i.kind === 'poop') && (e.end || todayIso()) >= from;
    });
  }
  function viewEat() {
    var nowM = new Date().getMonth() + 1, m = nowM, itl = lang === 'it', S = (itl ? SEASON_IT : SEASON)[m], IMP = itl ? IMPORT_IT : IMPORT[m];
    var info = cycleInfo(todayIso());
    var h = '<div class="banner">' + seasonIco() + '<h1>' + tr('Eat') + '</h1><small>' + tr(itl ? 'Grown in Italy' : 'Grown in the Netherlands') + '</small></div>';
    var all = S.veg.concat(S.fruit, VEG_ALL, IMP);
    var fp = null;
    if (info) {
      fp = EAT_PHASE[info.phase];
      var match = all.filter(function (n) { return fp.foods.indexOf(n) !== -1 || fp.foods.some(function (f) { return n.indexOf(f) !== -1 && f.length > 4; }); });
      h += '<section class="card"><h2>' + tr('For your {phase}', { phase: pt(info.phase).toLowerCase() }) + '</h2><p>' + esc(tr(fp.why)) + '</p>';
      h += match.length ? '<p class="muted" style="margin:10px 0 8px">' + tr('In season in {m} and a good fit:', { m: MONTHS[m - 1] }) + '</p>' + '<div class="why-list">' + (ui.eatMore ? match : match.slice(0, 6)).map(function (n) { return '<div class="why-row"><b>' + esc(cap(tr(n))) + '</b><span>' + esc(whyFor(info.phase, n)) + '</span></div>'; }).join('') + '</div>' + (match.length > 6 ? '<button class="more" data-act="eatMore">' + (ui.eatMore ? tr('Show less') : tr('Show {n} more', { n: match.length - 6 })) + '</button>' : '') : '<p class="muted" style="margin-top:8px">' + tr('Nothing on the list below is a standout for this phase this month, so just eat what you enjoy.') + '</p>';
      h += '</section>';
    }
    h += '<section class="card"><h2>' + tr('Vegetables in {m}', { m: MONTHS[m - 1] }) + '</h2>' + pills(S.veg.concat(VEG_ALL), 'veg', fp ? fp.foods : null) + '</section>';
    h += '<section class="card"><h2>' + tr('Fruit in {m}', { m: MONTHS[m - 1] }) + '</h2>' + pills(S.fruit, 'fruit', fp ? fp.foods : null) + '</section>';
    h += '<section class="card"><h2>' + tr('Imported fruit in {m}', { m: MONTHS[m - 1] }) + '</h2><p class="muted" style="margin-bottom:8px">' + tr(itl ? 'Not grown in Italy, or only in small amounts, so it is imported.' : 'Not grown here, but in season in southern Europe and elsewhere.') + '</p>' + pills(IMP, 'import', fp ? fp.foods : null) + '</section>';
    h += '<p class="quiet" style="margin-top:8px">' + tr(itl ? 'A general guide to Italian seasonal produce. Dates vary a little by year and by region. Not medical or dietary advice.' : 'A general guide to Dutch-grown seasonal produce. Dates vary a little by year and by greenhouse. Not medical or dietary advice.') + '</p>';
    return h + navBar('eat');
  }

function viewLearn() {
  var info = cycleInfo(todayIso());
  var key = info ? info.phase : 'luteal', T = PHASE_TEXT[key], ph = PHASES[key];
  var h = banner(ui.learnKind === 'going' ? 'More on what’s going on' : 'More on what to do', pt(key), 'today');
  if (ui.learnKind === 'going') h += '<section class="card"><h2>' + tr('You may notice') + '</h2><div class="chips">' + T.notice.map(function (n) { return '<span class="chip">' + esc(tr(n)) + '</span>'; }).join('') + '</div></section>';
  if (T.know) {
    T.know.filter(function (g) { return (g[0] === 'Body') === (ui.learnKind === 'going'); }).forEach(function (g) {
      h += '<section class="card">' + (g[0] === 'Body' ? '' : '<span class="tag ' + g[0] + ' grp">' + tr(g[0]) + '</span>') + '<ul class="know">' + g[1].map(function (k) { return '<li>' + esc(tr(k)) + '</li>'; }).join('') + '</ul></section>';
    });
  }
  return h + navBar('today');
}

  /* ---------- Import from notes ---------- */
  var MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function mkIso(y, m, d) {
    if (y < 100) y += 2000;
    var dt = new Date(y, m, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
    return iso(dt);
  }
  function looseDate(s) {
    s = String(s || '').trim().replace(/^"|"$/g, '');
    var m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return mkIso(+m[1], +m[2] - 1, +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})$/))) return mkIso(+m[3], +m[2] - 1, +m[1]);
    if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/)) && MON[m[2].slice(0, 3).toLowerCase()] !== undefined) return mkIso(+m[3], MON[m[2].slice(0, 3).toLowerCase()], +m[1]);
    if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/)) && MON[m[1].slice(0, 3).toLowerCase()] !== undefined) return mkIso(+m[3], MON[m[1].slice(0, 3).toLowerCase()], +m[2]);
    return null;
  }
  function parseNotes(text) {
    var out = { rows: [], errors: [], skipped: 0, newIssues: [], noRating: 0 };
    var today = todayIso(), seen = {}, newSeen = {};
    String(text || '').split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.trim();
      if (!line) return;
      var delim = line.indexOf('\t') > -1 ? '\t' : line.indexOf(';') > -1 ? ';' : ',';
      var p = line.split(delim).map(function (x) { return x.trim().replace(/^"(.*)"$/, '$1'); });
      if (/^date$/i.test(p[0])) return;
      var L = tr('Line {n}: ', { n: idx + 1 });
      var date = looseDate(p[0]);
      if (!date) { out.errors.push(L + tr('could not read the date "{d}". Use a full date like 2025-10-12 or 12/10/2025.', { d: p[0] })); return; }
      if (date > today) { out.errors.push(L + tr('that date is in the future.')); return; }
      var what = (p[1] || '').trim();
      if (!what) { out.errors.push(L + tr('add what it was after the date.')); return; }
      var rating = (p[2] || '').trim(), note = p.slice(3).join(delim).trim();
      var low = what.toLowerCase(), kind, issue = null, name = null;
      if (/^(period|periods|menstruation|menses|ciclo|mestruazioni|mestruazione)( start(ed)?| iniziato)?$/.test(low)) kind = 'period';
      else if (/^(poo|poop|pooping|bowel movement|bm|stool|bristol|cacca|feci)/.test(low)) { kind = 'poop'; issue = issueById('poop'); }
      else {
        issue = db.issues.filter(function (i) { return i.kind !== 'period' && i.kind !== 'poop' && (i.name.toLowerCase() === low || iname(i).toLowerCase() === low); })[0] ||
          db.issues.filter(function (i) { var n = i.name.toLowerCase(), n2 = iname(i).toLowerCase(); return i.kind !== 'period' && i.kind !== 'poop' && (n.indexOf(low) !== -1 || low.indexOf(n) !== -1 || n2.indexOf(low) !== -1 || low.indexOf(n2) !== -1); })[0];
        if (issue) kind = issue.kind; else { kind = 'custom'; name = what.charAt(0).toUpperCase() + what.slice(1); }
      }
      var row = { date: date, kind: kind, issueId: issue ? issue.id : null, name: name, note: note, label: issue ? iname(issue) : name || tr('Period started') };
      var key;
      if (kind === 'period') {
        key = 'period|' + date;
        if (seen[key] || db.periodStarts.indexOf(date) !== -1) { out.skipped++; return; }
        row.label = tr('Period started');
      } else if (kind === 'poop') {
        key = 'poop|' + date;
        if (/^(none|no|nothing|didn.?t.*|0|nessuna|niente|non.*)$/i.test(rating)) { row.noPoo = true; row.detail = tr('Didn’t poo'); }
        else {
          var b = parseInt(rating, 10);
          if (!(b >= 1 && b <= 7)) { out.errors.push(L + tr('for poo, write the type 1 to 7 (Bristol) or "none".')); return; }
          row.bristol = b; row.detail = tr('Type {n}', { n: b });
        }
        row.label = tr('Poo tracker');
        if (seen[key] || db.entries.some(function (e) { return e.issueId === 'poop' && e.start === date; })) { out.skipped++; return; }
      } else {
        key = (issue ? issue.id : 'new:' + low) + '|' + date;
        if (rating === '') { row.strength = 5; out.noRating++; row.detail = tr('no rating (set to 5)'); }
        else {
          var n = parseFloat(rating.replace(',', '.'));
          if (isNaN(n) || n < 0 || n > 10) { out.errors.push(L + tr('the rating must be a number from 0 to 10.')); return; }
          row.strength = Math.round(n); row.detail = row.strength + '/10';
        }
        if (seen[key] || (issue && db.entries.some(function (e) { return e.issueId === issue.id && e.start === date; }))) { out.skipped++; return; }
        if (!issue && !newSeen[low]) { newSeen[low] = 1; out.newIssues.push(name); }
      }
      seen[key] = 1;
      out.rows.push(row);
    });
    return out;
  }
  function commitNotes(rows) {
    var addedE = [], addedI = [], addedP = [], created = {};
    rows.forEach(function (r) {
      if (r.kind === 'period') { db.periodStarts.push(r.date); addedP.push(r.date); return; }
      var issueId = r.issueId;
      if (!issueId) {
        var k = r.name.toLowerCase();
        if (!created[k]) { var t = ISSUE_TILES[0], ni = { id: uid(), name: r.name, kind: 'custom', icon: t[0], tile: t[1] }; db.issues.push(ni); addedI.push(ni.id); created[k] = ni.id; }
        issueId = created[k];
      }
      var impIss = issueById(issueId); if (impIss && impIss.hidden) impIss.hidden = false;
      var issue = issueById(issueId);
      var draft = { strength: r.strength, bristol: r.bristol, noPoo: r.noPoo, bloat: r.strength <= 3 ? 1 : r.strength <= 6 ? 2 : 3 };
      var e = { id: uid(), issueId: issueId, start: r.date, end: r.date, level: levelFor(issue, draft), note: r.note || '' };
      if (issue.kind === 'poop') { if (r.noPoo) e.noPoo = true; else e.bristol = r.bristol; }
      else if (issue.kind === 'bloat') e.bloat = draft.bloat;
      else { e.strength = r.strength; e.scale = 10; }
      db.entries.push(e); addedE.push(e.id);
    });
    db.periodStarts.sort(); save();
    return function () {
      db.entries = db.entries.filter(function (x) { return addedE.indexOf(x.id) === -1; });
      db.issues = db.issues.filter(function (x) { return addedI.indexOf(x.id) === -1; });
      db.periodStarts = db.periodStarts.filter(function (x) { return addedP.indexOf(x) === -1; });
      save(); render();
    };
  }
  var AI_PROMPT = [
    'Convert my personal health notes into plain text lines for an import tool. Output only the lines in a code block, nothing else. One entry per line, in this exact format:',
    'date, what, rating, note',
    'Rules:',
    '- date: always a full date with the year, like 2025-10-12.',
    '- what: use "period" for the first day of a period, "poo" for a bowel movement, otherwise a short issue name such as "back pain", "cystitis", "gut issues" or "migraine". Use the same name every time for the same issue.',
    '- rating: for "period" leave it empty. For "poo" use the Bristol stool type from 1 to 7, or "none" if I did not poo. For anything else use a pain or strength number from 0 to 10 (0 = none, 10 = worst ever). If my notes give no number, estimate it from my words and tell me which lines you guessed.',
    '- note: optional short free text. It may contain commas.',
    '- One line per day per issue. If a day has no year in my notes, ask me which year it is.',
    'Example:',
    '2025-10-12, period',
    '2025-10-12, back pain, 6, after gym',
    '2025-10-13, poo, 4',
    '2025-10-14, poo, none',
    'My notes:'
  ].join('\n');
  function viewImportNotes() {
    var r = ui.imp;
    var h = banner('Settings', 'Import data', 'settings') +
      '<button class="btn secondary" data-act="copyPrompt">' + tr('Copy a prompt for an AI') + '</button>' +
      '<label class="btn secondary" style="display:block;text-align:center;cursor:pointer">' + tr('Choose a file') + '<input type="file" id="notesFile" accept=".txt,.csv,.tsv,.json,text/plain,text/csv,application/json" style="display:none"></label>' +
      '<button class="btn secondary" data-act="import">' + tr('Restore from backup') + '</button>';
    if (r) {
      h += '<div class="card" style="margin-top:14px"><h2>' + (r.rows.length ? tn('{n} entry ready to import', '{n} entries ready to import', r.rows.length) : tr('Nothing to import yet')) + '</h2>';
      if (r.rows.length) {
        h += '<div class="hist">' + r.rows.slice(0, 8).map(function (x) { return '<div class="note-item"><small>' + shortDate(x.date) + '</small>' + esc(x.label) + (x.detail ? ' · ' + esc(x.detail) : '') + '</div>'; }).join('') + '</div>';
        if (r.rows.length > 8) h += '<p class="muted">' + tr('and {n} more', { n: r.rows.length - 8 }) + '</p>';
      }
      if (r.newIssues.length) h += '<p class="muted" style="margin-top:8px">' + tr('New issues will be added: ') + esc(r.newIssues.join(', ')) + '</p>';
      if (r.skipped) h += '<p class="muted" style="margin-top:8px">' + tr('{n} skipped because you already have them.', { n: r.skipped }) + '</p>';
      if (r.errors.length) h += '<p style="margin-top:10px;color:#B3362A;font-weight:700">' + tn('{n} line could not be read:', '{n} lines could not be read:', r.errors.length) + '</p><ul class="know">' + r.errors.slice(0, 8).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' + (r.errors.length > 8 ? '<p class="muted">' + tr('and {n} more', { n: r.errors.length - 8 }) + '</p>' : '');
      h += '</div>';
      if (r.rows.length) h += '<button class="btn" data-act="impGo">' + tn('Import {n} entry', 'Import {n} entries', r.rows.length) + '</button>';
    }
    return h;
  }

  function seasonIco() {
    var ci = null; try { ci = cycleInfo(todayIso()); } catch (e) {}
    return '<span class="s-ico">' + icon({ winter: 'snow', spring: 'sprout', summer: 'sun', autumn: 'leaf' }[ci ? PHASES[ci.phase].season : 'spring']) + '</span>';
  }
  function applySeason() {
    var ci = null;
    try { ci = cycleInfo(todayIso()); } catch (e) {}
    var season = ci ? PHASES[ci.phase].season : 'spring';
    document.documentElement.setAttribute('data-season', season);
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', { winter: '#EDF1F7', spring: '#F5F9EE', summer: '#FFF8E7', autumn: '#FBF3E8' }[season]);
  }
  function render() {
    var v = ui.view, html;
    applySeason();
    if (onboarding) { app.className = 'noNav'; app.innerHTML = viewOnboarding(); return; }
    if (v === 'today') html = viewToday();
    else if (v === 'patterns') html = viewPatterns();
    else if (v === 'eat') html = viewEat();
    else if (v === 'learn') html = viewLearn();
    else if (v === 'hormones') html = viewHormones();
    else if (v === 'importNotes') html = viewImportNotes();
    else if (v === 'log') html = viewLog();
    else if (v === 'issue') html = viewIssue();
    else if (v === 'addPick') html = viewAddPick();
    else if (v === 'addIssue') html = viewAddIssue();
    else if (v === 'history') html = viewHistory();
    else if (v === 'editPeriod') html = viewEditPeriod();
    else html = viewSettings();
    app.className = (v === 'today' ? 'today ' : '') + ((v === 'today' || v === 'patterns' || v === 'history' || v === 'eat' || v === 'learn' || v === 'hormones' || v === 'settings') ? '' : 'noNav');
    app.innerHTML = html;
  }

  /* ---------- Actions ---------- */
  function addPeriodStart(dateIso, withUndo) {
    if (db.periodStarts.indexOf(dateIso) !== -1) { toast(tr('A period start is already logged for that day.')); return false; }
    db.periodStarts.push(dateIso); db.periodStarts.sort(); save();
    toast(tr('Period start logged for {d}', { d: shortDate(dateIso) }), withUndo ? function () {
      db.periodStarts = db.periodStarts.filter(function (s) { return s !== dateIso; }); save(); render();
    } : null);
    return true;
  }
  var FLOW = ['Light', 'Medium', 'Heavy'];
  /* The start of a period that is still going: latest start, not yet ended, within the last 14 days. */
  function activePeriodStart() {
    var t = todayIso(), st = null;
    db.periodStarts.forEach(function (x) { if (x <= t && (!st || x > st)) st = x; });
    if (!st || diffDays(t, st) > 13) return null;
    return db.periodEnds.some(function (e) { return e >= st; }) ? null : st;
  }
  function flowCard() {
    var st = activePeriodStart(); if (!st) return '';
    var t = todayIso(), cur = db.periodFlow[t] || 0;
    return '<section class="card flow-card"><div class="flow-head"><span class="icon-tile flow-tile">' + icon('drop') + '</span><h2>' + tr('Period day {n}', { n: diffDays(t, st) + 1 }) + '</h2></div><p class="sub flow-q">' + tr('How strong is your flow today?') + '</p>' +
      '<div class="scale scale3">' + FLOW.map(function (f, i) { return '<button class="opt ' + (cur === i + 1 ? 'on' : '') + '" data-act="setFlow" data-n="' + (i + 1) + '">' + tr(f) + '</button>'; }).join('') + '</div>' +
      '<button class="btn flow-end" data-act="endPeriod">' + tr('My period is over') + '</button></section>';
  }
  function newDraft(issue) {
    var t = todayIso();
    return { issueId: issue.id, where: null, strength: 5, bloat: 2, bristol: 4, noPoo: false, symptoms: [], time: '', durMin: '', start: t, end: t, ongoing: false, note: '', calMonth: t.slice(0, 7) };
  }

  var actions = {
    reorder: function () { ui.reorder = !ui.reorder; render(); },
    addPick: function () { go('addPick'); },
    hide: function (el) {
      var iss = issueById(el.getAttribute('data-id')); if (!iss) return;
      iss.hidden = true; save(); render();
      toast(tr('Taken off your list: {name}', { name: iname(iss) }), function () { iss.hidden = false; save(); render(); });
    },
    unhide: function (el) {
      var iss = issueById(el.getAttribute('data-id')); if (!iss) return;
      iss.hidden = false;
      db.issues = db.issues.filter(function (x) { return x !== iss; }); db.issues.push(iss); db.customOrder = true; save(); render();
      toast(tr('{name} added', { name: iname(iss) }), function () { iss.hidden = true; save(); render(); });
    },
    copyPrompt: function () {
      var done = function () { toast(tr('Prompt copied. Paste it into an AI, then add your notes.')); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(AI_PROMPT).then(done, function () { window.prompt(tr('Copy this prompt:'), AI_PROMPT); });
      else window.prompt(tr('Copy this prompt:'), AI_PROMPT);
    },
    importNotes: function () { ui.imp = null; ui.impText = ""; go("importNotes"); },
    eatMore: function () { ui.eatMore = !ui.eatMore; render(); },
impGo: function () {
  var r = ui.imp; if (!r || !r.rows.length) return;
  var undo = commitNotes(r.rows), n = r.rows.length;
  ui.imp = null; ui.impText = ""; go("today"); toast(tn('{n} entry imported', '{n} entries imported', n), undo);
},
    hormones: function () { ui.hSel = null; go('hormones'); },
    moonDay: function (el) {
      var d = +el.getAttribute('data-d');
      ui.dayPick = ui.dayPick === d ? null : d; render();
    },
    chart: function (el, ev) {
      var info = cycleInfo(todayIso()); if (!info) return;
      var r = el.getBoundingClientRect(), W = 340, H = 114, x0 = 4, x1 = W - 4, yb = 76, yt = 10, cl = info.cl, od = cl - 14;
      var vx = (ev.clientX - r.left) * W / r.width, vy = (ev.clientY - r.top) * H / r.height;
      var t0 = 1 + (vx - x0) / (x1 - x0) * (cl - 1), best = null, bd = 1e9;
      HORMONES.forEach(function (hm) {
        for (var dt = -1.5; dt <= 1.5; dt += 0.25) {
          var t = Math.min(cl, Math.max(1, t0 + dt)), px = x0 + (t - 1) / (cl - 1) * (x1 - x0), py = yb - hm.f(t, od) * (yb - yt);
          var d = Math.sqrt((px - vx) * (px - vx) + (py - vy) * (py - vy));
          if (d < bd) { bd = d; best = hm.key; }
        }
      });
      ui.hSel = bd <= 16 && best !== ui.hSel ? best : null; render();
    },
    hormone: function (el) { var k = el.getAttribute('data-k'); ui.hSel = ui.hSel === k ? null : k; render(); },
    learn: function (el) { go('learn', { learnKind: el.getAttribute('data-k') }); },
    go: function (el) { go(el.getAttribute('data-v')); },
    firstStart: function () {
      var v = document.getElementById('firstStart').value;
      if (!v || v > todayIso()) { toast(tr('Pick a date that is today or earlier.')); return; }
      db.periodStarts.push(v); save(); render();
    },
    pick: function (el) {
      var id = el.getAttribute('data-id'), issue = issueById(id);
      if (!issue) {
        var p = PRESETS.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        issue = JSON.parse(JSON.stringify(p)); db.issues.push(issue); save();
      }
      if (issue.kind === 'period') {
        if (addPeriodStart(todayIso(), true)) go('today');
      } else if (issue.kind === 'tap') {
        var e = { id: uid(), issueId: issue.id, start: todayIso(), end: todayIso(), level: 2, note: '' };
        db.entries.push(e); save(); go('today');
        toast(tr('{name} logged for today', { name: iname(issue) }), function () { db.entries = db.entries.filter(function (x) { return x.id !== e.id; }); save(); render(); });
      } else {
        go('issue', { draft: newDraft(issue) });
      }
    },
    where: function (el) { var w = el.getAttribute('data-w'); ui.draft.where = ui.draft.where === w ? null : w; render(); },
    strength: function (el) { ui.draft.strength = +el.getAttribute('data-n'); render(); },
    bloat: function (el) { ui.draft.bloat = +el.getAttribute('data-n'); render(); },
    bristol: function (el) { ui.draft.bristol = +el.getAttribute('data-n'); render(); },
    month: function (el) {
      var p = ui.draft.calMonth.split('-'), d = new Date(+p[0], +p[1] - 1 + (+el.getAttribute('data-n')), 1);
      ui.draft.calMonth = d.getFullYear() + '-' + pad(d.getMonth() + 1); render();
    },
    day: function (el) {
      var d = ui.draft, ds = el.getAttribute('data-d');
      if (d.start && d.end === d.start && !d.ongoing && ds > d.start && d.pickingEnd) { d.end = ds; d.pickingEnd = false; }
      else { d.start = ds; d.end = ds; d.ongoing = false; d.pickingEnd = true; }
      render();
    },
    toggleCal: function () { ui.draft.showCal = !ui.draft.showCal; render(); },
    saveEntry: function () {
      var d = ui.draft, issue = issueById(d.issueId);
      var e = { id: uid(), issueId: issue.id, start: d.start, end: d.ongoing ? null : (d.end || d.start), level: levelFor(issue, d), note: (d.note || '').trim() };
      if (d.where) e.where = d.where;
      if (issue.kind === 'gut' && !d.symptoms.length) { toast(tr('Pick at least one symptom.')); return; }
      if (issue.kind === 'pain' || issue.kind === 'custom' || issue.kind === 'gut' || issue.kind === 'seizure') { e.strength = d.strength; e.scale = 10; }
      if (issue.kind === 'seizure') {
        if (d.time) e.time = d.time;
        var secs = Math.max(0, Math.floor(+d.durMin || 0)) * 60;
        if (secs > 0) e.durationSec = secs;
      }
      if (issue.kind === 'gut') e.symptoms = d.symptoms.slice();
      if (issue.kind === 'bloat') e.bloat = d.bloat;
      if (issue.kind === 'poop') { if (d.noPoo) e.noPoo = true; else e.bristol = d.bristol; }
      if (d.editId) {
        var idx = -1; db.entries.forEach(function (x, i) { if (x.id === d.editId) idx = i; });
        if (idx === -1) { go('history'); return; }
        var old = db.entries[idx]; e.id = old.id; db.entries[idx] = e; save(); go('history');
        toast(tr('Changes saved'), function () { var j = -1; db.entries.forEach(function (x, i) { if (x.id === e.id) j = i; }); if (j !== -1) db.entries[j] = old; save(); render(); });
        return;
      }
      db.entries.push(e); save(); go('today');
      toast(tr('{name} saved', { name: iname(issue) }), function () { db.entries = db.entries.filter(function (x) { return x.id !== e.id; }); save(); render(); });
    },
    editEntry: function (el) {
      var id = el.getAttribute('data-id'), e = db.entries.filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      var iss = issueById(e.issueId); if (!iss) { toast(tr('Deleted issue')); return; }
      var d = newDraft(iss);
      d.editId = e.id; d.start = e.start; d.end = e.end || e.start; d.ongoing = !e.end; d.note = e.note || '';
      d.calMonth = e.start.slice(0, 7);
      if (e.where) d.where = e.where;
      if (typeof e.strength === 'number') d.strength = e.strength;
      if (e.bloat) d.bloat = e.bloat;
      if (e.bristol) d.bristol = e.bristol;
      if (e.noPoo) d.noPoo = true;
      if (e.symptoms) d.symptoms = e.symptoms.slice();
      if (e.time) d.time = e.time;
      if (e.durationSec) d.durMin = String(Math.round(e.durationSec / 60));
      ui.draft = d; go('issue');
    },
    setFlow: function (el) {
      var t = todayIso(), n = +el.getAttribute('data-n'), old = db.periodFlow[t];
      if (old === n) delete db.periodFlow[t]; else db.periodFlow[t] = n;
      save(); render();
      toast(db.periodFlow[t] ? tr('Flow logged: {f}', { f: tr(FLOW[n - 1]).toLowerCase() }) : tr('Flow removed'), function () { if (old) db.periodFlow[t] = old; else delete db.periodFlow[t]; save(); render(); });
    },
    endPeriod: function () {
      var t = todayIso(); if (db.periodEnds.indexOf(t) === -1) db.periodEnds.push(t); db.periodEnds.sort(); save(); render();
      toast(tr('Period marked as over'), function () { db.periodEnds = db.periodEnds.filter(function (x) { return x !== t; }); save(); render(); });
    },
    delFlow: function (el) {
      var d = el.getAttribute('data-d'), old = db.periodFlow[d]; delete db.periodFlow[d]; save(); render();
      toast(tr('Flow deleted'), function () { db.periodFlow[d] = old; save(); render(); });
    },
    delEnd: function (el) {
      var d = el.getAttribute('data-d'); db.periodEnds = db.periodEnds.filter(function (x) { return x !== d; }); save(); render();
      toast(tr('Period end deleted'), function () { db.periodEnds.push(d); db.periodEnds.sort(); save(); render(); });
    },
    editFlow: function (el) { var d = el.getAttribute('data-d'); ui.draft = { kind: 'flow', old: d, date: d, n: db.periodFlow[d] || 2 }; go('editPeriod'); },
    editEnd: function (el) { var d = el.getAttribute('data-d'); ui.draft = { kind: 'end', old: d, date: d }; go('editPeriod'); },
    flowPick: function (el) { ui.draft.n = +el.getAttribute('data-n'); render(); },
    saveFlowEdit: function () {
      var d = ui.draft, v = document.getElementById('periodDate').value;
      if (!v || v > todayIso()) { toast(tr('Pick a date that is today or earlier.')); return; }
      var oldN = db.periodFlow[d.old], clash = v !== d.old && db.periodFlow[v], clashN = db.periodFlow[v];
      delete db.periodFlow[d.old]; db.periodFlow[v] = d.n; save(); go('history');
      toast(tr('Changes saved'), function () { delete db.periodFlow[v]; if (clash) db.periodFlow[v] = clashN; db.periodFlow[d.old] = oldN; save(); render(); });
    },
    saveEndEdit: function () {
      var d = ui.draft, v = document.getElementById('periodDate').value;
      if (!v || v > todayIso()) { toast(tr('Pick a date that is today or earlier.')); return; }
      var prev = db.periodEnds.slice();
      db.periodEnds = db.periodEnds.filter(function (x) { return x !== d.old && x !== v; }); db.periodEnds.push(v); db.periodEnds.sort(); save(); go('history');
      toast(tr('Changes saved'), function () { db.periodEnds = prev; save(); render(); });
    },
    editPeriod: function (el) { ui.draft = { editPeriod: el.getAttribute('data-d') }; go('editPeriod'); },
    savePeriod: function () {
      var old = ui.draft.editPeriod, v = document.getElementById('periodDate').value;
      if (!v || v > todayIso()) { toast(tr('Pick a date that is today or earlier.')); return; }
      if (v !== old && db.periodStarts.indexOf(v) !== -1) { toast(tr('A period start is already logged for that day.')); return; }
      db.periodStarts = db.periodStarts.filter(function (x) { return x !== old; }); db.periodStarts.push(v); db.periodStarts.sort(); save(); go('history');
      toast(tr('Changes saved'), function () { db.periodStarts = db.periodStarts.filter(function (x) { return x !== v; }); db.periodStarts.push(old); db.periodStarts.sort(); save(); render(); });
    },
    history: function (el) { go('history'); },
    delEntry: function (el) {
      var id = el.getAttribute('data-id'), e = db.entries.filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      db.entries = db.entries.filter(function (x) { return x.id !== id; }); save(); render();
      toast(tr('Entry deleted'), function () { db.entries.push(e); save(); render(); });
    },
    delPeriod: function (el) {
      var d = el.getAttribute('data-d');
      db.periodStarts = db.periodStarts.filter(function (s) { return s !== d; }); save(); render();
      toast(tr('Period start deleted'), function () { db.periodStarts.push(d); db.periodStarts.sort(); save(); render(); });
    },
    addPreset: function (el) {
      var p = PRESETS.filter(function (x) { return x.id === el.getAttribute('data-id'); })[0];
      if (!p || issueById(p.id)) return;
      db.issues.push(JSON.parse(JSON.stringify(p))); save(); go('log'); toast(tr('{name} added', { name: tr(p.name) }));
    },
    noPoo: function () { ui.draft.noPoo = !ui.draft.noPoo; render(); },
    symptom: function (el) {
      var s = el.getAttribute('data-s'), a = ui.draft.symptoms, i = a.indexOf(s);
      if (i === -1) a.push(s); else a.splice(i, 1); render();
    },
    addIssue: function () { go('addIssue', { draft: { name: '', tileIdx: 0 } }); },
    tile: function (el) { ui.draft.tileIdx = +el.getAttribute('data-n'); render(); var n = document.querySelector('[data-input=name]'); },
    saveIssue: function () {
      var name = (ui.draft.name || '').trim();
      if (!name) { toast(tr('Give it a name first.')); return; }
      var t = ISSUE_TILES[ui.draft.tileIdx];
      db.issues.push({ id: uid(), name: name, kind: 'custom', icon: t[0], tile: t[1] }); save(); go('log');
    },
    patIssue: function (el) { ui.patIssue = el.getAttribute('data-id') || null; render(); },
    patCycle: function () { ui.patCycle = !ui.patCycle; render(); },
    patMonth: function (el) { ui.patMonth = shiftMonth(ui.patMonth || todayIso().slice(0, 7), +el.getAttribute('data-n')); render(); },
    step: function (el) {
      var k = el.getAttribute('data-k'), n = +el.getAttribute('data-n'), lim = k === 'cycleLength' ? [21, 45] : [2, 10];
      db.settings[k] = Math.min(lim[1], Math.max(lim[0], db.settings[k] + n)); save(); render();
    },
    bc: function (el) { db.settings.birthControl = el.getAttribute('data-v'); ui.bcOpen = false; save(); render(); },
    bcToggle: function () { ui.bcOpen = !ui.bcOpen; render(); },
    saveLastStart: function () {
      var v = document.getElementById('lastStart').value;
      if (!v || v > todayIso()) { toast(tr('Pick a date that is today or earlier.')); return; }
      var latest = db.periodStarts.slice().sort().pop();
      if (v === latest) { toast(tr('That is already your last period start.')); return; }
      // Replace the most recent start with the new date (this is a correction, not a new period).
      db.periodStarts = db.periodStarts.filter(function (s) { return s !== latest && s !== v; });
      db.periodStarts.push(v); db.periodStarts.sort(); save();
      toast(tr('Last period start set to {d}', { d: shortDate(v) })); render();
    },
    export: function () {
      var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'body-tracker-backup-' + todayIso() + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    },
    import: function () { document.getElementById('importFile').click(); },
    wipe: function () { askWipe(); },
    wipeYes: function () {
      closeDialog();
      /* Remove every stored key (not just reset the data) so a reload also lands in onboarding, then restart it. */
      try { localStorage.removeItem(KEY); localStorage.removeItem(LANG_KEY); localStorage.removeItem(ONB_KEY); } catch (e) { /* ignore */ }
      db = defaultDb(); ui.onb = newOnbState(); onboarding = true; applyLang('en'); go('today');
    },
    dlgCancel: function () { closeDialog(); },
    onbLang: function (el) { var l = el.getAttribute('data-l'); if (l === 'en' || l === 'it') { applyLang(l); render(); } },
    onbNext: function () { var o = ui.onb; if (o.step === 2 && isInstalled()) return onbFinish(); o.step++; render(); window.scrollTo(0, 0); },
    onbBack: function () { if (ui.onb.step > 0) { ui.onb.step--; render(); window.scrollTo(0, 0); } },
    onbDay: function (el) { ui.onb.date = el.getAttribute('data-d'); render(); },
    onbMonth: function (el) { var o = ui.onb, d = new Date(+o.month.slice(0, 4), +o.month.slice(5, 7) - 1 + (+el.getAttribute('data-n')), 1); o.month = iso(d); render(); },
    onbUnsure: function () { ui.onb.date = null; ui.onb.step = 2; render(); window.scrollTo(0, 0); },
    onbBcg: function (el) { ui.onb.bcYes = el.getAttribute('data-v') === 'yes'; render(); },
    onbBc: function (el) { ui.onb.bc = el.getAttribute('data-v'); render(); },
    onbOs: function (el) { ui.onb.os = el.getAttribute('data-v'); render(); },
    onbFinish: onbFinish,
    setLang: function (el) {
      var l = el.getAttribute('data-l');
      if (l !== 'en' && l !== 'it') return;
      try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignore */ }
      applyLang(l); render();
    },
    undo: function () { if (toastUndo) { toastUndo(); toastUndo = null; } document.getElementById('toast').className = ''; }
  };

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (el && actions[el.getAttribute('data-act')]) actions[el.getAttribute('data-act')](el, ev);
  });
  document.addEventListener('input', function (ev) {
    if (ev.target.getAttribute && ev.target.getAttribute('data-range') === 'strength' && ui.draft) {
      // Update in place (no re-render) so dragging the slider stays smooth.
      var v = +ev.target.value;
      ui.draft.strength = v;
      var bub = document.getElementById('bubble'), lab = document.getElementById('strengthLabel');
      if (bub) { bub.textContent = v; bub.style.setProperty('--v', v); }
      if (lab) lab.textContent = strengthWord(v);
      return;
    }
    var k = ev.target.getAttribute && ev.target.getAttribute('data-input');
    if (k && ui.draft) ui.draft[k] = ev.target.value;
  });
  document.addEventListener('change', function (ev) {
    if (!ev.target || ev.target.id !== 'notesFile') return;
    var f = ev.target.files && ev.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var txt = String(rd.result || '');
      if (/\.json$/i.test(f.name) || /^\s*\{/.test(txt)) { if (!restoreBackup(txt)) toast(tr('That file is not a Body tracker backup.')); ev.target.value = ''; return; }
      ui.impText = txt; ui.imp = parseNotes(ui.impText); render();
    };
    rd.readAsText(f);
  });
  /* Restore a JSON backup (from "Download backup"). Returns false if the text is not a backup. */
  function restoreBackup(text) {
    var s;
    try { s = JSON.parse(text); } catch (e) { return false; }
    if (!(s && s.settings && s.issues && s.entries && s.periodStarts)) return false;
    if (!window.confirm(tr('Replace the data on this device with this backup?'))) return true;
    if (!s.periodFlow) s.periodFlow = {};
    if (!s.periodEnds) s.periodEnds = [];
    db = s; onboarding = false;
    try { localStorage.setItem(ONB_KEY, '1'); } catch (e) { /* ignore */ }
    save(); ui.imp = null; ui.impText = ''; go('today'); toast(tr('Backup restored'));
    return true;
  }
  document.getElementById('importFile').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      if (!restoreBackup(String(r.result || ''))) toast(tr('That file is not a Body tracker backup.'));
      ev.target.value = '';
    };
    r.readAsText(f);
  });

  render();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline support is optional */ });
  }
  /* Ask the browser to keep this data permanently (it may decline; that is fine). */
  try {
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }
  } catch (e) { /* optional */ }
})();
