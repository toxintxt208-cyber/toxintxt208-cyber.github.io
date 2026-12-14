/* ==========================================================================
   Demostraciones conceptuales — interacciones compartidas
   ========================================================================== */

'use strict';

const STORAGE_KEY = 'portfolio-lang';
const SUPPORTED = ['es', 'en'];

const uiText = {
  es: {
    added: 'Añadido al carrito',
    cart: 'Carrito',
    receiptOne: 'Compra simulada: 1 artículo por {total}.',
    receiptMany: 'Compra simulada: {count} artículos por {total}.',
    remove: 'Quitar una unidad de',
    increase: 'Añadir una unidad de',
    period: 'Últimos {days} días'
  },
  en: {
    added: 'Added to cart',
    cart: 'Cart',
    receiptOne: 'Simulated purchase: 1 item for {total}.',
    receiptMany: 'Simulated purchase: {count} items for {total}.',
    remove: 'Remove one unit of',
    increase: 'Add one unit of',
    period: 'Last {days} days'
  }
};

let lang = 'es';
const description = document.querySelector('meta[name="description"]');
const descriptionEs = description?.content;
try {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (SUPPORTED.includes(saved)) lang = saved;
} catch (error) {
  /* Se mantiene el idioma por defecto. */
}

function t(key) {
  return (uiText[lang] && uiText[lang][key]) || key;
}

function applyLang(next) {
  lang = SUPPORTED.includes(next) ? next : 'es';
  document.documentElement.lang = lang;
  if (description) {
    description.content = (lang === 'en' && description.dataset.enDescription) || descriptionEs;
  }

  document.querySelectorAll('[data-es]').forEach((el) => {
    const value = el.dataset[lang];
    if (typeof value === 'string') el.textContent = value;
  });

  document.querySelectorAll('[data-es-aria]').forEach((el) => {
    const value = el.dataset[lang + 'Aria'];
    if (typeof value === 'string') el.setAttribute('aria-label', value);
  });

  document.querySelectorAll('[data-es-alt]').forEach((el) => {
    const value = el.dataset[lang + 'Alt'];
    if (typeof value === 'string') el.setAttribute('alt', value);
  });

  document.querySelectorAll('[data-demo-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.demoLang === lang));
  });

  if (document.body.dataset['title' + (lang === 'es' ? 'Es' : 'En')]) {
    document.title = document.body.dataset['title' + (lang === 'es' ? 'Es' : 'En')];
  }

  const cartLabel = document.querySelector('[data-cart-label]');
  if (cartLabel) cartLabel.textContent = t('cart');

  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch (error) {
    /* Sin persistencia el cambio de idioma sigue funcionando. */
  }
  document.dispatchEvent(new Event('demo-language-change'));
}

/* ---------- Notificación ---------- */
let toastTimer = null;

function toast(message) {
  const box = document.getElementById('demo-toast');
  const text = document.getElementById('demo-toast-text');
  if (!box || !text) return;

  text.textContent = message;
  box.classList.add('is-on');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box.classList.remove('is-on'), 2800);
}

/* ---------- Aparición al desplazarse ---------- */
function initReveal() {
  const items = Array.from(document.querySelectorAll('.reveal'));
  if (!items.length) return;

  if (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    !('IntersectionObserver' in window)
  ) {
    items.forEach((item) => item.classList.add('is-in'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.03 }
  );

  document.documentElement.classList.add('has-reveal');
  items.forEach((item) => observer.observe(item));
}

/* ---------- Tienda ---------- */
function initStore() {
  const grid = document.getElementById('store-grid');
  if (!grid) return;

  const filters = Array.from(document.querySelectorAll('[data-filter]'));
  const products = Array.from(grid.querySelectorAll('[data-cat]'));
  const cartButton = document.getElementById('cart-button');
  const dialog = document.getElementById('cart-dialog');
  const cartCount = document.getElementById('cart-count');
  const list = dialog.querySelector('[data-cart-items]');
  const empty = dialog.querySelector('[data-cart-empty]');
  const total = dialog.querySelector('[data-cart-total]');
  const checkout = dialog.querySelector('[data-cart-checkout]');
  const result = dialog.querySelector('[data-cart-result]');
  const basket = new Map();
  let cartSummary;
  let receipt;

  function renderCart() {
    const active = document.activeElement;
    const activeRow = active.closest('[data-cart-row]');
    const activeAction = active.dataset.cartAction;
    const currency = new Intl.NumberFormat(lang === 'es' ? 'es-US' : 'en-US', {
      style: 'currency', currency: 'USD', maximumFractionDigits: 0
    });
    let count = 0;
    let amount = 0;
    list.replaceChildren();

    for (const [product, quantity] of basket) {
      const heading = product.querySelector('h3');
      const name = heading.dataset[lang] || heading.textContent;
      const price = Number(product.querySelector('[data-price]').dataset.price);
      count += quantity;
      amount += price * quantity;

      const item = document.createElement('li');
      item.dataset.cartRow = String(products.indexOf(product));
      const details = document.createElement('div');
      const title = document.createElement('b');
      title.textContent = name;
      const subtotal = document.createElement('p');
      subtotal.textContent = currency.format(price * quantity);
      details.append(title, subtotal);
      const controls = document.createElement('div');
      controls.className = 'basket-quantity';
      const units = document.createElement('span');
      units.textContent = String(quantity);
      controls.append(
        quantityButton(product, name, -1), units, quantityButton(product, name, 1)
      );
      item.append(details, controls);
      list.append(item);
    }

    cartCount.textContent = String(count);
    total.textContent = currency.format(amount);
    empty.hidden = count > 0;
    checkout.disabled = count === 0;
    cartSummary = { count, amount };
    result.textContent = receipt
      ? t(receipt.count === 1 ? 'receiptOne' : 'receiptMany')
        .replace('{count}', receipt.count).replace('{total}', currency.format(receipt.amount))
      : '';
    if (activeRow) {
      const matching = list.querySelector(
        `[data-cart-row="${activeRow.dataset.cartRow}"] [data-cart-action="${activeAction}"]`
      );
      (matching || list.querySelector('button') || dialog.querySelector('button')).focus();
    }
  }

  function changeQuantity(product, step) {
    receipt = undefined;
    const quantity = (basket.get(product) || 0) + step;
    if (quantity > 0) basket.set(product, quantity);
    else basket.delete(product);
    renderCart();
  }

  function quantityButton(product, name, step) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'basket-control';
    button.dataset.cartAction = String(step);
    button.textContent = step < 0 ? '−' : '+';
    button.setAttribute('aria-label', `${t(step < 0 ? 'remove' : 'increase')} ${name}`);
    button.addEventListener('click', () => changeQuantity(product, step));
    return button;
  }

  cartButton.addEventListener('click', () => dialog.showModal());
  checkout.addEventListener('click', () => {
    if (!basket.size) return;
    receipt = cartSummary;
    basket.clear();
    renderCart();
    result.focus();
  });
  document.addEventListener('demo-language-change', renderCart);
  renderCart();

  filters.forEach((button) => {
    button.addEventListener('click', () => {
      const filter = button.dataset.filter;
      filters.forEach((btn) =>
        btn.setAttribute('aria-pressed', String(btn === button))
      );
      products.forEach((product) => {
        const show = filter === 'all' || product.dataset.cat === filter;
        product.hidden = !show;
      });
    });
  });

  grid.querySelectorAll('[data-add]').forEach((button) => {
    button.addEventListener('click', () => {
      changeQuantity(button.closest('[data-cat]'), 1);
      toast(t('added'));
    });
  });
}

/* ---------- Dashboard ---------- */
const dashData = {
  '7d': {
    kpis: { orders: 412, conversion: 0.038, churn: 0.012 },
    deltas: { orders: 0.041, conversion: -0.004, churn: 0.001 },
    revenue: [899, 1230, 1040, 1561, 1371, 1702, 1442, 1844, 1490, 1986, 1679, 2176],
    previousRevenue: [693, 1130, 1233, 950, 1387, 1233, 1720, 1489, 1618, 1823, 1772, 1976],
    channelSales: [7921, 5710, 2947, 1842],
    traffic: [55, 28, 17]
  },
  '30d': {
    kpis: { orders: 1684, conversion: 0.041, churn: 0.009 },
    deltas: { orders: 0.096, conversion: 0.006, churn: -0.002 },
    revenue: [3639, 5025, 4418, 6064, 5545, 6758, 5111, 7104, 6411, 7624, 6844, 8317],
    previousRevenue: [3019, 3774, 4246, 5095, 4435, 5756, 5190, 5756, 6227, 6888, 6605, 7831],
    channelSales: [34973, 19672, 12386, 5829],
    traffic: [62, 22, 16]
  },
  '90d': {
    kpis: { orders: 4912, conversion: 0.044, churn: 0.008 },
    deltas: { orders: 0.142, conversion: 0.009, churn: -0.001 },
    revenue: [12190, 11215, 15116, 14140, 18041, 16822, 19748, 18529, 21211, 20235, 22917, 24136],
    previousRevenue: [9340, 10602, 9340, 12369, 13379, 14641, 14893, 16913, 20194, 16913, 19942, 21709],
    channelSales: [79291, 70719, 42860, 21430],
    traffic: [58, 24, 18]
  }
};

function initDashboard() {
  const rangeWrap = document.querySelector('[data-range-group]');
  if (!rangeWrap) return;

  const buttons = Array.from(rangeWrap.querySelectorAll('[data-range]'));
  const salesChannels = document.querySelectorAll('[data-sales-channel]');
  const trafficDonut = document.querySelector('[data-traffic-donut]');
  const trafficLeading = document.querySelector('[data-traffic-leading]');
  const trafficShares = document.querySelectorAll('[data-traffic-share]');
  const orderRows = document.querySelectorAll('[data-order-age]');
  const revenueTicks = document.querySelectorAll('[data-revenue-tick]');
  const revenueRows = document.querySelectorAll('[data-revenue-values] tr');
  const period = document.querySelector('[data-period]');
  const line = document.querySelector('[data-revenue-line]');
  const area = document.querySelector('[data-revenue-area]');
  const previous = document.querySelector('[data-revenue-previous]');
  const exportButton = document.querySelector('[data-export-revenue]');
  const links = Array.from(document.querySelectorAll('.dash-nav a'));
  let activeRange = '30d';

  function renderRevenue(current, prior, currency, whole) {
    const intervals = revenueTicks.length - 1;
    const roundedStep = Math.ceil(Math.max(...current, ...prior) / (intervals * 1000)) * 1000;
    const maximum = roundedStep * intervals;
    revenueTicks.forEach((tick, index) => {
      tick.textContent = whole.format(maximum - index * roundedStep);
    });

    const chartPath = (series) => series.map((value, index) => {
      const x = Math.round(index * 640 / (series.length - 1));
      const y = Math.round(210 - value * 210 / maximum);
      return `${index === 0 ? 'M' : 'L'}${x} ${y}`;
    }).join(' ');

    const currentPath = chartPath(current);
    line.setAttribute('d', currentPath);
    area.setAttribute('d', `${currentPath} L640 210 L0 210 Z`);
    previous.setAttribute('d', chartPath(prior));

    revenueRows.forEach((row, index) => {
      const [currentAmount, previousAmount] = row.querySelectorAll('data');
      currentAmount.value = current[index];
      currentAmount.textContent = currency.format(current[index]);
      previousAmount.value = prior[index];
      previousAmount.textContent = currency.format(prior[index]);
    });
  }

  function updateNav() {
    const hash = window.location.hash || '#demo-main';
    links.forEach((link) => {
      const active = link.hash === hash;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  const update = (range) => {
    const data = dashData[range];
    if (!data) return;
    const locale = lang === 'es' ? 'es-BO' : 'en-US';
    const currency = new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'USD', maximumFractionDigits: 0
    });
    const shortCurrency = new Intl.NumberFormat(locale, {
      style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0
    });
    const whole = new Intl.NumberFormat(locale);
    const percentOptions = { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 };
    const percent = new Intl.NumberFormat(locale, percentOptions);
    const delta = new Intl.NumberFormat(locale, { ...percentOptions, signDisplay: 'exceptZero' });
    const formatters = { revenue: currency, orders: whole, conversion: percent, churn: percent };

    const revenue = data.revenue.reduce((total, amount) => total + amount, 0);
    const previousRevenue = data.previousRevenue.reduce((total, amount) => total + amount, 0);
    const kpis = { ...data.kpis, revenue };
    const deltas = { ...data.deltas, revenue: (revenue - previousRevenue) / previousRevenue };

    Object.entries(kpis).forEach(([key, value]) => {
      const el = document.querySelector(`[data-kpi="${key}"]`);
      if (el) el.textContent = formatters[key].format(value);
    });

    Object.entries(deltas).forEach(([key, value]) => {
      const el = document.querySelector(`[data-kpi-delta="${key}"]`);
      if (el) {
        el.textContent = delta.format(value);
        const isDown = value < 0;
        const isUnfavorable = key === 'churn' ? !isDown : isDown;
        el.parentElement.classList.toggle('is-down', isUnfavorable);
        el.parentElement.querySelector('svg')?.classList.toggle('trend-down', isDown);
      }
    });

    const largestSale = Math.max(...data.channelSales);
    salesChannels.forEach((channel, index) => {
      const sales = data.channelSales[index];
      const amount = channel.querySelector('data');
      amount.value = sales;
      amount.textContent = shortCurrency.format(sales);
      channel.querySelector('.sales-bar span').style.setProperty('--h', `${sales * 100 / largestSale}%`);
    });

    const [directShare, searchShare] = data.traffic;
    trafficDonut.style.setProperty('--direct-end', `${directShare}%`);
    trafficDonut.style.setProperty('--search-end', `${directShare + searchShare}%`);
    trafficLeading.textContent = `${directShare}%`;
    trafficShares.forEach((share, index) => {
      share.textContent = `${data.traffic[index]}%`;
    });

    const days = Number.parseInt(range, 10);
    orderRows.forEach((row) => {
      row.hidden = Number(row.dataset.orderAge) >= days;
    });
    period.textContent = t('period').replace('{days}', days);
    renderRevenue(data.revenue, data.previousRevenue, shortCurrency, whole);
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      buttons.forEach((btn) =>
        btn.setAttribute('aria-pressed', String(btn === button))
      );
      activeRange = button.dataset.range;
      update(activeRange);
    });
  });
  exportButton.addEventListener('click', () => {
    const { revenue, previousRevenue } = dashData[activeRange];
    const rows = revenue.map((value, index) => [index + 1, value, previousRevenue[index]].join(','));
    const csv = ['interval,revenue_usd,previous_revenue_usd', ...rows].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = `pulse-revenue-${activeRange}.csv`;
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  exportButton.hidden = false;
  document.addEventListener('demo-language-change', () => update(activeRange));
  window.addEventListener('hashchange', updateNav);
  updateNav();
  update(activeRange);
  rangeWrap.hidden = false;
}

/* ---------- Escenarios de Northline ---------- */
function initScenarios() {
  const choices = document.querySelector('.corp-scenario-choices');
  if (!choices) return;

  const buttons = [...choices.querySelectorAll('button')];
  function show(selected) {
    for (const button of buttons) {
      const active = button === selected;
      button.setAttribute('aria-pressed', String(active));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    }
  }

  buttons.forEach((button) => button.addEventListener('click', () => show(button)));
  show(buttons[0]);
  choices.hidden = false;
}

/* ---------- Galería creativa ---------- */
function initLightbox() {
  const dialog = document.getElementById('lightbox');
  if (!dialog) return;

  const image = dialog.querySelector('img');
  const caption = dialog.querySelector('[data-lightbox-caption]');
  const close = dialog.querySelector('[data-lightbox-close]');
  const error = dialog.querySelector('[data-lightbox-error]');
  const download = dialog.querySelector('[data-lightbox-download]');
  const items = Array.from(document.querySelectorAll('.cr-item'));
  let index = 0;

  function show(next) {
    index = (next + items.length) % items.length;
    const item = items[index];
    error.hidden = true;
    image.hidden = false;
    image.alt = item.dataset[lang + 'Alt'] || '';
    image.src = item.dataset.full;
    download.setAttribute('href', item.dataset.full);
    download.hidden = false;
    const title = item.dataset[lang === 'es' ? 'captionEs' : 'captionEn'];
    caption.textContent = `${index + 1} / ${items.length} · ${title}`;
  }

  items.forEach((item, itemIndex) => {
    item.addEventListener('click', () => {
      show(itemIndex);
      dialog.showModal();
    });
  });
  dialog.querySelectorAll('[data-lightbox-step]').forEach((button) => {
    button.addEventListener('click', () => show(index + Number(button.dataset.lightboxStep)));
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  image.addEventListener('error', () => {
    image.hidden = true;
    error.hidden = false;
    if (document.activeElement === download) close.focus();
    download.hidden = true;
  });

  close.addEventListener('click', () => dialog.close());

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}

/* ---------- Inicio ---------- */
function init() {
  if (new URLSearchParams(window.location.search).has('preview')) {
    document.body.classList.add('is-preview');
  }

  document.querySelectorAll('[data-demo-lang]').forEach((button) => {
    button.addEventListener('click', () => applyLang(button.dataset.demoLang));
  });

  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  applyLang(lang);
  initReveal();
  initStore();
  initDashboard();
  initScenarios();
  initLightbox();
}

init();
