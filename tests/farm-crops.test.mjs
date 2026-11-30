import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createFarmCrops, FARM_CROPS_STORAGE_KEY, LEGACY_FARM_CROPS_STORAGE_KEY } from '../src/farm-crops.js';

const config = JSON.parse(readFileSync(new URL('../assets/farm/seeds.json', import.meta.url), 'utf8'));
const { plots } = JSON.parse(readFileSync(new URL('../assets/farm/scene.json', import.meta.url), 'utf8'));
const plotIds = plots.map(plot => plot.id);
const hour = 3_600_000;
const seed = (id, count, days = 1) => ({ id, name: id, count, days });

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('the whale tries unplanted configured varieties first without charging for a plan or a retry', () => {
  const farm = createFarmCrops(config, plotIds);
  const eligible = config.filter(seed => seed.count > 0);
  const seen = new Set();
  for (let i = 0; i < Math.min(plotIds.length, eligible.length); i++) {
    const plan = farm.choosePlanting();
    assert.ok(plan);
    assert.ok(!seen.has(plan.seedId), plan.seedId);
    seen.add(plan.seedId);
    assert.equal(farm.getCrops().length, i);
    const before = farm.getSeeds().find(s => s.id === plan.seedId).count;
    const crop = farm.plant(plan.plotId, plan.seedId);
    assert.equal(crop.count, Math.min(before, 3));
    assert.equal(farm.plant(plan.plotId, plan.seedId), null);
    assert.equal(farm.getSeeds().find(s => s.id === plan.seedId).count, before - crop.count);
  }
  if (eligible.length <= plotIds.length) assert.deepEqual(seen, new Set(eligible.map(s => s.id)));
  if (farm.getCrops().length === plotIds.length) assert.equal(farm.choosePlanting(), null);
});

test('partial stock, zero stock and new configured varieties use the same planting rules', () => {
  const farm = createFarmCrops([seed('empty', 0), { ...seed('new-variety', 4), icon: 'tomato' }], plotIds);
  assert.equal(farm.plant('nonexistent', 'new-variety'), null);
  assert.equal(farm.plant(plotIds[0], 'empty'), null);
  assert.equal(farm.plant(plotIds[0], 'unknown'), null);
  assert.equal(farm.plant(plotIds[0], 'new-variety').count, 3);
  const plan = farm.choosePlanting();
  const last = farm.plant(plan.plotId, plan.seedId);
  assert.equal(last.count, 1);
  assert.equal(last.icon, 'tomato');
  assert.equal(farm.choosePlanting(), null);
  assert.equal(farm.plant(plotIds[3], 'new-variety'), null);
});

test('elapsed wall time advances both growth boundaries, including time spent away', () => {
  const storage = memoryStorage();
  let time = 1_000_000;
  const options = { storage, now: () => time };
  const seeds = [seed('pea', 6), seed('instant', 2, 0)];
  const farm = createFarmCrops(seeds, plotIds, options);
  const { plantedAt } = farm.plant(plotIds[0], 'pea');
  assert.equal(farm.plant(plotIds[1], 'instant').stage, 3);
  for (const [elapsed, stage] of [[-1, 1], [12 * hour - 1, 1], [12 * hour, 2], [24 * hour - 1, 2], [24 * hour, 3], [72 * hour, 3]]) {
    time = plantedAt + elapsed;
    assert.equal(farm.getCrops()[0].stage, stage);
    const reopened = createFarmCrops(seeds, plotIds, options);
    assert.equal(reopened.getCrops()[0].stage, stage);
    assert.equal(reopened.getSeeds()[0].count, 3);
  }
});

test('planting rechecks the saved plot and available stock when another page has used them', () => {
  const storage = memoryStorage();
  const seeds = [seed('pea', 5)];
  const a = createFarmCrops(seeds, plotIds, { storage });
  const b = createFarmCrops(seeds, plotIds, { storage });
  a.plant(plotIds[0], 'pea');
  assert.equal(b.plant(plotIds[0], 'pea'), null);
  assert.equal(b.plant(plotIds[1], 'pea').count, 2);
  a.reload();
  assert.equal(a.getSeeds()[0].count, 0);
  assert.equal(a.getCrops().length, 2);
});

test('updated file stock reflects prior debits and runtime replacement starts from the supplied stock', () => {
  const storage = memoryStorage();
  const original = createFarmCrops([seed('pea', 5)], plotIds, { storage });
  original.plant(plotIds[0], 'pea');
  const revised = createFarmCrops([seed('pea', 12)], plotIds, { storage });
  assert.equal(revised.getSeeds()[0].count, 9);
  let updates = 0;
  const unsubscribe = revised.subscribe(() => updates++);
  revised.setSeeds([seed('pea', 2, 4)]);
  assert.equal(revised.getSeeds()[0].count, 2);
  assert.equal(revised.getCrops()[0].days, 1);
  assert.equal(revised.plant(plotIds[1], 'pea').count, 2);
  assert.equal(revised.getCrops()[1].days, 4);
  assert.equal(revised.getSeeds()[0].count, 0);
  assert.equal(updates, 2);
  unsubscribe();
  revised.setSeeds([]);
  assert.equal(updates, 2);
  assert.equal(createFarmCrops([seed('pea', 12)], plotIds, { storage }).getSeeds()[0].count, 7);
});

test('denied storage still allows planting and tracks inventory for this session', () => {
  const denied = () => { throw new Error('storage denied'); };
  const farm = createFarmCrops([seed('pea', 4)], plotIds, { storage: { getItem: denied, setItem: denied } });
  farm.plant(plotIds[0], 'pea');
  assert.equal(farm.plant(plotIds[0], 'pea'), null);
  assert.equal(farm.getSeeds()[0].count, 1);
});

test('a failed save keeps the crop and its inventory debit together on later reload events', () => {
  const storage = memoryStorage();
  const seeds = [seed('pea', 5)];
  const saved = createFarmCrops(seeds, plotIds, { storage });
  const local = createFarmCrops(seeds, plotIds, { storage: {
    getItem: storage.getItem,
    setItem() { throw new Error('quota'); },
  } });
  local.plant(plotIds[0], 'pea');
  saved.plant(plotIds[1], 'pea');
  local.reload();
  assert.deepEqual(local.getCrops().map(crop => crop.plotId), [plotIds[0]]);
  assert.equal(local.getSeeds()[0].count, 2);
});

test('only mature crops can be harvested, then the empty plot can use the remaining seeds', () => {
  let time = 1_000_000;
  const storage = memoryStorage();
  const seeds = [seed('pea', 5)];
  const plot = plotIds[0];
  const options = { storage, now: () => time };
  const farm = createFarmCrops(seeds, [plot], options);
  const crop = farm.plant(plot, 'pea');
  time += 24 * hour - 1;
  assert.equal(farm.chooseHarvest(), null);
  assert.equal(farm.harvest(plot, crop.plantedAt, crop.plantingId), null);
  time++;
  const ripe = farm.chooseHarvest();
  assert.equal(ripe.plotId, plot);
  assert.deepEqual(farm.harvest(plot, ripe.plantedAt, ripe.plantingId), ripe);
  assert.deepEqual(farm.getCrops(), []);
  assert.equal(farm.getSeeds()[0].count, 2);
  assert.equal(farm.harvest(plot, ripe.plantedAt, ripe.plantingId), null);
  const reopened = createFarmCrops(seeds, [plot], options);
  const next = reopened.choosePlanting();
  assert.equal(reopened.plant(next.plotId, next.seedId).count, 2);
  time += 24 * hour;
  const final = reopened.chooseHarvest();
  assert.equal(reopened.harvest(plot, final.plantedAt, final.plantingId).count, 2);
  assert.equal(reopened.getSeeds()[0].count, 0);
  assert.equal(reopened.chooseHarvest(), null);
  assert.equal(reopened.choosePlanting(), null);
  const empty = createFarmCrops(seeds, [plot], options);
  assert.equal(empty.getSeeds()[0].count, 0);
  assert.deepEqual(empty.getCrops(), []);
});

test('harvesting an original array save preserves other crops and both old and replacement stock', () => {
  const storage = memoryStorage();
  const old = [
    { plotId: plotIds[0], seedId: 'pea', name: 'pea', icon: 'pea', days: 1, count: 3, plantedAt: 0 },
    { plotId: plotIds[1], seedId: 'pea', name: 'pea', icon: 'pea', days: 1, count: 2, plantedAt: 24 * hour },
  ];
  storage.setItem(LEGACY_FARM_CROPS_STORAGE_KEY, JSON.stringify(old));
  const options = { storage, now: () => 24 * hour };
  const farm = createFarmCrops([seed('pea', 7)], plotIds, options);
  assert.equal(farm.getSeeds()[0].count, 2);
  farm.setSeeds([seed('pea', 1)]);
  const ripe = farm.chooseHarvest();
  farm.harvest(ripe.plotId, ripe.plantedAt, ripe.plantingId);
  assert.equal(farm.getWarehouse()[0].count, 3);
  assert.equal(farm.getWarehouse()[0].lastHarvestAt, 24 * hour);
  assert.equal(farm.getSeeds()[0].count, 1);
  assert.deepEqual(farm.getCrops().map(c => c.plotId), [plotIds[1]]);
  assert.equal(farm.plant(plotIds[0], 'pea').count, 1);
  const reopened = createFarmCrops([seed('pea', 10)], plotIds, options);
  assert.equal(reopened.getSeeds()[0].count, 4);
  assert.equal(reopened.chooseHarvest(), null);
});

test('a still-open legacy page can update the old save until migration but cannot overwrite the new one', () => {
  const storage = memoryStorage();
  const seeds = [seed('pea', 4)];
  const options = { storage, now: () => 24 * hour };
  const farm = createFarmCrops(seeds, plotIds, options);
  const ripe = { plotId: plotIds[0], seedId: 'pea', name: 'pea', icon: 'pea', days: 1, count: 3, plantedAt: 0 };
  storage.setItem(LEGACY_FARM_CROPS_STORAGE_KEY, JSON.stringify([ripe]));
  farm.reload();
  assert.equal(farm.chooseHarvest().count, 3);
  assert.equal(storage.getItem(FARM_CROPS_STORAGE_KEY), null);
  const visit = farm.chooseHarvest();
  farm.harvest(visit.plotId, visit.plantedAt, visit.plantingId);
  const saved = storage.getItem(FARM_CROPS_STORAGE_KEY);
  assert.ok(saved);
  storage.setItem(LEGACY_FARM_CROPS_STORAGE_KEY, JSON.stringify([ripe, { ...ripe, plotId: plotIds[1], count: 1 }]));
  farm.reload();
  const reopened = createFarmCrops(seeds, plotIds, options);
  for (const page of [farm, reopened]) {
    assert.deepEqual(page.getCrops(), []);
    assert.equal(page.getSeeds()[0].count, 1);
  }
  assert.equal(storage.getItem(FARM_CROPS_STORAGE_KEY), saved);
});

test('a stale harvest cannot remove a new crop on the same plot even at the same time', () => {
  const plot = plotIds[0];
  const seeds = [seed('instant', 6, 0)];
  const options = { storage: memoryStorage(), now: () => 42 };
  const first = createFarmCrops(seeds, [plot], options);
  first.plant(plot, 'instant');
  const visit = first.chooseHarvest();
  const second = createFarmCrops(seeds, [plot], options);
  second.harvest(plot, visit.plantedAt, visit.plantingId);
  const replacement = second.plant(plot, 'instant');
  assert.equal(replacement.plantedAt, visit.plantedAt);
  assert.notEqual(replacement.plantingId, visit.plantingId);
  assert.equal(first.harvest(plot, visit.plantedAt, visit.plantingId), null);
  assert.deepEqual(first.getCrops(), [replacement]);
  assert.equal(first.getSeeds()[0].count, 0);
});

test('warehouse counts only completed harvests, tracks the actual visit time and survives reloads', () => {
  const storage = memoryStorage();
  let time = 1;
  const options = { storage, now: () => time };
  const seeds = [seed('pea', 5), seed('tomato', 2, 0)];
  const first = createFarmCrops(seeds, plotIds, options);
  const second = createFarmCrops(seeds, plotIds, options);
  const entries = farm => farm.getWarehouse().map(({ id, count, totalHarvested, lastHarvestAt }) =>
    [id, count, totalHarvested, lastHarvestAt]);
  const crop = first.plant(plotIds[0], 'pea');
  const other = first.plant(plotIds[1], 'tomato');
  assert.equal(first.harvest(crop.plotId, crop.plantedAt, crop.plantingId), null);
  time = 30 * hour;
  first.chooseHarvest();
  assert.deepEqual(entries(first), [['pea', 0, 0, null], ['tomato', 0, 0, null]]);
  second.harvest(crop.plotId, crop.plantedAt, crop.plantingId);
  assert.equal(first.harvest(crop.plotId, crop.plantedAt, crop.plantingId), null);
  assert.deepEqual(entries(first), [['pea', 3, 3, time], ['tomato', 0, 0, null]]);
  first.harvest(other.plotId, other.plantedAt, other.plantingId);
  const last = second.plant(crop.plotId, 'pea');
  time += 25 * hour;
  second.harvest(last.plotId, last.plantedAt, last.plantingId);
  first.reload();
  assert.deepEqual(entries(first), [['pea', 5, 5, time], ['tomato', 2, 2, 30 * hour]]);
  const reopened = createFarmCrops(seeds, plotIds, options);
  assert.deepEqual(reopened.getWarehouse(), first.getWarehouse());
  assert.deepEqual(reopened.getSeeds().map(s => s.count), [0, 0]);
});

test('numeric v2 totals keep unknown dates and retired varieties remain identifiable after harvest', () => {
  const storage = memoryStorage();
  const seeds = [{ ...seed('pea', 8), name: '豌豆', icon: 'cabbage' }];
  const ripe = { plotId: plotIds[0], seedId: 'old', name: '老品种', icon: 'carrot', count: 2, days: 0, plantedAt: 0 };
  const old = { version: 2, crops: [ripe], harvested: { pea: 4, old: 3, missing: 1 } };
  storage.setItem(FARM_CROPS_STORAGE_KEY, JSON.stringify(old));
  const options = { storage, now: () => 42 };
  const farm = createFarmCrops(seeds, plotIds, options);
  const summary = page => page.getWarehouse().map(({ id, name, icon, count, lastHarvestAt }) =>
    [id, name, icon, count, lastHarvestAt]);
  assert.deepEqual(summary(farm), [
    ['pea', '豌豆', 'cabbage', 4, null], ['old', '老品种', 'carrot', 3, null], ['missing', 'missing', 'missing', 1, null],
  ]);
  assert.equal(farm.getSeeds()[0].count, 4);
  const visit = farm.chooseHarvest();
  farm.harvest(visit.plotId, visit.plantedAt, visit.plantingId);
  const reopened = createFarmCrops([], plotIds, options);
  assert.deepEqual(summary(reopened), [
    ['pea', '豌豆', 'cabbage', 4, null], ['old', '老品种', 'carrot', 5, 42], ['missing', 'missing', 'missing', 1, null],
  ]);
  assert.deepEqual(reopened.getCrops(), []);
  // A v2 tab can still use the same totals. Its next save lacks the new optional metadata.
  const saved = JSON.parse(storage.getItem(FARM_CROPS_STORAGE_KEY));
  assert.deepEqual(saved.harvested, { pea: 4, old: 5, missing: 1 });
  delete saved.harvestDetails;
  saved.harvested.pea += 1;
  storage.setItem(FARM_CROPS_STORAGE_KEY, JSON.stringify(saved));
  farm.reload();
  const [pea, retired] = farm.getWarehouse();
  assert.equal(pea.count, 5);
  assert.equal(retired.count, 5);
  assert.equal(retired.lastHarvestAt, null);
});
