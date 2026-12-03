import { matureCropSVG } from './farm-crop-view.js';

const bookIcon = `<svg class="hud-button__icon" viewBox="0 0 32 32" aria-hidden="true">
  <path fill="#A8C3EC" d="M6 5h19l2 2v21H8l-3-2V7Z"/>
  <path fill="#FBF6EA" d="M6 3h18v21H7.5Q5 24 5 26V6q0-3 1-3Z"/>
  <path fill="none" stroke="#2B4583" stroke-width="1.8" d="M9 3v20m-2 3h17"/>
  <path fill="#7598cd" d="M12 12c1-4 7-4 8-.3l2-1q0 4-3 4-3 3-6 0Z"/>
</svg>`;

const settings = [
  { key: 'ambientLight', title: '暖光壁炉与落地灯', options: [['auto', '自动'], ['on', '开启'], ['off', '关闭']] },
  { key: 'projection', title: '墙面投影', options: [['off', '关闭'], ['whale-sea', '深海鲸群'], ['shenzhen-bay', '深圳晚霞'], ['manor-album', '庄园绘本']] },
  { key: 'audioMode', title: '鲸语留声机', options: [['off', '关闭'], ['musicbox', '鲸语八音盒'], ['ocean', '海浪风铃']] },
];

function settingGroup({ key, title, options }) {
  return `<fieldset class="living-setting"><legend>${title}</legend><div>
    ${options.map(([value, label]) => `<label><input type="radio" name="${key}" value="${value}"/><span>${label}</span></label>`).join('')}
  </div></fieldset>`;
}

export function initLivingShowcase({ onChange }) {
  document.querySelector('.map-actions').insertAdjacentHTML('afterbegin', `<button class="hud-button living-btn" id="livingBtn"
    type="button" hidden aria-haspopup="dialog" aria-controls="livingOverlay" aria-expanded="false">
    <span class="hud-button__face">${bookIcon}<span class="hud-button__label"><b>客厅手记</b></span></span>
  </button>`);
  const button = document.getElementById('livingBtn');
  const dialog = document.createElement('dialog');
  dialog.id = 'livingOverlay';
  dialog.className = 'living-overlay';
  dialog.setAttribute('aria-labelledby', 'livingTitle');
  dialog.innerHTML = `<div class="living-journal">
    <header class="living-head">${bookIcon}<h2 id="livingTitle">客厅手记</h2>
      <button type="button" class="living-close" aria-label="关闭客厅手记">×</button>
    </header>
    <div class="living-tabs" role="tablist" aria-label="手记分页">
      <button type="button" id="livingHarvestTab" role="tab" aria-controls="livingHarvestPage" aria-selected="true">庄园丰收陈列</button>
      <button type="button" id="livingRemoteTab" role="tab" aria-controls="livingRemotePage" aria-selected="false" tabindex="-1">客厅氛围遥控</button>
    </div>
    <section id="livingHarvestPage" class="living-page" role="tabpanel" aria-labelledby="livingHarvestTab" tabindex="0">
      <div class="living-platter"><span>今日茶盘</span><p></p></div>
      <ul class="living-cabinet" aria-label="丰收陈列"></ul>
    </section>
    <section id="livingRemotePage" class="living-page living-remote" role="tabpanel" aria-labelledby="livingRemoteTab" hidden>
      ${settings.map(settingGroup).join('')}
    </section>
  </div>`;
  document.body.append(dialog);
  const cupboard = dialog.querySelector('.living-cabinet');
  const tea = dialog.querySelector('.living-platter p');
  const tabs = [...dialog.querySelectorAll('[role="tab"]')];
  const pages = [...dialog.querySelectorAll('[role="tabpanel"]')];
  const controls = [...dialog.querySelectorAll('input')];
  let state = { warehouse: [], platter: [], ambientLight: 'auto', projection: 'off', audioMode: 'off' };
  let harvestDirty = true;

  function render() {
    if (harvestDirty) {
      const cards = state.warehouse.map(crop => {
        const count = crop.totalHarvested ?? crop.count;
        const card = document.createElement('li');
        card.className = 'living-card' + (count ? '' : ' is-locked');
        card.dataset.crop = crop.id;
        card.innerHTML = `<div class="living-card__top"><div class="living-card__art">${matureCropSVG(crop.icon, crop.id)}</div>
          <div><h3></h3><span class="living-count"></span></div></div>
          <p class="living-flavor"></p><p class="living-note"></p>`;
        card.querySelector('h3').textContent = crop.name;
        card.querySelector('.living-count').textContent = `已收获 ${count} ${crop.unit || '份'}`;
        card.querySelector('.living-flavor').textContent = crop.flavor;
        card.querySelector('.living-note').textContent = crop.note;
        return card;
      });
      cupboard.replaceChildren(...cards);
      tea.textContent = state.platter.length
        ? '花茶 · ' + state.platter.map(crop => crop.name).join('、')
        : '蓝鲸花茶 · 黄油小饼干';
      harvestDirty = false;
    }
    for (const input of controls) input.checked = state[input.name] === input.value;
  }

  function update(changes) {
    if (changes.warehouse && changes.warehouse !== state.warehouse ||
        changes.platter && changes.platter !== state.platter) harvestDirty = true;
    state = { ...state, ...changes };
    if (dialog.open) render();
  }

  function selectPage(index, focus = false) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(index === i));
      tab.tabIndex = index === i ? 0 : -1;
      pages[i].hidden = index !== i;
    });
    if (focus) tabs[index].focus();
  }

  function open() {
    if (button.hidden || dialog.open) return;
    render();
    selectPage(0);
    pages[0].scrollTop = 0;
    dialog.showModal();
    button.setAttribute('aria-expanded', 'true');
    tabs[0].focus({ preventScroll: true });
  }
  function close() {
    if (!dialog.open) return;
    dialog.close();
    button.setAttribute('aria-expanded', 'false');
    if (!button.hidden) button.focus({ preventScroll: true });
  }
  function setAvailable(available) {
    button.hidden = !available;
    if (!available) close();
  }
  button.addEventListener('click', open);
  dialog.querySelector('.living-close').addEventListener('click', close);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectPage(index));
    tab.addEventListener('keydown', event => {
      const destination = { ArrowLeft: 1 - index, ArrowRight: 1 - index, Home: 0, End: 1 }[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      selectPage(destination, true);
    });
  });
  for (const input of controls) {
    input.addEventListener('change', () => {
      if (input.checked) onChange(input.name, input.value);
    });
  }
  return { setAvailable, update, open, close };
}
