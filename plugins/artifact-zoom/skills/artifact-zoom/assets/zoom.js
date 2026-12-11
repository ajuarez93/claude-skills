  /* ZOOM-BLOCK:JS start */
  (function () {
    var MAX = 3, FULL_MAX = 2, STEP = 1.2;
    var root = document.documentElement;

    /* --- Tema de mermaid desde los tokens CSS --- */
    function tok(n, fb) { var v = getComputedStyle(root).getPropertyValue(n).trim(); return v || fb; }
    function themeVars() {
      var surface = tok('--surface', '#fff'), bg = tok('--bg', '#f6f7f4'), ink = tok('--ink', '#17201b'),
          ink2 = tok('--ink-2', '#4a564f'), line = tok('--line', '#d9ded9'), org = tok('--org', '#00a85a'),
          gold = tok('--gold', '#a8841c'), runBg = tok('--run-bg', '#fff4d6'), runFg = tok('--run-fg', '#7a5a00'),
          planBg = tok('--plan-bg', '#e9edf5');
      return {
        fontFamily: tok('--body', 'Arial, sans-serif').replace(/"/g, ''),
        background: surface, primaryColor: bg, primaryTextColor: ink, primaryBorderColor: org,
        secondaryColor: planBg, tertiaryColor: surface, lineColor: ink2, textColor: ink,
        nodeBorder: org, mainBkg: bg, clusterBkg: surface, clusterBorder: line, titleColor: ink,
        edgeLabelBackground: surface, noteBkgColor: runBg, noteTextColor: runFg, noteBorderColor: gold,
        actorBkg: bg, actorBorder: org, actorTextColor: ink, actorLineColor: line,
        signalColor: ink2, signalTextColor: ink, labelBoxBkgColor: surface, labelBoxBorderColor: line,
        labelTextColor: ink, loopTextColor: ink, activationBkgColor: planBg, activationBorderColor: org,
        sequenceNumberColor: surface
      };
    }
    var INIT_RE = /%%\{\s*init\s*:\s*(\{[\s\S]*?\})\s*%%\s*/;
    var pres = Array.prototype.slice.call(document.querySelectorAll('.flow pre.mermaid'));
    pres.forEach(function (pre) {
      if (pre.querySelector('svg')) return;           /* ya renderizado por el visor: el CSS cubre los colores */
      var src = pre.textContent, cfg = {}, m = INIT_RE.exec(src);
      if (m) { try { cfg = JSON.parse(m[1]); } catch (e) { cfg = {}; } src = src.replace(INIT_RE, ''); }
      pre.setAttribute('data-src', src.replace(/^\s+/, ''));
      pre.setAttribute('data-cfg', JSON.stringify(cfg));
      writeSource(pre);
    });
    function writeSource(pre) {
      var cfg = {}; try { cfg = JSON.parse(pre.getAttribute('data-cfg') || '{}'); } catch (e) {}
      var tv = themeVars(); if (cfg.themeVariables && cfg.themeVariables.fontSize) tv.fontSize = cfg.themeVariables.fontSize;
      cfg.theme = 'base'; cfg.themeVariables = tv;
      /* classDef con colores de los tokens (mermaid los pone inline, el CSS no los vence) */
      var map = { high: 'bug', mid: 'run', low: 'plan', ok: 'ok' };
      var body = pre.getAttribute('data-src').replace(/^(\s*classDef\s+)(\w+)\s+[^\n]*$/gm, function (all, pre1, name) {
        var k = map[name]; if (!k) return all;
        return pre1 + name + ' fill:' + tok('--' + k + '-bg', '#fff') + ',stroke:' + tok('--' + k + '-fg', '#000') + ',color:' + tok('--' + k + '-fg', '#000');
      });
      pre.textContent = '%%{init: ' + JSON.stringify(cfg) + '}%%\n' + body;
    }
    var lastSig = JSON.stringify(themeVars());
    var rerenderQueued = false;
    function rerender() {
      if (rerenderQueued) return; rerenderQueued = true;
      requestAnimationFrame(function () {
        rerenderQueued = false;
        var sig = JSON.stringify(themeVars());
        if (sig === lastSig) return;          /* sin cambio real de paleta */
        lastSig = sig;
        /* Sin librería mermaid accesible no se destruye el SVG: el CSS ya sigue los tokens. */
        if (!window.mermaid || !window.mermaid.run) return;
        var nodes = pres.filter(function (p) { return p.hasAttribute('data-src'); });
        nodes.forEach(function (p) { writeSource(p); p.removeAttribute('data-processed'); });
        try { window.mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: themeVars() }); window.mermaid.run({ nodes: nodes }); } catch (e) {}
      });
    }
    new MutationObserver(rerender).observe(root, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      if (mq.addEventListener) mq.addEventListener('change', rerender); else if (mq.addListener) mq.addListener(rerender);
    }

    /* --- Zoom --- */
    Array.prototype.forEach.call(document.querySelectorAll('.flow'), function (flow, i) {
      var canvas = flow.querySelector('.canvas'), sizer = flow.querySelector('.sizer'), inner = flow.querySelector('.inner');
      if (!canvas || !sizer || !inner) return;
      var svg = null, w = 0, h = 0, zoom = 1, userZoomed = false, saved = null;
      var bar = document.createElement('div');
      bar.className = 'zoombar';
      bar.innerHTML = '<span class="zoomlabel" id="zoomlabel' + i + '" aria-live="polite">100 %</span>' +
        '<button type="button" id="zoomout' + i + '" aria-label="Alejar">−</button>' +
        '<button type="button" id="zoomin' + i + '" aria-label="Acercar">+</button>' +
        '<button type="button" id="zoomreset' + i + '">Restablecer</button>' +
        '<button type="button" id="zoomfull' + i + '">Ampliar</button>';
      flow.insertBefore(bar, canvas);   /* hermana de .canvas: no se desplaza con el diagrama */
      var label = bar.querySelector('#zoomlabel' + i), full = bar.querySelector('#zoomfull' + i);

      function measure() {
        var s = inner.querySelector('svg');
        if (!s) return false;
        var vb = s.viewBox && s.viewBox.baseVal;
        var nw = vb && vb.width ? vb.width : s.getBoundingClientRect().width;
        var nh = vb && vb.height ? vb.height : s.getBoundingClientRect().height;
        if (!nw || !nh) return false;
        svg = s; w = nw; h = nh;
        s.setAttribute('width', w); s.setAttribute('height', h);
        s.style.maxWidth = 'none';
        inner.style.width = w + 'px'; inner.style.height = h + 'px';
        return true;
      }
      function fit() {
        var cw = canvas.clientWidth, ch = canvas.clientHeight;
        if (!w || !cw) return 1;
        var z = cw / w;
        if (flow.classList.contains('full')) { if (ch) z = Math.min(z, ch / h); return Math.min(z, FULL_MAX); }
        return Math.min(z, 1);
      }
      function minZoom() { return Math.min(0.25, fit()); }
      function render() {
        sizer.style.width = Math.ceil(w * zoom) + 'px';
        sizer.style.height = Math.ceil(h * zoom) + 'px';
        inner.style.transform = 'scale(' + zoom + ')';
        label.textContent = Math.round(zoom * 100) + ' %';
      }
      function setZoom(z, keepCenter) {
        z = Math.max(minZoom(), Math.min(MAX, z));
        var cx = 0, cy = 0;
        if (keepCenter && zoom) { cx = (canvas.scrollLeft + canvas.clientWidth / 2) / zoom; cy = (canvas.scrollTop + canvas.clientHeight / 2) / zoom; }
        zoom = z; render();
        if (keepCenter) { canvas.scrollLeft = Math.max(0, cx * zoom - canvas.clientWidth / 2); canvas.scrollTop = Math.max(0, cy * zoom - canvas.clientHeight / 2); }
      }
      function reset() { userZoomed = false; setZoom(fit(), false); canvas.scrollLeft = 0; canvas.scrollTop = 0; }
      function init() { if (!measure()) return; if (!userZoomed) { setZoom(fit(), false); } else { render(); } }

      bar.querySelector('#zoomin' + i).addEventListener('click', function () { if (!svg) return; userZoomed = true; setZoom(zoom * STEP, true); });
      bar.querySelector('#zoomout' + i).addEventListener('click', function () { if (!svg) return; userZoomed = true; setZoom(zoom / STEP, true); });
      bar.querySelector('#zoomreset' + i).addEventListener('click', function () { if (svg) reset(); });
      function closeFull() {
        flow.classList.remove('full'); full.textContent = 'Ampliar'; document.body.style.overflow = '';
        if (saved) { userZoomed = saved.u; zoom = saved.z; render(); canvas.scrollLeft = saved.l; canvas.scrollTop = saved.t; saved = null; }
      }
      function openFull() {
        saved = { z: zoom, l: canvas.scrollLeft, t: canvas.scrollTop, u: userZoomed };
        flow.classList.add('full'); full.textContent = 'Cerrar'; document.body.style.overflow = 'hidden';
        userZoomed = false;
        if (svg) { setZoom(fit(), false); canvas.scrollLeft = 0; canvas.scrollTop = 0; }
        full.focus();
      }
      full.addEventListener('click', function () { if (flow.classList.contains('full')) closeFull(); else openFull(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && flow.classList.contains('full')) closeFull(); });

      /* El SVG llega cuando el visor renderiza mermaid: se observa y se ajusta al llegar. */
      new MutationObserver(function () { var s = inner.querySelector('svg'); if (s && s !== svg) init(); }).observe(inner, { childList: true, subtree: true });
      if (window.ResizeObserver) {
        var lastW = canvas.clientWidth;
        new ResizeObserver(function () {
          if (!svg || canvas.clientWidth === lastW) return;
          lastW = canvas.clientWidth;
          if (!userZoomed) setZoom(fit(), false); else setZoom(zoom, false);
        }).observe(canvas);
      }
      init();
    });

    /* --- Pista de desplazamiento en tablas --- */
    Array.prototype.forEach.call(document.querySelectorAll('.tablewrap'), function (wrap) {
      var hint = document.createElement('div');
      hint.className = 'scrollhint'; hint.textContent = 'Desplaza para ver más →'; hint.hidden = true;
      wrap.parentNode.insertBefore(hint, wrap.nextSibling);
      function upd() { hint.hidden = !(wrap.scrollWidth > wrap.clientWidth + 1 && wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 1); }
      wrap.addEventListener('scroll', upd, { passive: true });
      window.addEventListener('resize', upd);
      if (window.ResizeObserver) new ResizeObserver(upd).observe(wrap);
      upd();
    });
  })();
  /* ZOOM-BLOCK:JS end */
