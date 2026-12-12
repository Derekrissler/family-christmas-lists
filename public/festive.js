// Shared Christmas dressing: string lights across the top, falling snow with an off switch, a countdown, and a little burst for good news.
(function () {
  'use strict';
  var calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var NS = 'http://www.w3.org/2000/svg';
  function svg(name, attrs) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  /* lights: a wire that sags between pins, one bulb at the bottom of each sag */
  var lights = document.createElement('div');
  lights.className = 'lights';
  lights.setAttribute('aria-hidden', 'true');
  document.body.prepend(lights);
  function drawLights() {
    var w = document.documentElement.clientWidth, n = Math.max(5, Math.round(w / 64)), seg = w / n, i, cx, bulb;
    var root = svg('svg', { width: w, height: 56, viewBox: '0 0 ' + w + ' 56' }), d = 'M0 8';
    for (i = 0; i < n; i++) d += ' Q' + (i * seg + seg / 2) + ' 34 ' + ((i + 1) * seg) + ' 8';
    root.appendChild(svg('path', { class: 'wire', d: d }));
    for (i = 0; i < n; i++) {
      cx = i * seg + seg / 2;
      root.appendChild(svg('rect', { class: 'cap', x: cx - 3, y: 20, width: 6, height: 7, rx: 1 }));
      bulb = svg('ellipse', { class: 'bulb c' + (i % 4), cx: cx, cy: 34, rx: 6, ry: 8.5 });
      bulb.style.animationDelay = -((i * 0.83) % 2.8).toFixed(2) + 's';
      root.appendChild(bulb);
    }
    lights.replaceChildren(root);
  }
  var lastW = 0, timer = 0;
  function onResize() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var w = document.documentElement.clientWidth;
      if (w !== lastW) { lastW = w; drawLights(); }
    }, 150);
  }
  lastW = document.documentElement.clientWidth;
  drawLights();
  window.addEventListener('resize', onResize);

  /* snow */
  if (!calm) {
    var snow = document.createElement('div'), count = Math.max(18, Math.min(46, Math.round(window.innerWidth / 28))), f, size;
    snow.className = 'snow';
    snow.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < count; i++) {
      f = document.createElement('i');
      size = 3 + Math.random() * 5;
      f.style.left = (Math.random() * 100).toFixed(2) + '%';
      f.style.width = f.style.height = size.toFixed(1) + 'px';
      f.style.opacity = (0.35 + Math.random() * 0.55).toFixed(2);
      f.style.animationDuration = (9 + Math.random() * 13).toFixed(1) + 's';
      f.style.animationDelay = -(Math.random() * 22).toFixed(1) + 's';
      f.style.setProperty('--dx', Math.round(Math.random() * 90 - 45) + 'px');
      snow.appendChild(f);
    }
    document.body.prepend(snow);

    var off = false;
    try { off = localStorage.getItem('fcl:snow') === 'off'; } catch (e) {}
    var btn = document.createElement('button'), flake = svg('svg', { viewBox: '0 0 20 20', width: 20, height: 20, 'aria-hidden': 'true' });
    flake.appendChild(svg('path', { d: 'M10 2v16M3.1 6l13.8 8M3.1 14l13.8-8M10 5l-2-2m2 2l2-2m-2 12l-2 2m2-2l2 2', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
    btn.type = 'button'; btn.className = 'snow-btn';
    btn.appendChild(flake);
    var setSnow = function () {
      document.documentElement.classList.toggle('snow-off', off);
      btn.setAttribute('aria-pressed', String(!off));
      btn.setAttribute('aria-label', off ? 'Turn the snow on' : 'Turn the snow off');
      btn.title = off ? 'Let it snow' : 'Stop the snow';
    };
    btn.addEventListener('click', function () {
      off = !off;
      try { localStorage.setItem('fcl:snow', off ? 'off' : 'on'); } catch (e) {}
      setSnow();
    });
    setSnow();
    document.body.appendChild(btn);
  }

  /* countdown: fills anything marked data-countdown */
  function countdown() {
    var now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var day = new Date(now.getFullYear(), 11, 25);
    if (today > day) day = new Date(now.getFullYear() + 1, 11, 25);
    var days = Math.round((day - today) / 86400000);
    return days === 0 ? 'Merry Christmas!' : days === 1 ? 'Christmas is tomorrow' : days + ' days until Christmas';
  }
  var text = '★ ' + countdown();
  document.querySelectorAll('[data-countdown]').forEach(function (e) { e.textContent = text; });

  /* a small burst of confetti from a point on screen */
  window.festiveBurst = function (x, y) {
    if (calm || !document.body.animate) return;
    var colors = ['#ff5a4f', '#ffd166', '#8ff0b5', '#fffdf8', '#1f5a41'];
    for (var i = 0; i < 18; i++) (function (i) {
      var p = document.createElement('span'), a = Math.PI * 2 * i / 18 + Math.random() * 0.4, r = 50 + Math.random() * 70;
      p.className = 'burst';
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.background = colors[i % colors.length];
      if (i % 3 === 0) p.style.borderRadius = '50%';
      document.body.appendChild(p);
      p.animate([
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: 'translate(' + Math.cos(a) * r + 'px,' + (Math.sin(a) * r + 40) + 'px) rotate(' + (Math.random() * 540 - 270) + 'deg)', opacity: 0 }
      ], { duration: 800 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = function () { p.remove(); };
    })(i);
  };
})();
