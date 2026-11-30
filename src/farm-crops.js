import { readSeedInventory } from './seed-library.js';

export const FARM_CROPS_STORAGE_KEY = 'whale-room.farm-crops.v2';
export const LEGACY_FARM_CROPS_STORAGE_KEY = 'whale-room.farm-crops.v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const PLANTS_PER_PLOT = 3;

export function cropMaturesAt(crop) {
  return crop.plantedAt + crop.days * DAY_MS;
}

function growthStage(crop, time) {
  const maturity = cropMaturesAt(crop);
  if (crop.days === 0 || time >= maturity) return 3;
  return time >= crop.plantedAt + (maturity - crop.plantedAt) / 2 ? 2 : 1;
}

function validCrop(crop) {
  return crop && typeof crop.plotId === 'string' && typeof crop.seedId === 'string' &&
    typeof crop.name === 'string' && typeof crop.icon === 'string' &&
    Number.isSafeInteger(crop.count) && crop.count > 0 && crop.count <= PLANTS_PER_PLOT &&
    Number.isSafeInteger(crop.days) && crop.days >= 0 &&
    Number.isSafeInteger(crop.plantedAt) && crop.plantedAt >= 0;
}

export function createFarmCrops(initialSeeds, plotIds, { storage, now = Date.now, random = Math.random } = {}) {
  const plots = new Set(plotIds);
  const listeners = new Set();
  let seeds = readSeedInventory(initialSeeds);
  let crops = new Map();
  let harvested = new Map();
  let harvestDetails = new Map();
  let lastStored = null;
  let spentAtReplacement = new Map();

  // Both standing and previously harvested plants consumed a seed at sowing.
  function spentSeeds() {
    const totals = new Map(harvested);
    for (const crop of crops.values()) {
      totals.set(crop.seedId, (totals.get(crop.seedId) ?? 0) + crop.count);
    }
    return totals;
  }

  function getSeeds() {
    const spent = spentSeeds();
    return seeds.map(seed => {
      const used = Math.max(0, (spent.get(seed.id) ?? 0) - (spentAtReplacement.get(seed.id) ?? 0));
      return { ...seed, seasons: [...seed.seasons], count: Math.max(0, seed.count - used) };
    });
  }

  function getCrops() {
    const time = now();
    return [...crops.values()].filter(crop => plots.has(crop.plotId))
      .map(crop => ({ ...crop, stage: growthStage(crop, time) }));
  }

  function getWarehouse() {
    const catalog = new Map(seeds.map(seed => [seed.id, seed]));
    const ids = new Set([...catalog.keys(), ...harvested.keys()]);
    return Array.from(ids, id => {
      const seed = catalog.get(id);
      const record = harvestDetails.get(id);
      const count = harvested.get(id) ?? 0;
      return {
        id, name: seed?.name ?? record?.name ?? id, icon: seed?.icon ?? record?.icon ?? id,
        count, totalHarvested: count, lastHarvestAt: record?.lastHarvestAt ?? null,
        seasons: [...(seed?.seasons ?? [])], unit: seed?.unit || '份',
        flavor: seed?.flavor ?? '', note: seed?.note ?? '',
      };
    });
  }

  function readStored() {
    if (!storage) return false;
    try {
      // Old tabs can still write their original array; only import it until the first new-format save.
      const raw = storage.getItem(FARM_CROPS_STORAGE_KEY) ?? storage.getItem(LEGACY_FARM_CROPS_STORAGE_KEY);
      if (raw === lastStored) return false;
      const saved = raw === null ? [] : JSON.parse(raw);
      // The original save was an array of standing crops, with no past harvests.
      const legacy = Array.isArray(saved);
      if (!legacy && (saved?.version !== 2 || !Array.isArray(saved.crops) ||
          !saved.harvested || typeof saved.harvested !== 'object' || Array.isArray(saved.harvested))) return false;
      const past = legacy ? [] : Object.entries(saved.harvested);
      if (past.some(([, count]) => !Number.isSafeInteger(count) || count < 0)) return false;
      const standing = (legacy ? saved : saved.crops).filter(validCrop);
      const storedDetails = new Map(Object.entries(saved.harvestDetails ?? {}));
      const details = new Map();
      for (const [id] of past) {
        // Older saves only recorded totals. Recover the label and artwork but leave the date unknown.
        const record = storedDetails.get(id);
        const fallback = seeds.find(seed => seed.id === id) ?? standing.find(crop => crop.seedId === id);
        details.set(id, {
          name: typeof record?.name === 'string' ? record.name : fallback?.name ?? id,
          icon: typeof record?.icon === 'string' ? record.icon : fallback?.icon ?? id,
          lastHarvestAt: Number.isSafeInteger(record?.lastHarvestAt) && record.lastHarvestAt >= 0 ? record.lastHarvestAt : null,
        });
      }
      crops = new Map(standing.map(crop => [crop.plotId, { ...crop, plantingId: crop.plantingId ?? '' }]));
      harvested = new Map(past);
      harvestDetails = details;
      lastStored = raw;
      return true;
    } catch {
      return false;
    }
  }

  function notify() {
    for (const listener of listeners) listener();
  }

  function reload() {
    if (readStored()) notify();
  }

  function setSeeds(list) {
    const replacement = readSeedInventory(list);
    readStored();
    // setSeeds supplies the currently available stock on this page, including
    // any prior debits. Only subsequent planting should reduce it.
    spentAtReplacement = spentSeeds();
    seeds = replacement;
    notify();
  }

  function choosePlanting() {
    const empty = [...plots].filter(plot => !crops.has(plot));
    const available = getSeeds().filter(seed => seed.count > 0);
    if (!empty.length || !available.length) return null;
    const growing = new Set(getCrops().map(crop => crop.seedId));
    const missing = available.filter(seed => !growing.has(seed.id));
    const pick = list => list[Math.floor(random() * list.length)];
    const seed = pick(missing.length ? missing : available);
    return { plotId: pick(empty), seedId: seed.id, name: seed.name };
  }

  function save() {
    if (storage) {
      try {
        const raw = JSON.stringify({
          version: 2, crops: [...crops.values()], harvested: Object.fromEntries(harvested),
          harvestDetails: Object.fromEntries(harvestDetails),
        });
        storage.setItem(FARM_CROPS_STORAGE_KEY, raw);
        lastStored = raw;
      } catch {
        // Keep this page's crops and their debits together, even if another
        // tab updates a save that this page can no longer write.
        storage = null;
      }
    }
    notify();
  }

  function plant(plotId, seedId) {
    const changed = readStored();
    const seed = getSeeds().find(item => item.id === seedId);
    if (!plots.has(plotId) || crops.has(plotId) || !seed?.count) {
      if (changed) notify();
      return null;
    }
    const plantedAt = now();
    const crop = {
      plotId, seedId, name: seed.name, icon: seed.icon, days: seed.days,
      count: Math.min(PLANTS_PER_PLOT, seed.count), plantedAt,
      // Sowing this variety again on this bed requires a prior harvest, even on a frozen clock.
      plantingId: seedId + ':' + (harvested.get(seedId) ?? 0),
    };
    crops.set(plotId, crop);
    save();
    return { ...crop, stage: growthStage(crop, plantedAt) };
  }

  function chooseHarvest() {
    return getCrops().find(crop => crop.stage === 3) ?? null;
  }

  function harvest(plotId, expectedPlantedAt, expectedPlantingId) {
    const changed = readStored();
    const crop = crops.get(plotId);
    const harvestedAt = now();
    if (!plots.has(plotId) || !crop || crop.plantedAt !== expectedPlantedAt ||
        (expectedPlantingId !== undefined && crop.plantingId !== expectedPlantingId) || growthStage(crop, harvestedAt) !== 3) {
      if (changed) notify();
      return null;
    }
    crops.delete(plotId);
    harvested.set(crop.seedId, (harvested.get(crop.seedId) ?? 0) + crop.count);
    harvestDetails.set(crop.seedId, { name: crop.name, icon: crop.icon, lastHarvestAt: harvestedAt });
    save();
    return { ...crop, stage: 3 };
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  readStored();
  return { getSeeds, getCrops, getWarehouse, choosePlanting, plant, chooseHarvest, harvest, setSeeds, subscribe, reload };
}
