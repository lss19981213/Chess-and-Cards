import { useEffect, useState } from 'react';

/**
 * 订阅当前是不是竖屏皮。
 *
 * 皮肤写在 html[data-skin] 上，旋转或拖动窗口时只改这个属性。
 * 组件若按皮肤切换结构（例如竖屏一次列出全部游戏），必须听这个变化，不能只在首次渲染时读一次。
 *
 * @returns 竖屏皮为 true。属性尚未写上时为 false，先按横屏画，避免桌面首屏跳一下。
 */
export function usePortraitSkin(): boolean {
  const [portrait, setPortrait] = useState(() => document.documentElement.dataset.skin === 'portrait');

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setPortrait(root.dataset.skin === 'portrait');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-skin'] });
    return () => observer.disconnect();
  }, []);

  return portrait;
}
