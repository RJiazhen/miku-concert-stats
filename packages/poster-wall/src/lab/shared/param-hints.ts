/**
 * 参数面板 hover 说明：与 `LIMITS` 键一一对应。
 *
 * 表单项清空时仍用内部默认跑动画；说明里写的是「调它会影响什么」，方便边调边看。
 */

import type { LimitKey } from './normalize'

/** 每个可调参数的详细说明（中文）。 */
export const PARAM_HINTS: Record<LimitKey, string> = {
  flightBrakePercent: '每张海报在飞行的最后这段时间内减速至零。设为 0 可关闭，落位时刻保持不变。',
  fillBrakePercent: '在填充时段的最后这段时间，逐渐减少每秒落位的海报数量。设为 0 可关闭，总时长保持不变。',
  driftMultiplier: '海报继承所在行的水平速度，飞行中线性衰减至零。1 为原速，0 为静止起飞。',
  freeze: '自由视野下相对最远取景的 zoom 倍数。预览区滚轮也会改这个值并自动打开自由视野。',
  freeX: '自由视野平移 x。留空 = 跟随开场镜头 pan。预览区拖拽也会改它并打开自由视野。',
  freeY: '自由视野平移 y。留空 = 跟随开场镜头 pan。预览区拖拽也会改它并打开自由视野。',
  startX: '动画开场相机 pan 的 x（世界坐标）。',
  startY: '动画开场相机 pan 的 y（世界坐标）。',
  anchorX: '成品图拼接起点 x：填充顺序与落位方向围着它转，可与开场镜头无关。',
  anchorY: '成品图拼接起点 y。',
  pullProgress: '运镜结束时占动画总时长的比例。',
  moveEaseX1: '运镜贝塞尔 x1：横轴=运镜时间，纵轴=拉远进度。',
  moveEaseY1: '运镜贝塞尔 y1。',
  moveEaseX2: '运镜贝塞尔 x2。',
  moveEaseY2: '运镜贝塞尔 y2。',
  panFollow: '平移跟随画框扩张的程度：1 = 用满安全余量，越小越稳。',
  openingZoom: '开场镜头的缩放倍数，默认与展示墙的最小缩放一致。',
  speedEaseX1: '墙飞速度贝塞尔 x1：横=起飞→落槽时间，纵=相对速度；路程=速度积分归一。默认线性（匀加速）。不作用于开场飞散。',
  speedEaseY1: '墙飞速度贝塞尔 y1。',
  speedEaseX2: '墙飞速度贝塞尔 x2。',
  speedEaseY2: '墙飞速度贝塞尔 y2。',
  fillSeconds: '整段动画时长（秒），决定总帧数；其它 progress 旋钮相对本值。',
  fillEaseX1: '装配曲线贝塞尔 x1（横=填充时间/整段 progress 窗，纵=已装比例）。',
  fillEaseY1: '装配曲线贝塞尔 y1。',
  fillEaseX2: '装配曲线贝塞尔 x2。',
  fillEaseY2: '装配曲线贝塞尔 y2。',
  assembleProgress: '开始拼接的时间（相对填充时长的进度）：第一张落位不早于此时刻。',
  frontierNoise: '填充前沿不规则程度；0 = 干净距离场。',
  nearMatchCount: '前 N 个填充名次只从相对槽位中心的近距半径内抽墙格，避免开场飞距过大。',
  nearMatchRadius:
    '近距匹配半径（世界单位）。默认 = zoom 0.138 时画面宽度的一半；预览圆以拼接起点为圆心。',
  rows: '墙带行数（场景瓦片行带；影响起始画框尺度）。',
  openingPadRows:
    '首帧画框上下各补的行数，左右不外延。',
  openingMatchMinProgress:
    '开场板块格可匹配槽位的最早填充进度：仅 fillAt≥本值的槽位可抽开场格，并按该进度的槽位数量比例分配；匹配后与其它墙飞同 speedEase，其余仍飞散。',
  openingBend: '初始海报墙海报起步速度变化的随机幅度。越大，起步加速的差别越大。默认 0.5。',
  flightEdgeDensity: '圆边密度相对墙边铺满密度的倍数，范围 0.0001–1。默认 0.0039，设为 1 时整圈等密度。采用指数插值，例如设为 0.01 且曲线为线性时，各方向从墙边到圆边的中点密度都是 0.1 倍。',
  flightDensityEaseX1: '飞行密度过渡曲线 x1：横轴=从初始海报墙外缘到圆边缘，纵轴=向末端密度过渡的程度。默认线性。',
  flightDensityEaseY1: '飞行密度过渡曲线 y1。',
  flightDensityEaseX2: '飞行密度过渡曲线 x2。',
  flightDensityEaseY2: '飞行密度过渡曲线 y2。',
  lodGatePx1: '档 1 门槛：行高×镜头缩放 ≥ 本值进入本档。默认 32。五档应递减。',
  lodGatePx2: '档 2 门槛。默认 24。',
  lodGatePx3: '档 3 门槛。默认 12。',
  lodGatePx4: '档 4 门槛。默认 6。',
  lodGatePx5: '档 5 门槛；再小仍用档 5。默认 0.5。',
  lodKind1: '档 1 源类型：0 原图 / 1 小图 / 2 单色。默认原图。',
  lodKind2: '档 2 源类型。默认小图。',
  lodKind3: '档 3 源类型。默认小图。',
  lodKind4: '档 4 源类型。默认小图。',
  lodKind5: '档 5 源类型。默认单色；可改成小图等，不必用单色收尾。',
  lodBakePx1:
    '档 1 烘焙高度：小图源按此缩单张海报；正向播放时也作分档 filled 底图参考密度。默认 48。',
  lodBakePx2: '档 2 烘焙高度（单张小图 + 正向播放分档底图参考密度）。默认 48。',
  lodBakePx3: '档 3 烘焙高度。默认 32。',
  lodBakePx4: '档 4 烘焙高度。默认 16。',
  lodBakePx5: '档 5 烘焙高度。默认 8。',
  lodBlendPx:
    '单色 ↔ 更清晰档交叉淡入带宽（逻辑像素）：靠近上一档门槛时先铺平均色，再按 smoothstep 把小图/原图 alpha 从 0→1。默认 6；0 = 硬切。',
}
