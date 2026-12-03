import { nearestWalkable } from './navigation.js';

// Weights are relative to the activities still available after the last visit.
const activities = [
  { id: 'rug',    seconds: [45, 90],  weight: { day: 25, dusk: 30, dawn: 65 } },
  { id: 'window', seconds: [35, 75],  weight: { day: 25, dusk: 55, dawn: 20 } },
  { id: 'desk',   seconds: [80, 150], weight: { day: 50, dusk: 15, dawn: 15 } },
];

const farmActivities = [
  { id: 'field', seconds: [45, 90], weight: { day: 50, dusk: 20, dawn: 15 } },
  { id: 'pond', seconds: [35, 75], weight: { day: 30, dusk: 60, dawn: 20 } },
  { id: 'rest', seconds: [60, 120], weight: { day: 20, dusk: 20, dawn: 65 } },
];

const livingActivities = [
  { id: 'sofa', seconds: [60, 120], weight: { day: 15, dusk: 20, dawn: 45 } },
  { id: 'tea', seconds: [40, 80], weight: { day: 35, dusk: 15, dawn: 10 } },
  { id: 'aquarium', seconds: [35, 75], weight: { day: 25, dusk: 15, dawn: 20 } },
  { id: 'window', seconds: [35, 75], weight: { day: 15, dusk: 40, dawn: 10 } },
  { id: 'phonograph', seconds: [30, 60], weight: { day: 10, dusk: 10, dawn: 15 } },
];

// Stand in the aisle just outside the bed's front-right rim, facing the soil.
export function plantingPoint(plot) {
  const outline = plot?.outline ?? plot?.polygon;
  if (!outline?.length) return null;
  const right = outline.reduce((a, b) => a[0] > b[0] ? a : b);
  const front = outline.reduce((a, b) => a[1] > b[1] ? a : b);
  return nearestWalkable({ x: (right[0] + front[0]) / 2, y: (right[1] + front[1]) / 2 });
}

export function chooseActivity(period, previousId, random = Math.random, location = 'room') {
  const choices = { room: activities, farm: farmActivities, living: livingActivities }[location] ?? activities;
  const available = choices.filter(activity => activity.id !== previousId);
  const total = available.reduce((sum, activity) => sum + activity.weight[period], 0);
  let draw = random() * total;
  const selected = available.find(activity => {
    draw -= activity.weight[period];
    return draw < 0;
  }) ?? available.at(-1);

  const [shortest, longest] = selected.seconds;
  return {
    id: selected.id,
    duration: shortest + Math.floor(random() * (longest - shortest + 1)),
  };
}
