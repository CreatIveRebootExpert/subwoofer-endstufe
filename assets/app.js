/* Architekturseite: Diagramm, Knoten-Panel, Suche, Theme. Kein Netz, keine Abhängigkeiten außer Mermaid. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var wurzel = document.documentElement;
  var diagramm = null;

  /* ---------- Hell/Dunkel ---------- */
  var themaKnopf = $('.thema');
  if (themaKnopf) themaKnopf.addEventListener('click', function () {
    var neu = wurzel.dataset.theme === 'dunkel' ? 'hell' : 'dunkel';
    wurzel.dataset.theme = neu;
    try { localStorage.setItem('arch-theme', neu); } catch (x) { /* ohne Speicher weiter */ }
    if (diagramm) diagramm.neuZeichnen();
  });

  /* ---------- Navigation auf schmalen Fenstern ---------- */
  var menue = $('.menue'), leiste = $('#seitenleiste');
  if (menue && leiste) menue.addEventListener('click', function () {
    var offen = leiste.classList.toggle('offen');
    menue.setAttribute('aria-expanded', String(offen));
  });

  /* ---------- Kurzinfo (Knoten und Fachbegriffe) ---------- */
  var kurz = $('#kurzinfo');
  function zeigeKurz(ziel, kopf, text) {
    if (!kurz) return;
    kurz.innerHTML = '';
    if (kopf) { var b = document.createElement('b'); b.textContent = kopf; kurz.appendChild(b); }
    kurz.appendChild(document.createTextNode(text));
    kurz.hidden = false;
    var r = ziel.getBoundingClientRect(), k = kurz.getBoundingClientRect();
    var x = Math.max(8, Math.min(window.innerWidth - k.width - 8, r.left + r.width / 2 - k.width / 2));
    var y = r.bottom + 10;
    if (y + k.height > window.innerHeight - 8) y = Math.max(8, r.top - k.height - 10);
    kurz.style.left = x + 'px';
    kurz.style.top = y + 'px';
  }
  function versteckeKurz() { if (kurz) kurz.hidden = true; }
  function begriffsInfo(a) {
    var def = a.getAttribute('data-def');
    a.addEventListener('mouseenter', function () { zeigeKurz(a, a.textContent, def); });
    a.addEventListener('focus', function () { zeigeKurz(a, a.textContent, def); });
    a.addEventListener('mouseleave', versteckeKurz);
    a.addEventListener('blur', versteckeKurz);
  }
  $$('a.begriff').forEach(begriffsInfo);

  /* ---------- Knotendaten und Panel ---------- */
  var daten = Object.create(null);  /* kein Prototyp: #k-constructor, #k-__proto__ treffen nichts (Issue #175) */
  $$('.knoten[data-id]').forEach(function (a) {
    daten[a.dataset.id] = {
      el: a, titel: a.dataset.titel, kurz: a.dataset.kurz, stand: a.dataset.stand,
      hatZiel: !!$('.tiefer a.knopf', a), svg: null
    };
  });
  var panel = $('#panel'), panelInhalt = $('#panel-inhalt'), rahmen = $('.rahmen');
  var gewaehlt = null, letzterKnoten = null;

  function waehle(id, mitFokus) {
    var d = daten[id];
    if (!d || !panel) return;
    gewaehlt = id;
    var klon = d.el.cloneNode(true);
    klon.removeAttribute('id');
    var bel = $('details.belege', klon);
    if (bel) bel.open = true;
    panelInhalt.replaceChildren(klon);
    /* Im Panel steht ein Knoten für sich: Fachbegriffe sind hier immer verlinkt und mit Kurzinfo,
       auch wenn die Seite sie schon an anderer Stelle erklärt (dort steht ein schlichter span). */
    $$('span.begriff-wdh', panelInhalt).forEach(function (s) {
      var a = document.createElement('a');
      a.className = 'begriff';
      a.href = 'glossar.html#g-' + s.getAttribute('data-begriff');
      a.setAttribute('data-def', s.getAttribute('data-def'));
      a.textContent = s.textContent;
      s.replaceWith(a);
    });
    $$('a.begriff', panelInhalt).forEach(begriffsInfo);
    panel.hidden = false;
    rahmen.classList.add('mit-panel');
    markiere();
    try { history.replaceState(null, '', '#k-' + id); } catch (x) { /* file:// ohne Verlauf */ }
    if (mitFokus) { var z = $('.panel-zu', panel); if (z) z.focus({ preventScroll: true }); }
  }
  function schliesse() {
    if (!panel) return;
    panel.hidden = true;
    rahmen.classList.remove('mit-panel');
    var alt = gewaehlt; gewaehlt = null;
    markiere();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (x) { /* s. o. */ }
    if (alt && daten[alt] && daten[alt].svg) daten[alt].svg.focus({ preventScroll: true });
  }
  function markiere() {
    Object.keys(daten).forEach(function (id) {
      if (daten[id].svg) daten[id].svg.classList.toggle('gewaehlt', id === gewaehlt);
    });
  }
  if (panel) {
    $('.panel-zu', panel).addEventListener('click', schliesse);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !panel.hidden) schliesse();
    });
  }
  function ausHash() {
    var roh = location.hash;
    try { roh = decodeURIComponent(roh); } catch (x) { return; }
    var m = /^#k-(.+)$/.exec(roh);
    if (m && daten[m[1]]) { waehle(m[1], false); if (diagramm) diagramm.zeige(m[1]); }
  }
  window.addEventListener('hashchange', ausHash);

  /* ---------- Diagramm ---------- */
  var quelle = $('#dia-quelle'), fenster = $('#dia-fenster'), innen = $('#dia-innen'), druck = $('#dia-druck');
  function quelltext() { return quelle.textContent.replace(/<\\\/script/g, '</script').replace(/<\\!--/g, '<!--'); }

  function Diagramm() {
    var zoom = 1, x = 0, y = 0, breite = 0, hoehe = 0, zaehler = 0, bewegt = false;
    var veraendert = false;  /* Nutzer hat Zoom oder Ausschnitt verändert: Größenänderung des Fensters lässt ihn stehen */
    var self = this;

    function anwenden() { innen.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')'; }
    function einpassen() {
      var f = fenster.getBoundingClientRect();
      if (!breite || !hoehe) return;
      /* Nicht kleiner als lesbar: auf schmalen Fenstern bleibt das Diagramm größer als das Fenster und wird verschoben. */
      zoom = Math.max(parseFloat(fenster.dataset.zoomMin) || .65, Math.min(1, (f.width - 32) / breite, (f.height - 32) / hoehe));
      x = breite * zoom > f.width - 32 ? 16 : (f.width - breite * zoom) / 2;
      y = (f.height - hoehe * zoom) / 2;
      veraendert = false;
      anwenden();
    }
    function zoomUm(faktor, px, py) {
      var neu = Math.max(.15, Math.min(3, zoom * faktor));
      faktor = neu / zoom;
      x = px - (px - x) * faktor;
      y = py - (py - y) * faktor;
      zoom = neu;
      veraendert = true;
      anwenden();
    }
    this.zeige = function (id) {
      var d = daten[id];
      if (!d || !d.svg) return;
      var f = fenster.getBoundingClientRect(), r = d.svg.getBoundingClientRect();
      var aussen = r.left < f.left || r.right > f.right || r.top < f.top || r.bottom > f.bottom;
      if (aussen) {
        x += f.left + f.width / 2 - (r.left + r.width / 2);
        y += f.top + f.height / 2 - (r.top + r.height / 2);
        anwenden();
      }
    };

    var LICHT = {
      fontSize: '17px', background: '#f0f2f8', textColor: '#1a2033', primaryColor: '#ffffff',
      primaryTextColor: '#1a2033', primaryBorderColor: '#3b5bdb', secondaryColor: '#f0f2f8',
      tertiaryColor: '#ffffff', lineColor: '#555d75', clusterBkg: '#ffffff', clusterBorder: '#cfd4e2',
      edgeLabelBackground: '#ffffff', titleColor: '#1a2033'
    };
    function konfiguriere(vars) {
      window.mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict', theme: 'base', look: 'classic',
        fontFamily: getComputedStyle(document.body).fontFamily, themeVariables: vars,
        flowchart: { useMaxWidth: false, htmlLabels: true, curve: 'basis', padding: 16, nodeSpacing: 48, rankSpacing: 70, wrappingWidth: 230 },
        state: { useMaxWidth: false }
      });
    }
    /* Zweite, immer helle Zeichnung nur für den Druck (der Dunkelmodus druckt sonst unlesbar). */
    async function zeichneDruck() {
      if (!druck) return;
      try {
        konfiguriere(LICHT);
        var res = await window.mermaid.render('dia-svg-druck-' + zaehler, quelltext());
        druck.innerHTML = res.svg;
        $$('g.node', druck).forEach(function (g) {
          var m = /(?:flowchart|state)-([A-Za-z][A-Za-z0-9_]*)-\d+$/.exec(g.id);
          if (m && daten[m[1]]) g.classList.add('stand-' + daten[m[1]].stand);
        });
      } catch (x) { druck.innerHTML = ''; }
    }

    this.neuZeichnen = async function () {
      var cs = getComputedStyle(wurzel), v = function (n) { return cs.getPropertyValue(n).trim(); };
      konfiguriere({
        fontSize: '17px', background: v('--bg-erhoeht'), textColor: v('--text'),
        primaryColor: v('--bg-flaeche'), primaryTextColor: v('--text'), primaryBorderColor: v('--akzent'),
        secondaryColor: v('--bg-erhoeht'), tertiaryColor: v('--bg-flaeche'),
        lineColor: v('--text-leise'), clusterBkg: v('--bg-flaeche'), clusterBorder: v('--linie'),
        edgeLabelBackground: v('--bg-flaeche'), titleColor: v('--text')
      });
      try {
        var res = await window.mermaid.render('dia-svg-' + (++zaehler), quelltext());
        innen.innerHTML = res.svg;
        var svg = $('svg', innen);
        var vb = svg.viewBox && svg.viewBox.baseVal;
        breite = vb && vb.width ? vb.width : svg.getBoundingClientRect().width;
        hoehe = vb && vb.height ? vb.height : svg.getBoundingClientRect().height;
        svg.setAttribute('width', breite);
        svg.setAttribute('height', hoehe);
        svg.style.maxWidth = 'none';
        verdrahte(svg);
        /* Fensterhöhe: ganze Zeichnung, höchstens 74 % des Fensters (bis 760 px) – bei einem hohen Diagramm so hoch,
           dass es beim Öffnen im Mindestzoom ganz zu sehen ist (bis 1200 px; die Seite scrollt dann senkrecht, Issue #175). */
        var zmin = parseFloat(fenster.dataset.zoomMin) || .65;
        var normal = Math.min(window.innerHeight * .74, 760), noetig = Math.min(hoehe * zmin + 32, 1200);
        fenster.style.height = Math.round(Math.max(320, Math.min(hoehe + 72, Math.max(normal, noetig)))) + 'px';
        einpassen();
        await zeichneDruck();
        wurzel.dataset.diagramm = 'bereit';
        if (gewaehlt) markiere();
      } catch (fehler) {
        innen.innerHTML = '';
        var p = document.createElement('div');
        p.className = 'dia-fehler';
        p.textContent = 'Das Diagramm konnte nicht gezeichnet werden:\n' + (fehler && fehler.message ? fehler.message : fehler);
        fenster.appendChild(p);
        wurzel.dataset.diagramm = 'fehler';
      }
    };

    function verdrahte(svg) {
      Object.keys(daten).forEach(function (id) { daten[id].svg = null; });
      $$('g.node', svg).forEach(function (g) {
        var m = /(?:flowchart|state)-([A-Za-z][A-Za-z0-9_]*)-\d+$/.exec(g.id);
        var d = m && daten[m[1]];
        if (!d) return;
        d.svg = g;
        g.classList.add('stand-' + d.stand);
        if (d.hatZiel) g.classList.add('hat-ziel');
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', d.titel + ', Stand ' + d.stand + (d.hatZiel ? ', mit tieferer Ebene' : ''));
        g.addEventListener('click', function () { if (!bewegt) waehle(m[1], false); });
        g.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); waehle(m[1], true); }
        });
        g.addEventListener('mouseenter', function () { zeigeKurz(g, d.titel, d.kurz); });
        g.addEventListener('mouseleave', versteckeKurz);
        g.addEventListener('focus', function () { self.zeige(m[1]); zeigeKurz(g, d.titel, d.kurz); });
        g.addEventListener('blur', versteckeKurz);
      });
    }

    /* Werkzeugleiste */
    $$('[data-zoom]').forEach(function (b) {
      b.addEventListener('click', function () {
        var f = fenster.getBoundingClientRect();
        if (b.dataset.zoom === 'passt') einpassen();
        else zoomUm(b.dataset.zoom === 'ein' ? 1.25 : 0.8, f.width / 2, f.height / 2);
      });
    });
    /* Zoom mit Strg/Cmd + Mausrad (auch Trackpad-Pinch) */
    fenster.addEventListener('wheel', function (ev) {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      var f = fenster.getBoundingClientRect();
      zoomUm(Math.exp(-ev.deltaY * 0.01), ev.clientX - f.left, ev.clientY - f.top);
    }, { passive: false });
    /* Verschieben durch Ziehen und Zoomen mit zwei Fingern; Klick auf Knoten bleibt möglich.
       CSS ``touch-action: pan-y``: ein Finger senkrecht scrollt die Seite, alles andere (waagerechtes
       Ziehen, Zwei-Finger-Geste) gehört dem Diagramm (Issue #175). */
    var zeiger = new Map(), start = null, pinch = null;
    function mitte() {
      var p = Array.from(zeiger.values()), f = fenster.getBoundingClientRect();
      return { x: (p[0].x + p[1].x) / 2 - f.left, y: (p[0].y + p[1].y) / 2 - f.top,
               d: Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) };
    }
    function einZeigerStart() {
      var p = Array.from(zeiger.values())[0];
      start = p ? { px: p.x, py: p.y, x: x, y: y } : null;
    }
    fenster.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      zeiger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (zeiger.size === 2) {
        var m = mitte();
        pinch = { d: m.d, zoom: zoom, mx: m.x, my: m.y, x: x, y: y };
        start = null;
        bewegt = true;
      } else if (zeiger.size === 1) {
        einZeigerStart();
        bewegt = false;
      }
    });
    window.addEventListener('pointermove', function (ev) {
      if (!zeiger.has(ev.pointerId)) return;
      zeiger.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (pinch && zeiger.size === 2) {
        var m = mitte(), neu = Math.max(.15, Math.min(3, pinch.zoom * m.d / pinch.d)), k = neu / pinch.zoom;
        /* Der Diagrammpunkt unter der Anfangsmitte folgt der Mitte der beiden Finger. */
        x = m.x - (pinch.mx - pinch.x) * k;
        y = m.y - (pinch.my - pinch.y) * k;
        zoom = neu; veraendert = true;
        anwenden();
        return;
      }
      if (!start) return;
      var dx = ev.clientX - start.px, dy = ev.clientY - start.py;
      if (!bewegt && Math.hypot(dx, dy) < 5) return;
      bewegt = true;
      veraendert = true;
      fenster.classList.add('zieht');
      x = start.x + dx; y = start.y + dy;
      anwenden();
    });
    function ende(ev) {
      zeiger.delete(ev.pointerId);
      pinch = null;
      if (zeiger.size === 1) einZeigerStart();  /* ein Finger bleibt liegen: weiter verschieben, ohne Sprung */
      if (zeiger.size === 0) {
        start = null;
        fenster.classList.remove('zieht');
        setTimeout(function () { bewegt = false; }, 0);
      }
    }
    window.addEventListener('pointerup', ende);
    window.addEventListener('pointercancel', ende);
    /* Fokus darf den Ausschnitt nicht per Scroll verschieben */
    fenster.addEventListener('scroll', function () { fenster.scrollLeft = 0; fenster.scrollTop = 0; });
    window.addEventListener('resize', function () { if (!veraendert) einpassen(); });
  }

  if (quelle && fenster && innen) {
    if (!window.mermaid) {
      innen.textContent = 'Mermaid konnte nicht geladen werden (assets/mermaid.min.js).';
      wurzel.dataset.diagramm = 'fehler';
    } else {
      diagramm = new Diagramm();
      diagramm.neuZeichnen().then(ausHash);
    }
  } else {
    ausHash();
  }

  /* ---------- Druck: Belege aufklappen und danach zurücksetzen ---------- */
  var offeneBelege = [];
  window.addEventListener('beforeprint', function () {
    offeneBelege = $$('.knoten details.belege').filter(function (d) { return !d.open; });
    offeneBelege.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () {
    offeneBelege.forEach(function (d) { d.open = false; });
    offeneBelege = [];
  });

  /* ---------- Suche ---------- */
  var feld = $('#suchfeld'), liste = $('#suchergebnisse');
  var index = window.SUCHINDEX || [];
  var treffer = [], aktiv = -1;
  function norm(s) { return (s || '').toLowerCase(); }
  function suche(q) {
    var tokens = norm(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    return index.map(function (e) {
      var t = norm(e.titel), x = norm(e.text), pkt = 0;
      for (var i = 0; i < tokens.length; i++) {
        if (t.indexOf(tokens[i]) >= 0) pkt += 3;
        else if (x.indexOf(tokens[i]) >= 0) pkt += 1;
        else return null;
      }
      if (e.typ === 'Begriff') pkt += 1;
      return { e: e, p: pkt };
    }).filter(Boolean).sort(function (a, b) { return b.p - a.p; }).slice(0, 8).map(function (r) { return r.e; });
  }
  function zeigeErgebnis(q) {
    liste.replaceChildren();
    treffer = suche(q); aktiv = -1;
    if (!q.trim()) { liste.hidden = true; feld.setAttribute('aria-expanded', 'false'); return; }
    if (!treffer.length) {
      var leer = document.createElement('li');
      leer.className = 's-leer'; leer.textContent = 'Keine Treffer.';
      liste.appendChild(leer);
    }
    treffer.forEach(function (e, i) {
      var li = document.createElement('li'), a = document.createElement('a');
      a.href = e.href; a.setAttribute('role', 'option'); a.id = 'such-' + i;
      var t = document.createElement('span'); t.className = 's-titel'; t.textContent = e.titel;
      var typ = document.createElement('span'); typ.className = 's-typ';
      typ.textContent = e.typ + (e.ebene ? ' · ' + e.ebene : '') + (e.ort ? ' · ' + e.ort : '');
      var tx = document.createElement('span'); tx.className = 's-text'; tx.textContent = e.text;
      a.append(t, typ, tx); li.appendChild(a); liste.appendChild(li);
    });
    liste.hidden = false; feld.setAttribute('aria-expanded', 'true');
  }
  function waehleTreffer(i) {
    var as = $$('a', liste);
    as.forEach(function (a, k) { a.setAttribute('aria-selected', String(k === i)); });
    aktiv = i;
    if (as[i]) { feld.setAttribute('aria-activedescendant', as[i].id); as[i].scrollIntoView({ block: 'nearest' }); }
  }
  if (feld && liste) {
    feld.addEventListener('input', function () { zeigeErgebnis(feld.value); });
    feld.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); waehleTreffer(Math.min(treffer.length - 1, aktiv + 1)); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); waehleTreffer(Math.max(0, aktiv - 1)); }
      else if (ev.key === 'Enter' && treffer.length) {
        ev.preventDefault();
        var e = treffer[aktiv >= 0 ? aktiv : 0];
        liste.hidden = true; feld.value = '';
        location.href = e.href;
        if (e.href.split('#')[0] === location.pathname.split('/').pop() || e.href.charAt(0) === '#') ausHash();
      } else if (ev.key === 'Escape') { liste.hidden = true; feld.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('click', function (ev) {
      if (!ev.target.closest('.suche')) { liste.hidden = true; feld.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        ev.preventDefault(); feld.focus();
      }
    });
  }
})();
