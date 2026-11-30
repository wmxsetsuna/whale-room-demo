import { matureCropSVG } from './farm-crop-view.js';

const ALL_SEASONS = ['春', '夏', '秋', '冬'];

function htmlText(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function seedPacketSVG(icon) {
  const crop = document.getElementById(`crop-${icon}`);
  const symbolId = crop?.localName === 'symbol' ? crop.id : 'bag';
  return `<svg aria-hidden="true"><use href="#${htmlText(symbolId)}" width="100%" height="100%"/></svg>`;
}

export function readSeedInventory(list) {
  if (!Array.isArray(list)) throw new TypeError('种子配置须为数组');
  const ids = new Set();
  return list.map((seed, index) => {
    if (!seed || typeof seed.id !== 'string' || !seed.id.trim() || ids.has(seed.id)) {
      throw new TypeError(`第 ${index + 1} 项种子需要唯一的 id`);
    }
    if (typeof seed.name !== 'string' || !seed.name.trim() ||
        !Number.isSafeInteger(seed.count) || seed.count < 0 || !Number.isSafeInteger(seed.days) || seed.days < 0) {
      throw new TypeError(`种子 ${seed.id} 的 name、count 或 days 无效`);
    }
    const warehouseFields = {};
    for (const key of ['unit', 'flavor', 'note']) {
      if (!Object.hasOwn(seed, key)) continue;
      if (typeof seed[key] !== 'string') throw new TypeError(`种子 ${seed.id} 的 ${key} 须为文本`);
      warehouseFields[key] = seed[key];
    }
    ids.add(seed.id);
    return {
      id: seed.id, name: seed.name, count: seed.count, days: seed.days,
      icon: typeof seed.icon === 'string' ? seed.icon : seed.id,
      seasons: ALL_SEASONS.filter(season => Array.isArray(seed.seasons) && seed.seasons.includes(season)),
      desc: typeof seed.desc === 'string' ? seed.desc : '',
      ...warehouseFields,
    };
  });
}

export function initSeedLibrary(initialSeeds, packetSheet, initialWarehouse = []) {
  document.getElementById('seed-packet-sheet').setAttribute('href', packetSheet);
  const button = document.getElementById('seedBtn');
  const overlay = document.getElementById('seedOverlay');
  const closeButton = document.getElementById('seedClose');
  const grid = document.getElementById('seedGrid');
  const detail = document.getElementById('seedDetail');
  const panel = document.getElementById('seedPanel');
  const emptyWarehouse = document.getElementById('warehouseEmpty');
  const warehouseBack = document.getElementById('warehouseBack');
  const tabs = {
    seeds: { button: document.getElementById('seedTabSeeds'), list: [], selected: -1 },
    warehouse: { button: document.getElementById('seedTabWarehouse'), list: [], selected: -1 },
  };
  let activeTab = 'seeds', closingTransition = null, opener = button;

  function itemArt(item) {
    return activeTab === 'seeds' ? seedPacketSVG(item.icon) : matureCropSVG(item.icon, item.id);
  }

  function renderGrid() {
    const { list, selected } = tabs[activeTab];
    const isSeeds = activeTab === 'seeds';
    const isEmptyWarehouse = !isSeeds && selected < 0;
    grid.hidden = isEmptyWarehouse;
    emptyWarehouse.hidden = !isEmptyWarehouse;
    if (selected < 0) {
      grid.innerHTML = isSeeds ? '<li class="seed-empty" role="presentation">种子库里还没有种子</li>' : '';
      return;
    }
    // Retain existing cards (and their entrance animation) as the whale works.
    const rows = new Map(Array.from(grid.children, row => [row.dataset.itemId, row]));
    list.forEach((item, i) => {
      let row = rows.get(item.id);
      if (!row) {
        row = document.createElement('li');
        row.className = 'seed-grid__item';
        row.setAttribute('role', 'presentation');
        row.dataset.itemId = item.id;
        row.innerHTML = `<button class="seed-card${isSeeds ? '' : ' seed-card--crop'}" type="button" role="option">
          <span class="seed-card__count"></span>${itemArt(item)}
          <span class="seed-card__name"></span><span class="seed-card__meta"></span></button>`;
      } else if (row.dataset.icon !== item.icon) {
        row.querySelector('svg').outerHTML = itemArt(item);
      }
      row.dataset.icon = item.icon;
      row.style.setProperty('--seed-index', i);
      rows.delete(item.id);
      const card = row.firstElementChild;
      const unit = item.unit || '个';
      card.classList.toggle('is-empty-item', !isSeeds && item.count === 0);
      card.dataset.index = i;
      card.tabIndex = i === selected ? 0 : -1;
      card.setAttribute('aria-selected', String(i === selected));
      card.setAttribute('aria-label', isSeeds
        ? `${item.name}种子，持有 ${item.count} 粒`
        : `${item.name}，库存 ${item.count} ${unit}`);
      card.querySelector('.seed-card__count').textContent = '×' + item.count;
      card.querySelector('.seed-card__name').textContent = item.name;
      const harvestLabel = item.totalHarvested > 0 ? `累计 ${item.totalHarvested} ${unit}` : '暂未收获';
      card.querySelector('.seed-card__meta').textContent = isSeeds ? item.days + ' 天成熟' : harvestLabel;
      if (grid.children[i] !== row) grid.insertBefore(row, grid.children[i] ?? null);
    });
    for (const obsolete of rows.values()) obsolete.remove();
  }

  function renderWarehouseDetail(crop) {
    if (!crop) return `<div class="detail warehouse-detail-empty">
      <h3>等待丰收时刻</h3>
      <p>收获后，选中作物即可查看库存、最近入库时间与丰收手记。</p>
    </div>`;
    const unit = htmlText(crop.unit || '个');
    const hasHarvest = crop.totalHarvested > 0 || crop.count > 0;
    const lastHarvest = crop.lastHarvestAt == null ? (hasHarvest ? '未记录' : '尚未收获') :
      new Date(crop.lastHarvestAt).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
    const status = crop.count > 0 ? '妥善存放中' : hasHarvest ? '暂无库存' : '未入库';
    return `<div class="detail detail--warehouse">
      <div class="detail__top">
        <div class="detail__art">${itemArt(crop)}</div>
        <div>
          <div class="detail__name-row"><h3 class="detail__name">${htmlText(crop.name)}</h3>
            ${crop.count > 0 ? '<span class="warehouse-fresh">新鲜</span>' : ''}</div>
          <dl class="detail__stats">
            <div><dt>库存</dt><dd><b>${crop.count}</b> ${unit}</dd></div>
            <div><dt>累计收获</dt><dd><b>${crop.totalHarvested}</b> ${unit}</dd></div>
          </dl>
        </div>
      </div>
      <div>
        <div class="detail__label">仓储信息</div>
        <dl class="warehouse-info">
          <div><dt>最近入库</dt><dd>${lastHarvest}</dd></div>
          <div><dt>风味特征</dt><dd>${htmlText(crop.flavor || '暂无记录')}</dd></div>
        </dl>
      </div>
      <div>
        <div class="detail__label">丰收手记</div>
        <p class="detail__desc">${htmlText(crop.note || '暂无手记')}</p>
      </div>
      <div class="warehouse-footer"><span>产季：${htmlText(crop.seasons?.join(' / ') || '未记录')}</span>
        <strong>${status}</strong></div>
    </div>`;
  }

  function renderDetail() {
    const { list, selected } = tabs[activeTab];
    if (activeTab === 'warehouse') {
      detail.innerHTML = renderWarehouseDetail(list[selected]);
      return;
    }
    const seed = list[selected];
    if (!seed) {
      detail.replaceChildren();
      return;
    }
    detail.innerHTML = `
      <div class="detail">
        <div class="detail__top">
          <div class="detail__art">${seedPacketSVG(seed.icon)}</div>
          <div>
            <h3 class="detail__name">${htmlText(seed.name)}</h3>
            <dl class="detail__stats">
              <div><dt>持有</dt><dd><b>${seed.count}</b> 粒</dd></div>
              <div><dt>成熟</dt><dd><b>${seed.days}</b> 天</dd></div>
            </dl>
          </div>
        </div>
        <div>
          <div class="detail__label">适合季节</div>
          <div class="seasons">${ALL_SEASONS.map(season =>
            `<span class="season${seed.seasons.includes(season) ? ' is-on' : ''}">${season}</span>`).join('')}</div>
        </div>
        <div>
          <div class="detail__label">简介</div>
          <p class="detail__desc">${htmlText(seed.desc)}</p>
        </div>
      </div>`;
  }

  function focusSelection() {
    const card = grid.querySelector('[aria-selected="true"]');
    const fallback = emptyWarehouse.hidden ? tabs[activeTab].button : warehouseBack;
    (card ?? fallback).focus({ preventScroll: true });
    if (!card || grid.scrollHeight <= grid.clientHeight) return;
    // Reveal the resting row, even while its paper is still moving into place.
    const row = card.parentElement;
    const inset = parseFloat(getComputedStyle(grid).paddingTop);
    const top = row.offsetTop - inset;
    const bottom = row.offsetTop + row.offsetHeight + inset;
    if (top < grid.scrollTop) grid.scrollTop = top;
    else if (bottom > grid.scrollTop + grid.clientHeight) grid.scrollTop = bottom - grid.clientHeight;
  }

  function updateList(tabName, items) {
    const tab = tabs[tabName];
    const previousSelection = tab.list[tab.selected];
    const index = items.findIndex(item => item.id === previousSelection?.id);
    const first = tabName === 'warehouse'
      ? items.findIndex(item => item.count > 0 || item.totalHarvested > 0)
      : items.length ? 0 : -1;
    tab.selected = first >= 0 && index >= 0 ? index : first;
    tab.list = items;
    if (tabName !== activeTab || !overlay.open) return;
    const focused = document.activeElement;
    const wasInList = grid.contains(focused) || focused === warehouseBack;
    renderGrid();
    if (JSON.stringify(items[tab.selected]) !== JSON.stringify(previousSelection)) {
      const scroll = detail.firstElementChild?.scrollTop ?? 0;
      renderDetail();
      if (detail.firstElementChild) detail.firstElementChild.scrollTop = scroll;
    }
    if (wasInList && (document.activeElement !== focused || !focused.getClientRects().length)) focusSelection();
  }

  function setSeeds(list) {
    updateList('seeds', readSeedInventory(list));
  }

  function setWarehouse(list) {
    updateList('warehouse', list);
  }

  function showTab(name) {
    if (name !== activeTab) {
      activeTab = name;
      grid.replaceChildren();
      grid.scrollTop = 0;
    }
    for (const [key, tab] of Object.entries(tabs)) {
      tab.button.setAttribute('aria-selected', String(key === name));
      tab.button.tabIndex = key === name ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', tabs[name].button.id);
    grid.setAttribute('aria-label', name === 'seeds' ? '持有的种子' : '已入库的作物');
    renderGrid();
    renderDetail();
  }

  function select(index, focus = false) {
    const tab = tabs[activeTab];
    if (index < 0 || index >= tab.list.length) return;
    if (index === tab.selected) {
      if (focus) focusSelection();
      return;
    }
    tab.selected = index;
    for (const card of grid.querySelectorAll('.seed-card')) {
      const active = Number(card.dataset.index) === index;
      card.setAttribute('aria-selected', String(active));
      card.tabIndex = active ? 0 : -1;
    }
    renderDetail();
    if (focus) focusSelection();
  }

  function open(trigger = button) {
    if (button.hidden || overlay.classList.contains('is-open')) return;
    opener = trigger;
    closingTransition = null;
    if (!overlay.open) {
      // Rebuild the cards for a fresh entrance when reopening the backpack.
      grid.replaceChildren();
      showTab('seeds');
      overlay.showModal();
      // Establish the folded position. Reversing a close keeps the existing cards in motion.
      overlay.getBoundingClientRect();
    } else if (activeTab !== 'seeds') showTab('seeds');
    overlay.classList.add('is-open');
    button.setAttribute('aria-expanded', 'true');
    focusSelection();
  }

  function finishClose() {
    closingTransition = null;
    overlay.close();
    if (!button.hidden) {
      const target = opener?.isConnected && opener.getClientRects().length ? opener : button;
      target.focus({ preventScroll: true });
    }
  }

  function close() {
    if (!overlay.open || !overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    button.setAttribute('aria-expanded', 'false');
    const fade = overlay.getAnimations().find(animation => animation.transitionProperty === 'opacity');
    if (!fade) {
      finishClose();
      return;
    }
    closingTransition = fade;
    const finish = () => { if (closingTransition === fade) finishClose(); };
    fade.finished.then(finish, finish);
  }

  function setAvailable(available) {
    button.hidden = !available;
    if (!available && overlay.open) {
      overlay.classList.remove('is-open');
      button.setAttribute('aria-expanded', 'false');
      finishClose();
    }
  }

  button.addEventListener('click', () => open());
  closeButton.addEventListener('click', close);
  for (const [name, tab] of Object.entries(tabs)) {
    tab.button.addEventListener('click', () => {
      if (activeTab !== name) showTab(name);
    });
    tab.button.addEventListener('keydown', event => {
      let target;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowRight': target = name === 'seeds' ? 'warehouse' : 'seeds'; break;
        case 'Home': target = 'seeds'; break;
        case 'End': target = 'warehouse'; break;
        default: return;
      }
      event.preventDefault();
      if (activeTab !== target) showTab(target);
      tabs[target].button.focus();
    });
  }
  warehouseBack.addEventListener('click', () => {
    showTab('seeds');
    focusSelection();
  });
  overlay.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  overlay.addEventListener('click', event => {
    if (event.target === overlay) close();
  });
  grid.addEventListener('click', event => {
    const card = event.target.closest('.seed-card');
    if (card) select(Number(card.dataset.index));
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      const stops = Array.from(overlay.querySelectorAll('button:not([tabindex="-1"])'))
        .filter(el => el.getClientRects().length);
      const first = stops[0], last = stops[stops.length - 1];
      if ((event.shiftKey && document.activeElement === first) ||
          (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (!grid.contains(event.target)) return;
    const { selected, list } = tabs[activeTab];
    const columns = getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length;
    const targets = {
      ArrowLeft: selected - 1, ArrowRight: selected + 1,
      ArrowUp: selected - columns, ArrowDown: selected + columns,
      Home: 0, End: list.length - 1,
    };
    if (Object.hasOwn(targets, event.key)) {
      event.preventDefault();
      select(targets[event.key], true);
    }
  });

  setSeeds(initialSeeds);
  setWarehouse(initialWarehouse);
  return { setAvailable, setSeeds, setWarehouse, open, close };
}
