import { isAmbientActive, nextProjection } from './living-art.js';

export function livingClickTarget(point, target, occludedBy, hitPet) {
  if (target && occludedBy.includes(target)) return target;
  if (hitPet(point)) return 'pet';
  return target || null;
}

// Environmental controls take effect at the click, wherever the whale is.
// A null announcement lets the caller handle a furniture visit instead.
export function toggleLivingEnvironment(target, { prefs, period, audio, changeSetting }) {
  switch (target) {
    case 'fireplace':
    case 'floor-lamp': {
      const mode = isAmbientActive(prefs.ambientLight, period) ? 'off' : 'on';
      changeSetting('ambientLight', mode);
      return mode === 'on' ? '炉火和灯都暖起来了' : '让灯火歇一会儿';
    }
    case 'projection': {
      const mode = nextProjection(prefs.projection);
      changeSetting('projection', mode);
      return {
        off: '收起今天的放映', 'whale-sea': '深海鲸群游过来啦',
        'shenzhen-bay': '一起看深圳湾的晚霞', 'manor-album': '翻开我们的庄园绘本',
      }[mode];
    }
    case 'phonograph': {
      audio.unlock();
      const { mode } = audio.cycle();
      return { off: '让耳朵歇一会儿', musicbox: '听一曲鲸语八音盒', ocean: '海浪捎来了风铃声' }[mode];
    }
    default:
      return null;
  }
}
