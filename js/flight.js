'use strict';

// Siluetas de cuervos. El extremo de cada ala sigue al hombro con un pequeño desfase.
(() => {
  if (!window.ResizeObserver || !window.IntersectionObserver) return;
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fields = new Map();
  let frame = 0;

  function wing(ctx, beat, side, bank, amplitude) {
    const lift = Math.cos(beat) * amplitude;
    const sweep = Math.cos(beat - .62) * amplitude;
    const elbow = -8 * lift + side * bank;
    const wrist = -15 * lift + side * (bank * 1.7 + 2);
    const tip = wrist - 12 * sweep + side * bank;
    const x = -16 + 6 * lift - side * 5;
    ctx.beginPath();
    ctx.moveTo(-6, 1);
    ctx.quadraticCurveTo(-9, elbow, -7, wrist * .76);
    ctx.quadraticCurveTo(x + 6, wrist, x, tip);
    // Las plumas exteriores se retrasan con respecto a la muñeca.
    for (let i = 1; i <= 6; i++) {
      const end = x + i * (2.7 + .36 * lift);
      const y = tip - sweep * Math.sin(i * .57) * 3;
      ctx.lineTo(end - 1, y * .64 + wrist * .25);
      ctx.quadraticCurveTo(end, y, end + .55, y);
    }
    ctx.bezierCurveTo(5, wrist, 12, elbow, 6, 0);
    ctx.closePath();
    ctx.fill();
  }

  function crow(sprite, t, w, h) {
    const { ctx, bird, scale, span } = sprite;
    const [start, level, , speed, phase, rate, slope] = bird;
    const distance = ((start + t * Math.abs(speed) * .74) % 1.32) - .16;
    const flap = t * rate * .8 + phase;
    const beat = flap + .15 * Math.sin(flap);
    const glide = Math.sin(t * 1.06 + phase);
    const amplitude = .93 - .76 * ((glide + 1) / 2) ** 4;
    const x = (speed < 0 ? 1 - distance : distance) * w;
    const y = h * (level + slope * distance + glide * .034) + scale * Math.cos(beat - .38) * amplitude;
    const canvas = ctx.canvas;
    const outside = x < -span || x > w + span || y < -span || y > h + span;
    if (canvas.hidden !== outside) canvas.hidden = outside;
    if (outside) return;
    canvas.style.transform = `translate3d(${x - span}px,${y - span}px,0)`;
    ctx.clearRect(-48, -48, 96, 96);
    ctx.save();
    if (speed < 0) ctx.scale(-1, 1);
    ctx.rotate(Math.atan(slope * h / w) + glide * .085);
    const bank = 6.4 + Math.sin(phase + t * .8) * 1.6;
    ctx.fillStyle = '#13090e';
    wing(ctx, beat - .08, -1, bank, amplitude);
    ctx.fillStyle = '#070509';
    ctx.beginPath();
    ctx.moveTo(-8, -2);
    ctx.quadraticCurveTo(1, -5.7, 9, -4);
    ctx.quadraticCurveTo(14, -9, 19, -5);
    ctx.lineTo(23, -2);
    ctx.lineTo(18, -2);
    ctx.quadraticCurveTo(14, .5, 8, 1);
    ctx.quadraticCurveTo(3, 5, -9, 2);
    ctx.lineTo(-21, 6);
    ctx.lineTo(-18, 2);
    ctx.lineTo(-23, 2);
    ctx.lineTo(-24, -1);
    ctx.lineTo(-21, -4);
    ctx.lineTo(-15, -3);
    ctx.closePath();
    ctx.fill();
    wing(ctx, beat, 1, bank, amplitude);
    ctx.restore();
  }

  // Posición inicial, altura, escala, velocidad, fase, frecuencia y pendiente.
  const night = [
    [.18,.46,.098,.14,2,7.3,-.32], [.22,.28,.069,-.108,0,9.5,.18],
    [.39,.22,.042,-.14,4,10.4,-.13], [.91,.36,.055,.1,3,8.5,-.24],
    [.12,.51,.034,-.128,1,11,-.15], [.53,.38,.028,.086,2,9,-.22]
  ];
  const cover = [
    [.47,.30,.055,.069,4,7.7,-.22], [.35,.22,.031,.067,2,10.1,-.14],
    [.22,.54,.078,-.086,2,7.4,-.28], [.73,.16,.026,-.056,5,11.3,.07],
    [.1,.43,.043,.052,0,9,-.25], [.84,.7,.046,.07,4,8.2,-.31]
  ];

  function draw(now) {
    frame = 0;
    let running = false;
    for (const field of fields.values()) {
      if (!field.visible || !field.w || !field.h) continue;
      const {w, h, sprites} = field;
      // El reloj solo avanza mientras se ve la escena. Limitar los saltos
      // cuando el navegador omite fotogramas evita que el ave se teletransporte.
      const delta = field.last === null ? 0 : Math.max(0, Math.min(now - field.last, 40));
      field.elapsed += delta / 1000;
      field.last = now;
      for (const sprite of sprites) crow(sprite, field.elapsed, w, h);
      running = true;
    }
    if (running) frame = requestAnimationFrame(draw);
  }

  function update() {
    const loading = root.classList.contains('loading');
    const stopped = reduce.matches || root.dataset.motion === 'reduce' || document.hidden ||
      (loading && (!root.classList.contains('playing') || root.classList.contains('opening')));
    for (const [element, field] of fields) {
      const visible = !stopped && field.onScreen && field.intro === loading;
      if (visible !== field.visible) {
        field.last = null;
        field.visible = visible;
        element.style.visibility = visible ? 'visible' : 'hidden';
        element.closest('.stage')?.classList.toggle('paused', !visible);
      }
    }
    if (!frame) frame = requestAnimationFrame(draw);
  }

  const resize = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      const field = fields.get(target);
      const {width, height} = contentRect;
      field.w = width;
      field.h = height;
      // Un lienzo pequeño por ave. La traslación no repinta todo el cielo.
      const base = Math.max(320, Math.min(width, height * 1.8)) / 42;
      for (const sprite of field.sprites) {
        const canvas = sprite.ctx.canvas;
        sprite.scale = base * sprite.bird[2];
        sprite.span = 48 * sprite.scale;
        const px = Math.min(384, Math.ceil(sprite.span * 2 * Math.min(devicePixelRatio, 2)));
        if (canvas.width !== px) canvas.width = canvas.height = px;
        canvas.style.width = sprite.span * 2 + 'px';
        sprite.ctx.setTransform(px / 96, 0, 0, px / 96, px / 2, px / 2);
      }
    }
    update();
  });
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) fields.get(entry.target).onScreen = entry.isIntersecting;
    update();
  });
  for (const element of document.querySelectorAll('.flock')) {
    const intro = !!element.closest('.loader');
    const sprites = [];
    for (const bird of intro ? night : cover) {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      element.append(canvas);
      sprites.push({ ctx, bird });
    }
    fields.set(element, {
      intro, sprites, w: 0, h: 0, last: null, elapsed: 0, onScreen: false, visible: null
    });
    resize.observe(element);
    observer.observe(element);
  }
  new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['class', 'data-motion'] });
  reduce.addEventListener('change', update);
  document.addEventListener('visibilitychange', update);
})();
