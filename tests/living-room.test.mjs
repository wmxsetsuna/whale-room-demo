import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { configureNavigation, findPath, isWalkable, nearestWalkable, segmentWalkable, navigationStats, pointInPolygon } from '../src/navigation.js';
import { chooseActivity } from '../src/free-activities.js';
import { createFarmCrops } from '../src/farm-crops.js';
import { selectTeaCrops, createLivingPreferences, isAmbientActive, nextProjection, LIVING_PREFS_KEY } from '../src/living-art.js';
import { createLivingAudio, nextAudioMode } from '../src/living-audio.js';
import { livingClickTarget, toggleLivingEnvironment } from '../src/living-interactions.js';
import { rooms, nextTravel } from '../src/room-map.js';

const json = file => JSON.parse(readFileSync(new URL('../assets/' + file, import.meta.url), 'utf8'));
const scene = json('living/scene.json');
const periods = ['day', 'dusk', 'dawn'];
const xy = ({x, y}) => ({x, y});

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

test('a visible whale receives overlapping living clicks unless the clicked furnishing covers it', () => {
  const point = scene.anchors.sofaSeat;
  const pet = p => p === point;
  for (const target of ['sofa','window','projection','aquarium','tea-table','fireplace','floor-lamp','phonograph']) {
    // A different furniture mask can be active at the same time.
    assert.equal(livingClickTarget(point, target, ['other'], pet), 'pet', target);
    assert.equal(livingClickTarget(point, target, [], () => false), target);
  }
  for (const {id} of scene.furniture) {
    assert.equal(livingClickTarget(point, id, [id], () => assert.fail('foreground already captured click')), id);
  }
  assert.equal(livingClickTarget(point, null, ['sofa'], pet), 'pet');
  assert.equal(livingClickTarget(point, null, [], () => false), null);
});

test('scene controls apply one setting immediately while furniture visits fall through', () => {
  const prefs = createLivingPreferences(memoryStorage());
  const audio = createLivingAudio({ AudioContext: null });
  const calls = [];
  const inputs = {
    period: 'dusk',
    get prefs() { return prefs.get(); },
    changeSetting(key, value) { prefs.set({ [key]: value }); },
    audio: {
      unlock() { calls.push('unlock'); audio.unlock(); },
      cycle() { calls.push('cycle'); return audio.cycle(); },
    },
  };
  assert.equal(toggleLivingEnvironment('fireplace', inputs), '让灯火歇一会儿');
  assert.equal(prefs.get().ambientLight, 'off');
  assert.equal(toggleLivingEnvironment('floor-lamp', inputs), '炉火和灯都暖起来了');
  assert.equal(prefs.get().ambientLight, 'on');
  for (const expected of ['whale-sea','shenzhen-bay','manor-album','off']) {
    assert.ok(toggleLivingEnvironment('projection', inputs));
    assert.equal(prefs.get().projection, expected);
  }
  for (const mode of ['musicbox','ocean','off']) {
    assert.ok(toggleLivingEnvironment('phonograph', inputs));
    assert.deepEqual(audio.snapshot(), {mode, active:false, playing:false});
  }
  const saved = prefs.get();
  for (const id of ['sofa','tea-table','window','aquarium']) assert.equal(toggleLivingEnvironment(id, inputs), null);
  assert.deepEqual(prefs.get(), saved);
  assert.deepEqual(calls, ['unlock','cycle','unlock','cycle','unlock','cycle']);
});

test('living masks use the accepted cutout positions and have six corresponding ground footprints', () => {
  assert.equal(scene.width, 2048);
  assert.equal(scene.height, 2048);
  assert.deepEqual(scene.viewBox, [80, 110, 1880, 1790]);
  const layers = json('living/layers.json').layers;
  assert.equal(scene.furniture.length, 6);
  assert.equal(new Set(scene.furniture.map(layer => layer.index)).size, 6);
  for (const {index, ...layer} of scene.furniture) {
    assert.deepEqual(layer, layers.find(item => item.id === layer.id));
    assert.ok(scene.navigation.obstacles.some(item => item.id === layer.id && item.polygon.length >= 3));
  }
});

test('every living approach belongs to the main floor component, with safe routes in both directions', t => {
  configureNavigation(scene.navigation);
  t.after(() => configureNavigation());
  const {spawn, waypoints, clearance, gridStep} = scene.navigation;
  assert.equal(clearance, 20);
  assert.equal(gridStep, 18);
  assert.deepEqual(waypoints.map(p => p.id).sort(), ['aquarium','fireplace','phonograph','rug','sofa','tea','window']);
  assert.deepEqual(xy(waypoints.find(p => p.id === 'sofa')), scene.anchors.sofaApproach);
  assert.deepEqual(xy(waypoints.find(p => p.id === 'rug')), xy(spawn));
  const anchors = [spawn, ...waypoints, scene.anchors.sofaApproach].map(xy);
  const {nodes, reachableNodes} = navigationStats();
  assert.ok(nodes > 0);
  assert.equal(reachableNodes, nodes);
  for (const start of anchors) {
    assert.ok(isWalkable(start));
    assert.deepEqual(nearestWalkable(start), start);
    for (const end of anchors) {
      if (start.x === end.x && start.y === end.y) continue;
      const path = findPath(start, end);
      assert.deepEqual(path.at(-1), end);
      let prev = start;
      for (const step of path) {
        assert.ok(segmentWalkable(prev, step));
        assert.ok(isWalkable(step));
        prev = step;
      }
    }
  }
});

test('the screen, tank, tray, seat and horn stay registered to their measured image regions', () => {
  const {zones, anchors} = scene;
  const inLayer = (point, id) => {
    const {x, y, width, height} = scene.furniture.find(layer => layer.id === id);
    return point.x >= x && point.x < x + width && point.y >= y && point.y < y + height;
  };
  for (const zone of [zones.projectionScreen, zones.aquariumGlass]) {
    assert.equal(zone.length, 4);
    const [tl, tr, br, bl] = zone;
    assert.ok(tl[0] < tr[0] && bl[0] < br[0] && tl[1] < bl[1] && tr[1] < br[1]);
  }
  for (const [x, y] of zones.aquariumGlass) assert.ok(inLayer({x,y}, 'aquarium'));
  assert.ok(pointInPolygon({x:1600,y:800}, zones.projectionScreen));
  assert.ok(pointInPolygon({x:560,y:700}, zones.windowZone));
  assert.ok(pointInPolygon({x:1510,y:1130}, zones.fireplaceHearth));
  assert.ok(inLayer(zones.teaTray.center, 'tea-table'));
  assert.ok(inLayer(anchors.sofaSeat, 'sofa'));
  assert.ok(inLayer(anchors.phonographHorn, 'phonograph'));
});

test('living leisure varies with Shenzhen daylight and always excludes the previous activity', () => {
  const ids = ['sofa','tea','aquarium','window','phonograph'];
  const favorites = [];
  for (const period of periods) {
    const frequencies = new Map();
    for (const previous of [null, ...ids]) {
      const seen = new Set();
      for (let i = 0; i < 100; i++) {
        const {id, duration} = chooseActivity(period, previous, () => (i + .5) / 100, 'living');
        assert.ok(ids.includes(id));
        assert.notEqual(id, previous);
        assert.ok(Number.isInteger(duration) && duration > 0);
        seen.add(id);
        if (!previous) frequencies.set(id, (frequencies.get(id) ?? 0) + 1);
      }
      assert.equal(seen.size, previous ? 4 : 5);
    }
    favorites.push([...frequencies].sort((a,b) => b[1] - a[1])[0][0]);
  }
  assert.deepEqual(favorites, ['tea','window','sofa']);
});

test('tea serves at most three harvested crops, ordered by recency then count without changing stock', () => {
  const rows = [
    {id:'legacy', count:12, lastHarvestAt:null}, {id:'empty', count:0, lastHarvestAt:99},
    {id:'new', count:1, lastHarvestAt:15}, {id:'small', count:2, lastHarvestAt:14},
    {id:'large', count:9, lastHarvestAt:14},
  ];
  rows.forEach(Object.freeze);
  Object.freeze(rows);
  assert.deepEqual(selectTeaCrops([]), []);
  assert.deepEqual(selectTeaCrops([rows[1]]), []);
  assert.deepEqual(selectTeaCrops(rows).map(c => c.id), ['new','large','small']);
});

test('subscribed platter follows completed local and cross-tab harvests', () => {
  const storage = memoryStorage();
  const seeds = json('farm/seeds.json').map(seed => ({...seed, days:0}));
  let time = 10;
  const options = {storage, now: () => time};
  const page = createFarmCrops(seeds, ['bed'], options);
  const other = createFarmCrops(seeds, ['bed'], options);
  let served = selectTeaCrops(page.getWarehouse());
  page.subscribe(() => { served = selectTeaCrops(page.getWarehouse()); });
  function harvest(farm, seed) {
    const crop = farm.plant('bed', seed);
    assert.ok(farm.harvest('bed', crop.plantedAt, crop.plantingId));
  }
  assert.deepEqual(served, []);
  harvest(page, 'carrot');
  assert.deepEqual(served.map(c => [c.id, c.count]), [['carrot', 3]]);
  time += 10;
  harvest(other, 'tomato');
  page.reload(); // The storage-event handler uses the same entry point.
  assert.deepEqual(served.map(c => [c.id, c.count]), [['tomato', 3], ['carrot', 3]]);
  assert.deepEqual(page.getWarehouse().map(c => c.count), [3,3,0,0,0,0]);
});

test('living preferences persist, merge changes between tabs and resolve automatic and manual light', () => {
  assert.equal(LIVING_PREFS_KEY, 'whale-room.living-prefs.v1');
  const storage = memoryStorage();
  const a = createLivingPreferences(storage), b = createLivingPreferences(storage);
  assert.deepEqual(a.get(), {ambientLight:'auto', projection:'off'});
  for (const mode of ['auto','off','on']) {
    const active = periods.map(p => isAmbientActive(mode, p));
    assert.deepEqual(active, {auto:[false,true,true], off:[false,false,false], on:[true,true,true]}[mode]);
  }
  const sequence = ['off'];
  for (let i = 0; i < 4; i++) sequence.push(nextProjection(sequence.at(-1)));
  assert.deepEqual(sequence, ['off','whale-sea','shenzhen-bay','manor-album','off']);
  a.set({ambientLight:'off'});
  b.set({projection:'shenzhen-bay'});
  assert.deepEqual(a.reload(), {ambientLight:'off', projection:'shenzhen-bay'});
  a.set({ambientLight:'auto', projection:'invalid'});
  assert.deepEqual(JSON.parse(storage.getItem(LIVING_PREFS_KEY)), {ambientLight:'auto', projection:'shenzhen-bay'});
});

test('phonograph gates playback on a gesture and preserves its selection across suspensions', () => {
  let contexts = 0;
  class UnavailableAudio { constructor() { contexts++; throw Error('No audio device'); } }
  const audio = createLivingAudio({AudioContext:UnavailableAudio});
  audio.setActive(true);
  assert.equal(contexts, 0);
  assert.deepEqual(audio.snapshot(), {active:true, mode:'off', playing:false});
  assert.equal(audio.cycle().mode, 'musicbox');
  assert.equal(contexts, 1);
  for (const active of [false,true,false,true]) {
    assert.deepEqual(audio.setActive(active), {active, mode:'musicbox', playing:false});
  }
  assert.equal(contexts, 1);
  assert.equal(audio.cycle().mode, 'ocean');
  assert.equal(audio.cycle().mode, 'off');
  assert.equal(nextAudioMode('off'), 'musicbox');
  const silent = createLivingAudio({AudioContext:null});
  silent.setActive(true);
  assert.equal(silent.setMode('ocean').playing, false);
  assert.equal(silent.setActive(false).mode, 'ocean');
});

test('the sidebar cycles through the three open map destinations', () => {
  assert.deepEqual(rooms.filter(r => r.open).map(r => r.id).sort(), ['farm','living','room']);
  assert.deepEqual(rooms.find(r => r.id === 'living'), {
    id:'living', name:'客厅', fullName:'鲸语客厅', icon:'sofa', bounds:[0,78,112,82], open:true,
  });
  let current = 'room';
  for (const [id,label] of [['living','去客厅'], ['farm','去菜园'], ['room','回卧室']]) {
    assert.deepEqual(nextTravel(current), {destination:id, label});
    current = id;
  }
});

test('phonograph fades voices and cancels a pending suspension if the listener comes back', async t => {
  const contexts = [], sources = [], ramps = [];
  const waitForFade = () => new Promise(resolve => setTimeout(resolve, 325));
  function parameter() {
    return {
      setValueAtTime(value) { this.value = value; },
      exponentialRampToValueAtTime(value) { this.value = value; },
      cancelAndHoldAtTime(time) { this.heldAt = time; },
      linearRampToValueAtTime(value, time) { ramps.push({ value, time, heldAt: this.heldAt }); },
    };
  }
  function node() {
    return {
      connect() {}, disconnect() {}, gain: parameter(), Q: parameter(), frequency: parameter(),
      start() { sources.push(this); }, stop(end) { this.stopAt = end; },
    };
  }
  class TestContext extends EventTarget {
    constructor() {
      super();
      this.state = 'suspended';
      this.destination = node();
      this.sampleRate = 44100;
      contexts.push(this);
    }
    get currentTime() { return performance.now() / 1000; }
    async resume() { this.state = 'running'; this.dispatchEvent(new Event('statechange')); }
    async suspend() { this.state = 'suspended'; this.dispatchEvent(new Event('statechange')); }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createOscillator() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
  }

  const audio = createLivingAudio({ AudioContext: TestContext });
  t.after(() => audio.setMode('off'));
  audio.setActive(true);
  assert.equal(contexts.length, 0);
  audio.unlock();
  assert.equal(sources.length, 0);
  await waitForFade();
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(audio.cycle().playing, true);
  assert.deepEqual(sources.map(source => source.type), ['triangle', 'sine']);
  audio.setActive(false);
  const fade = ramps.find(ramp => ramp.value === 0);
  assert.ok(Math.abs(fade.time - fade.heldAt - .25) < .005);
  audio.setActive(true);
  await waitForFade();
  assert.equal(contexts[0].state, 'running');
  audio.setActive(false);
  await waitForFade();
  assert.equal(contexts[0].state, 'suspended');
  assert.deepEqual(audio.setActive(true), { mode: 'musicbox', active: true, playing: true });
  audio.cycle();
  assert.ok(sources.some(source => source.loop && source.buffer));
  assert.ok(sources.some(source => source.frequency.value > 0 && source.frequency.value < 1));
  assert.equal(audio.cycle().playing, false);
  await waitForFade();
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(contexts.length, 1);
});

test('phonograph fade-out cleans up when a finished source still has a pending ended event', async () => {
  const nodes = [], voices = [];
  const parameter = {
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelAndHoldAtTime() {},
  };
  function audioNode() {
    const node = { connect() {}, disconnect() { this.disconnected = true; } };
    nodes.push(node);
    return node;
  }
  class TestContext extends EventTarget {
    currentTime = 2;
    destination = {};
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    createGain() { return Object.assign(audioNode(), { gain: parameter }); }
    createBiquadFilter() { return Object.assign(audioNode(), { Q: {}, frequency: {} }); }
    createOscillator() {
      const voice = Object.assign(audioNode(), {
        frequency: {}, start() {}, stops: [],
        stop(time) {
          this.stops.push(time);
          if (this.finished) throw new DOMException('Source already ended', 'InvalidStateError');
        },
      });
      voices.push(voice);
      return voice;
    }
  }

  const audio = createLivingAudio({ AudioContext: TestContext });
  audio.setActive(true);
  audio.setMode('musicbox');
  assert.equal(voices.length, 2);
  voices[0].finished = true;
  assert.doesNotThrow(() => audio.setMode('off'));
  for (const voice of voices) {
    assert.equal(voice.stops.length, 2); // Original note duration, then the fade deadline.
    assert.equal(voice.stops[1], 2.25);
    voice.onended();
  }
  await new Promise(resolve => setTimeout(resolve, 310));
  assert.ok(nodes.every(node => node.disconnected));
  assert.equal(audio.snapshot().playing, false);
});
