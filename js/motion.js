'use strict';

(() => {
  const root = document.documentElement;
  const loader = document.querySelector('.loader');
  const motionButton = document.getElementById('motion-toggle');
  const gsap = window.gsap;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const minimal = () => reduce.matches || root.dataset.motion === 'reduce';
  let intro, observer, frame;
  let finished = false;

  const activation = document.getElementById('activation');
  const introDuration = 4050;
  function playCue() {
    if (document.hidden || minimal()) return;
    // Si el navegador bloquea el audio, la transición continúa en silencio.
    activation.play()?.catch(() => {});
  }

  function release() {
    clearTimeout(window.introTimeout);
    document.removeEventListener('portfolio:skip', finish);
    cancelAnimationFrame(frame);
    root.classList.remove('loading', 'opening', 'playing');
    loader.classList.remove('charged');
    document.querySelectorAll('.prepared').forEach(block => block.classList.remove('prepared'));
    loader.hidden = true;
  }

  function finish() {
    finished = true;
    intro?.revert();
    intro = null;
    release();
  }

  function reveal() {
    if (finished) return;
    loader.classList.add('charged');
    playCue();
    const dial = loader.querySelector('.dial');
    intro = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: finish })
      .to('.percent', { opacity: 0, duration: .24 }, .22)
      .to('.loader .flock', { opacity: 0, duration: .23 }, 0)
      .to('.eye', { opacity: 0, scale: 1.14, duration: .28 }, .08)
      .to('.night', { opacity: 0, duration: .52, ease: 'power1.inOut' }, .86)
      .fromTo('.dial .logo', { scale: .74 }, { opacity: 1, scale: 1, duration: .35 }, .22)
      .to('#progress', { opacity: .7, duration: .28 }, .33)
      .to(dial, { scale: 1.06, duration: .16 }, .46)
      .to(dial, { scale: .97, duration: .16 }, .62)
      .to(dial, { scale: 1.16, duration: .18 }, .78)
      .call(() => root.classList.add('opening'), [], .93)
      .to(dial, { scale: 1.65, opacity: 0, duration: .44 }, .93)
      .from('.portrait .figure', { opacity: 0, y: 36, duration: .85 }, .96)
      .from('.ink', { yPercent: 104, stagger: .09, duration: .72 }, 1.16)
      .from('.edition,.summary,.headline .actions,.glass,.kanji', {
        opacity: 0, y: 14, stagger: .055, duration: .48
      }, 1.41)
      .from('.mast,.dock', { opacity: 0, y: 12, stagger: .09, duration: .5 }, 1.76)
      .call(release, [], 1.73);
  }

  async function decodeImage(img) {
    try {
      await img.decode();
    } catch (error) {
      // Un cambio de orientación puede sustituir el srcset durante la decodificación.
      if (img.complete && !img.naturalWidth) throw error;
      await img.decode();
    }
  }

  function startIntro() {
    if (!root.classList.contains('loading') || !gsap || minimal() ||
        !document.fonts || !HTMLImageElement.prototype.decode) return finish();
    document.addEventListener('portfolio:skip', finish, { once: true });
    activation.volume = .65;
    activation.preload = 'auto';
    const arc = document.getElementById('progress');
    const label = loader.querySelector('.percent');
    const sections = [...document.querySelectorAll('main > section:not(.hero),footer')];
    const start = performance.now();
    let loaded = 0, value = 0, last = start, shown = 0;
    let elapsed = 0, nextSection = 160, readyFrames = 0;
    const sky = loader.querySelector('.sky');
    const resources = [
      ...Array.from(document.querySelectorAll('.portrait img,.night img'), decodeImage),
      document.fonts.load('600 1em "Space Grotesk"'),
      document.fonts.load('400 1em "IBM Plex Mono"')
    ];
    resources.forEach(resource => resource.then(() => loaded++).catch(finish));

    // Presentar primero la escena estática y dejar que se compongan sus capas.
    // En conexiones lentas, el anillo puede empezar aunque el cielo siga pendiente.
    function prepare(now) {
      if (finished) return;
      if (sky.complete && now - last < 45) readyFrames++;
      else readyFrames = 0;
      last = now;
      if (readyFrames >= 3 || now - start > 900) {
        root.classList.add('playing');
        frame = requestAnimationFrame(progress);
      } else frame = requestAnimationFrame(prepare);
    }

    function progress(now) {
      if (finished) return;
      // El tiempo limita la velocidad de presentación. La carga real limita el avance.
      const dt = Math.max(0, Math.min(40, now - last));
      last = now;
      elapsed += dt;
      // Distribuir el cálculo del contenido inferior durante la espera.
      // Al abrir la portada ya están fijadas todas las posiciones de scroll.
      if (sections.length && elapsed > nextSection) {
        sections.shift().classList.add('prepared');
        nextSection = elapsed + 240;
      }
      const t = Math.max(0, Math.min(1, elapsed / introDuration));
      const target = Math.min(loaded / resources.length, t * t * (3 - 2 * t));
      value += (target - value) * (1 - Math.exp(-dt / 64));
      const complete = target === 1 && value > .998 && !sections.length;
      const percent = complete ? 100 : Math.min(99, Math.floor(value * 100));
      if (percent !== shown) {
        shown = percent;
        label.textContent = percent + '%';
        label.setAttribute('aria-valuenow', percent);
      }
      arc.setAttribute('stroke-dashoffset', complete ? 0 : (1 - value) * 100);
      if (complete) reveal();
      else frame = requestAnimationFrame(progress);
    }
    frame = requestAnimationFrame(prepare);
  }

  function createPetals() {
    const field = document.querySelector('.embers');
    const points = [
      [42,16],[39,21],[86,17],[88,22],[84,33],[89,44],[81,43],
      [77,52],[95,48],[93,78],[41,68],[38,77],[34,70],[47,84],[92,35],[82,26],[46,25],
      [17,13],[26,9],[47,11],[52,19],[54,26],[48,49],[8,70],[18,86],[9,91],[28,79],
      [32,88],[43,61],[57,80],[72,72],[89,8],[79,15],[97,32],[93,56],[99,62],[86,83],
      [51,53],[54,66],[94,88],[46,70],[75,59],[26,66],[14,74],[22,17],[4,36],[6,47],[86,69]
    ];
    points.forEach(([x,y], i) => {
      const petal = document.createElement('i');
      if (x > 27 && x < 78 && y < 39) petal.className = 'over-face';
      petal.style.cssText = `left:${x}%;top:${y}%;--angle:${i * 48 - 21}deg;--delay:-${i * 1.3}s;--size:${4 + (i * 7) % 14}px;--speed:${5 + i % 6}s;--wind:${i % 2 ? -40 : 25}px`;
      field.append(petal);
    });
  }

  // Una observación por bloque. El navegador mueve las capas de la portada
  // y dispara las entradas sin medir cada tarjeta mientras se hace scroll.
  function scrollScenes() {
    if (!window.IntersectionObserver) return;
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const block = entry.target;
        observer.unobserve(block);
        if (entry.boundingClientRect.top > 0 && !block.matches(':focus-within')) {
          block.classList.add('arrive');
        }
      }
    }, { rootMargin: '0px 0px 24px' });
    document.querySelectorAll('.section-head,.stats,.project,#contacto').forEach(block => observer.observe(block));
  }

  function updateMotionLabel() {
    motionButton.hidden = reduce.matches;
    if (typeof t === 'function') motionButton.textContent = t(minimal() ? 'motion.enable' : 'motion.reduce');
  }

  function updateMotion() {
    updateMotionLabel();
    observer?.disconnect();
    document.querySelectorAll('.arrive').forEach(el => el.classList.remove('arrive'));
    if (minimal()) {
      activation.pause();
      return finish();
    }
    scrollScenes();
  }

  createPetals();
  document.addEventListener('focusin', event => {
    event.target.closest('.arrive')?.classList.remove('arrive');
  });
  startIntro();
  updateMotion();
  motionButton.addEventListener('click', () => {
    if (minimal()) delete root.dataset.motion;
    else root.dataset.motion = 'reduce';
    try { localStorage.setItem('portfolio-motion', minimal() ? 'reduce' : 'full'); } catch {}
    updateMotion();
  });
  reduce.addEventListener('change', updateMotion);
  document.addEventListener('portfolio:language', updateMotionLabel);
  window.addEventListener('pagehide', () => { activation.pause(); finish(); });
})();

