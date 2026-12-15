/**
 * 设备分档与皮肤切换。
 *
 * 做什么：判断当前是手机还是电脑，并在手机竖屏时启用竖屏皮。
 * 为什么：现有界面按横屏排。若只看窗口宽度，电脑把窗口拉窄也会被改成竖屏皮。
 * 约束：短边用 screen，不用 innerWidth。与 index.html 启动脚本必须同一套条件，避免首屏闪一下横屏。
 * 副作用：给 documentElement 写入 data-device / data-skin，并监听 resize、orientationchange。
 */

/** 视为手机的屏幕短边上限（CSS 像素）。平板短边通常更大，留在横屏皮。 */
export const PHONE_SHORT_SIDE_MAX = 480;

/** 设备档。平板归入 desktop，继续用横屏皮。 */
export type DeviceClass = 'phone' | 'desktop';

/** 皮肤。只有手机竖屏用 portrait，其余一律 landscape。 */
export type SkinName = 'portrait' | 'landscape';

/**
 * 分档所需的环境信号。由调用方从浏览器读出，便于不启动 DOM 也能核对判定。
 */
export interface DeviceSignals {
  /** navigator.userAgent。空字符串视为无法识别机型。 */
  userAgent: string;
  /** matchMedia('(pointer: coarse)')。触屏为 true。 */
  pointerCoarse: boolean;
  /** matchMedia('(hover: none)')。没有悬停能力为 true。 */
  hoverNone: boolean;
  /** min(screen.width, screen.height)，CSS 像素。0 或负数视为无效，不当成手机。 */
  screenShortSide: number;
  /** window.innerWidth，只用于朝向，不用于是不是手机。 */
  innerWidth: number;
  /** window.innerHeight，大于 innerWidth 才算竖屏。 */
  innerHeight: number;
}

/**
 * 判断电脑还是手机。
 *
 * 短边必须 ≤ PHONE_SHORT_SIDE_MAX，这是硬门槛，避免「Android 平板 UA 带 Mobile」被判成手机。
 * 过了门槛后：手机 UA 直接算手机；否则要同时是粗指针且不能 hover（覆盖 UA 不标准的 WebView）。
 * iPad / Tablet 字样一律留在 desktop。
 *
 * @param signals 环境信号，不可空。screenShortSide 单位是 CSS 像素。
 * @returns phone 或 desktop。无效短边返回 desktop。
 */
export function classifyDevice(signals: DeviceSignals): DeviceClass {
  const shortSide = signals.screenShortSide;
  if (!(shortSide > 0 && shortSide <= PHONE_SHORT_SIDE_MAX)) return 'desktop';
  if (/iPad|Tablet/i.test(signals.userAgent)) return 'desktop';
  // Android 手机 UA 同时含 Android 与 Mobile；平板通常没有 Mobile。
  const uaPhone = /Android.+Mobile|iPhone|iPod|Windows Phone/i.test(signals.userAgent);
  if (uaPhone) return 'phone';
  if (signals.pointerCoarse && signals.hoverNone) return 'phone';
  return 'desktop';
}

/**
 * 在设备档上决定皮肤。
 *
 * 竖屏皮的条件：视口本身已经是手机竖幅（宽不超过 480，且高于宽）。
 * 这样真机竖屏、以及把桌面窗口拉成同样的竖幅，都会用竖屏皮，而不是把三栏大厅压扁。
 * 宽屏桌面、平板、手机横过来，仍然用横屏皮。正方形视口算横屏。
 *
 * @param device classifyDevice 的结果。手机横屏时用来确认仍走横屏皮；竖幅判定本身看视口。
 * @param innerWidth 当前视口宽，CSS 像素。旋转或拖窗口后会变。
 * @param innerHeight 当前视口高，CSS 像素。
 * @returns portrait 或 landscape。
 */
export function classifySkin(device: DeviceClass, innerWidth: number, innerHeight: number): SkinName {
  const phoneShaped = innerWidth > 0 && innerWidth <= PHONE_SHORT_SIDE_MAX && innerHeight > innerWidth;
  if (phoneShaped) return 'portrait';
  if (device !== 'phone') return 'landscape';
  return 'landscape';
}

/**
 * 从当前窗口读取信号。只在浏览器里调用。
 *
 * screen 短边不随窗口缩放变化，所以桌面缩窗仍是 desktop。
 * 旋转手机时短边不变，朝向由 innerWidth / innerHeight 表达。
 *
 * @returns 供 classifyDevice / classifySkin 使用的信号。无 screen 时短边为 0，从而落到 desktop。
 */
export function readDeviceSignals(): DeviceSignals {
  const screenWidth = window.screen?.width ?? 0;
  const screenHeight = window.screen?.height ?? 0;
  const pointerCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hoverNone = window.matchMedia?.('(hover: none)').matches ?? false;
  return {
    userAgent: navigator.userAgent ?? '',
    pointerCoarse,
    hoverNone,
    screenShortSide: Math.min(screenWidth, screenHeight),
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  };
}

/**
 * 把分档结果写到 <html>。竖屏样式全部挂在 html[data-skin="portrait"] 上。
 *
 * @param doc 默认当前 document。测试时可传入替身，但本仓库验收走真实 document。
 * @returns 刚写上的设备档与皮肤，方便调用方打日志。失败时不会抛错，属性保持原值的前提是 doc.documentElement 存在。
 */
export function applyDeviceSkin(doc: Document = document): { device: DeviceClass; skin: SkinName } {
  const signals = readDeviceSignals();
  const device = classifyDevice(signals);
  const skin = classifySkin(device, signals.innerWidth, signals.innerHeight);
  doc.documentElement.dataset.device = device;
  doc.documentElement.dataset.skin = skin;
  return { device, skin };
}

/**
 * 启动时写一次属性，并在旋转、窗口尺寸变化时只改属性。
 *
 * 不重挂 React 树，不重连 WebSocket。同一局内横竖屏切换因此能留下手牌和下注。
 *
 * @returns 取消监听的函数。重复调用会再绑一套监听，调用方应只在入口绑一次。
 */
export function bindDeviceSkin(): () => void {
  applyDeviceSkin();
  const onChange = () => applyDeviceSkin();
  window.addEventListener('resize', onChange);
  window.addEventListener('orientationchange', onChange);
  return () => {
    window.removeEventListener('resize', onChange);
    window.removeEventListener('orientationchange', onChange);
  };
}
