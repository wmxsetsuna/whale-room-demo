import { seedPacketSVG } from './seed-library.js';
import { cropMaturesAt } from './farm-crops.js';

const SVG_HANGER = `
  <svg class="gc-sched-hanger" viewBox="0 0 124 10" aria-hidden="true">
    <line x1="28" y1="0" x2="28" y2="10" stroke="#2B4583" stroke-width="1.6" stroke-dasharray="2 1.5"/>
    <line x1="96" y1="0" x2="96" y2="10" stroke="#2B4583" stroke-width="1.6" stroke-dasharray="2 1.5"/>
    <circle cx="28" cy="5" r="2.3" fill="#A8C3EC" stroke="#2B4583" stroke-width="1"/>
    <circle cx="96" cy="5" r="2.3" fill="#A8C3EC" stroke="#2B4583" stroke-width="1"/>
  </svg>`;

const SVG_SPROUT = `
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8,14 L8,7" stroke="#2B4583" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M8,8 C4.5,8 3,5.5 3.5,3 C6,3 8,4.8 8,8 Z" fill="#A8C3EC"/>
    <path d="M8,7 C11.5,7 13,4.5 12.5,2 C10,2 8,3.8 8,7 Z" fill="#2B4583"/>
  </svg>`;

const SVG_STAR = `
  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M6,1 L7.2,4.5 L11,5.5 L7.2,6.8 L6,10.5 L4.8,6.8 L1,5.5 L4.8,4.5 Z" fill="#A8C3EC"/>
  </svg>`;

const SVG_FRIEZE = `
  <svg class="gc-sched-frieze" viewBox="0 0 196 24" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0,14 Q48,5 102,13 T196,10 L196,24 L0,24 Z" fill="#A8C3EC" opacity="0.65"/>
    <g fill="#2B4583">
      <path d="M0,18 Q56,12 114,17 T196,14 L196,24 L0,24 Z"/>
      <!-- 左侧小篱笆剪影 -->
      <path d="M18,17 L18,10.5 L20,8.5 L22,10.5 L22,17 Z"/>
      <path d="M26,16.5 L26,10 L28,8 L30,10 L30,16.5 Z"/>
      <path d="M34,16 L34,9.5 L36,7.5 L38,9.5 L38,16 Z"/>
      <rect x="16" y="12.5" width="24" height="1.3"/>
      <!-- 右侧双叶小芽剪影 -->
      <path d="M166,16 L166,9.5" stroke="#2B4583" stroke-width="1.3"/>
      <path d="M166,11.5 C163,11.5 162,9.5 162.5,8 C164.5,8 166,9.5 166,11.5 Z"/>
      <path d="M166,10.5 C169,10.5 170,8.5 169.5,7 C167.5,7 166,8.5 166,10.5 Z"/>
    </g>
    <circle cx="100" cy="19.5" r="1.2" fill="#FBF6EA"/>
    <circle cx="107" cy="20" r="0.9" fill="#FBF6EA"/>
  </svg>`;

const SVG_WATERING_CAN = `
  <svg width="58" height="44" viewBox="0 0 56 44" aria-hidden="true">
    <ellipse cx="28" cy="38" rx="20" ry="4" fill="#A8C3EC" opacity="0.5"/>
    <path d="M18,22 L34,22 L36,36 L16,36 Z" fill="#2B4583"/>
    <path d="M34,26 L44,20 L46,23 L35,30 Z" fill="#2B4583"/>
    <ellipse cx="46" cy="21" rx="2" ry="3.2" fill="#A8C3EC" transform="rotate(-30 46 21)"/>
    <path d="M18,23 C12,23 12,33 17,33" fill="none" stroke="#2B4583" stroke-width="2.2"/>
    <path d="M21,22 C21,15 31,15 31,22" fill="none" stroke="#A8C3EC" stroke-width="2.2"/>
    <circle cx="26" cy="29" r="3" fill="#FBF6EA"/>
    <circle cx="49" cy="27" r="1.2" fill="#A8C3EC"/>
    <circle cx="51" cy="31" r="1.2" fill="#A8C3EC"/>
  </svg>`;

function countdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours) return `${hours}时${String(minutes).padStart(2, '0')}分`;
  if (minutes >= 10) return `${minutes}分`;
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// Instant varieties stay ripe if the device clock moves behind their sowing time.
function dueTime(crop) {
  return crop.days === 0 ? -Infinity : cropMaturesAt(crop);
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function setIcon(slot, icon) {
  if (slot.dataset.icon === icon) return;
  slot.innerHTML = seedPacketSVG(icon);
  slot.dataset.icon = icon;
}

export function initCropSchedule(container, { plots, onSelect, onHarvest, onOpenSeeds }) {
  const labels = new Map(plots.map(plot => [plot.id, `${plot.row}-${plot.column}`]));
  container.innerHTML = `
    <div class="gc-sched-root">
      ${SVG_HANGER}
      <div class="gc-sched-drop">
        <div class="gc-sched-card" id="crop-schedule-card">
          <div class="gc-sched-header">
            <div class="gc-sched-title-group">
              ${SVG_SPROUT}<span class="gc-sched-title">生长日程</span><span class="gc-sched-badge"></span>
            </div>
            <button type="button" class="gc-sched-collapse-btn" aria-expanded="true" aria-controls="crop-schedule-card">收起 ▴</button>
          </div>
          <div class="gc-sched-list" role="list" aria-label="按成熟时间排列的作物"></div>
          <div class="gc-sched-empty">
            ${SVG_WATERING_CAN}
            <div class="gc-sched-empty-title">土地都在休息呢</div>
            <div class="gc-sched-empty-desc">有种子时，小鲸鱼会来播种</div>
            <button type="button" class="gc-sched-empty-btn">打开种子库</button>
          </div>
          ${SVG_FRIEZE}
        </div>
        <button type="button" class="gc-sched-pill is-cream" aria-expanded="false" aria-controls="crop-schedule-card">
          <span class="gc-sched-pill-left">
            ${SVG_SPROUT}<span class="gc-sched-icon"></span>
            <span class="gc-sched-meta"><span class="gc-sched-pill-sub"></span><span class="gc-sched-pill-main"></span></span>
          </span>
          <span class="gc-sched-pill-arrow">▾</span><span class="gc-sched-pill-tag">展开 ▾</span>
        </button>
      </div>
    </div>`;

  const find = selector => container.querySelector(selector);
  const panel = container.closest('.room-panel');
  const card = find('.gc-sched-card'), pill = find('.gc-sched-pill');
  const collapse = find('.gc-sched-collapse-btn'), badge = find('.gc-sched-badge');
  const list = find('.gc-sched-list'), empty = find('.gc-sched-empty'), openSeeds = find('.gc-sched-empty-btn');
  const pillSprout = find('.gc-sched-pill-left > svg'), pillIcon = find('.gc-sched-pill .gc-sched-icon');
  const pillSub = find('.gc-sched-pill-sub'), pillMain = find('.gc-sched-pill-main');
  const arrow = find('.gc-sched-pill-arrow'), tag = find('.gc-sched-pill-tag');
  let rows = new Map(), selected = null, available = false, manualSize = false, timer;

  function makeRow(crop) {
    const element = document.createElement('div');
    element.className = 'gc-sched-row';
    element.dataset.id = crop.plotId;
    element.setAttribute('role', 'listitem');
    element.innerHTML = `
      <button type="button" class="gc-sched-select"></button>
      <span class="gc-sched-icon"></span>
      <div class="gc-sched-meta">
        <div class="gc-sched-row-top">
          <div class="gc-sched-name-wrap"><span class="gc-sched-name"></span><span class="gc-sched-plot"></span></div>
          <span class="gc-sched-time"></span>
          <button type="button" class="gc-sched-harvest-btn">${SVG_STAR}可收获</button>
        </div>
        <div class="gc-sched-track" aria-hidden="true"><div class="gc-sched-fill"></div></div>
      </div>`;
    const part = selector => element.querySelector(selector);
    const row = { element, crop, select: part('.gc-sched-select'), icon: part('.gc-sched-icon'),
      name: part('.gc-sched-name'), harvest: part('.gc-sched-harvest-btn'), time: part('.gc-sched-time'), fill: part('.gc-sched-fill') };
    setText(part('.gc-sched-plot'), labels.get(crop.plotId));
    row.time.id = 'schedule-time-' + crop.plotId;
    row.select.setAttribute('aria-describedby', row.time.id);
    row.select.addEventListener('click', () => onSelect(crop.plotId));
    row.harvest.addEventListener('click', () => onHarvest(row.crop));
    return row;
  }

  function revealSelection() {
    const row = rows.get(selected)?.element;
    if (!row || !available || card.hidden) return;
    const top = row.offsetTop - list.scrollTop;
    if (top < 0) list.scrollTop += top;
    else if (top + row.offsetHeight > list.clientHeight) list.scrollTop += top + row.offsetHeight - list.clientHeight;
  }

  function setSelected(plotId) {
    const changed = plotId !== selected;
    selected = plotId;
    for (const [id, row] of rows) {
      row.element.classList.toggle('is-selected', id === selected);
      row.select.setAttribute('aria-pressed', String(id === selected));
    }
    if (changed) revealSelection();
  }

  function tick() {
    const now = Date.now();
    let readyCount = 0;
    for (const row of rows.values()) {
      const ms = row.ends - now;
      const ready = ms <= 0;
      if (ready) readyCount++;
      row.element.classList.toggle('is-ready', ready);
      row.harvest.hidden = !ready;
      row.time.hidden = ready;
      setText(row.time, ready ? '可收获' : countdown(ms));
      const duration = row.ends - row.crop.plantedAt;
      const progress = ready ? 100 : Math.max(0, 100 * (1 - ms / duration));
      row.fill.style.width = `${progress.toFixed(2)}%`;
      row.fill.classList.toggle('is-growing', !ready);
    }
    const first = rows.values().next().value;
    const ready = readyCount > 0;
    setText(badge, ready ? `${readyCount}待收` : `${rows.size}块`);
    badge.classList.toggle('is-soft', !first);
    pill.classList.toggle('is-navy', ready);
    pill.classList.toggle('is-cream', !ready);
    pillSprout.toggleAttribute('hidden', Boolean(first));
    pillIcon.hidden = !first;
    pillSub.hidden = !first || ready;
    arrow.hidden = ready;
    tag.hidden = !ready;
    if (first) setIcon(pillIcon, first.crop.icon);
    if (ready) {
      setText(pillMain, `${first.crop.name}${readyCount > 1 ? `等 ${readyCount} 块` : ''}可收获`);
    } else if (first) {
      setText(pillSub, `最快成熟 · ${first.crop.name}`);
      setText(pillMain, countdown(first.ends - now));
    } else {
      setText(pillMain, '菜园空闲中');
    }
  }

  function runClock() {
    clearInterval(timer);
    if (!available || document.hidden) return;
    tick();
    if (rows.size) timer = setInterval(tick, 1000);
  }

  function setCrops(crops) {
    const ordered = [...crops].sort((a, b) => dueTime(a) - dueTime(b) || a.plotId.localeCompare(b.plotId));
    const next = new Map();
    const active = document.activeElement;
    const hadFocus = list.contains(active) || active === openSeeds;
    const scroll = list.scrollTop;
    for (const crop of ordered) {
      const old = rows.get(crop.plotId);
      const samePlanting = old && old.crop.seedId === crop.seedId && old.crop.plantedAt === crop.plantedAt && old.crop.plantingId === crop.plantingId;
      const row = samePlanting ? old : makeRow(crop);
      row.crop = crop;
      row.ends = dueTime(crop);
      setText(row.name, crop.name);
      setIcon(row.icon, crop.icon);
      const label = `${labels.get(crop.plotId)} 地块的${crop.name}`;
      row.select.setAttribute('aria-label', `选中 ${label}`);
      row.harvest.setAttribute('aria-label', `收获 ${label}`);
      next.set(crop.plotId, row);
    }
    for (const [id, row] of rows) {
      if (next.get(id) !== row) row.element.remove();
    }
    let index = 0;
    for (const row of next.values()) {
      const previous = list.children[index++];
      if (previous !== row.element) list.insertBefore(row.element, previous ?? null);
    }
    rows = next;
    empty.hidden = rows.size > 0;
    list.hidden = !rows.size;
    setSelected(selected);
    runClock();
    if (hadFocus && available && !card.hidden && (document.activeElement !== active || (active === openSeeds && empty.hidden))) {
      const fallback = rows.values().next().value?.select ?? openSeeds;
      (active.isConnected && active.offsetWidth ? active : fallback).focus({ preventScroll: true });
    }
    list.scrollTop = scroll;
  }

  function setExpanded(value) {
    const opening = value && card.hidden;
    card.hidden = !value;
    pill.hidden = value;
    container.dataset.expanded = String(value);
    if (opening) revealSelection();
  }

  function fitPanel() {
    if (available && !manualSize) setExpanded((panel?.clientWidth || window.innerWidth) > 700);
  }
  collapse.addEventListener('click', () => {
    manualSize = true;
    setExpanded(false);
    pill.focus({ preventScroll: true });
  });
  pill.addEventListener('click', () => {
    manualSize = true;
    setExpanded(true);
    collapse.focus({ preventScroll: true });
  });
  openSeeds.addEventListener('click', () => onOpenSeeds(openSeeds));
  document.addEventListener('visibilitychange', runClock);
  window.addEventListener('pageshow', runClock);
  if (panel) new ResizeObserver(fitPanel).observe(panel);

  function setAvailable(on) {
    available = on;
    container.hidden = !on;
    fitPanel();
    runClock();
  }
  setAvailable(false);
  setCrops([]);
  return { setCrops, setSelected, setAvailable };
}
