/**
 * Lab 导出侧入口：转发 wall 离屏工厂（浏览器安全）。
 *
 * Node 注入见 `render-lab-frames.ts` 的 `installNapiOffscreenCanvas`。
 */

export {
  createOffscreenCanvas,
  setOffscreenCanvasFactory,
  type OffscreenCanvasFactory,
  type OffscreenSurface,
} from '../../wall/offscreen'
