/**
 * 参数中文标签与曲线分组：供「已改参数」摘要与其它只读列表复用。
 */

import type { LimitKey } from './normalize'

/** 布尔开关键（表单里非 LIMITS 的项）。 */
export type LabBoolKey =
  | 'freeView'
  | 'assemblyOnly'
  | 'pictureOnly'
  | 'pathEaseAffectsSpeed'
  | 'showOffscreen'
  | 'showNearMatchRadius'
  | 'showFarView'

/** 一条贝塞尔四控制点分组。 */
export type EaseGroup = {
  readonly id: string
  readonly label: string
  readonly keys: readonly [LimitKey, LimitKey, LimitKey, LimitKey]
}

/**
 * 面板曲线编辑器对应的四元组；摘要里合并成一行。
 */
export const EASE_GROUPS: readonly EaseGroup[] = [
  {
    id: 'fillEase',
    label: '已装配比例曲线',
    keys: ['fillEaseX1', 'fillEaseY1', 'fillEaseX2', 'fillEaseY2'],
  },
  {
    id: 'moveEase',
    label: '运镜曲线',
    keys: ['moveEaseX1', 'moveEaseY1', 'moveEaseX2', 'moveEaseY2'],
  },
  {
    id: 'speedEase',
    label: '墙飞速度曲线',
    keys: ['speedEaseX1', 'speedEaseY1', 'speedEaseX2', 'speedEaseY2'],
  },
  {
    id: 'flightDensityEase',
    label: '飞行密度过渡曲线',
    keys: ['flightDensityEaseX1', 'flightDensityEaseY1', 'flightDensityEaseX2', 'flightDensityEaseY2'],
  },
]

/** 属于某条曲线分组的 LimitKey 集合。 */
export const EASE_GROUP_KEY_SET: ReadonlySet<LimitKey> = new Set(
  EASE_GROUPS.flatMap((group) => [...group.keys]),
)

/** 每个 LimitKey 的短中文标签。 */
export const PARAM_LABELS: Record<LimitKey, string> = {
  freeze: '视野 zoom',
  freeX: '视野 x',
  freeY: '视野 y',
  startX: '开场 pan x',
  startY: '开场 pan y',
  anchorX: '拼接起点 x',
  anchorY: '拼接起点 y',
  pullProgress: '运镜结束进度',
  moveEaseX1: '运镜曲线 x1',
  moveEaseY1: '运镜曲线 y1',
  moveEaseX2: '运镜曲线 x2',
  moveEaseY2: '运镜曲线 y2',
  panFollow: '平移跟随扩张',
  openingZoom: '起始缩放',
  flightBrakePercent: '飞行末段减速比例',
  fillBrakePercent: '收尾减速区间',
  driftMultiplier: '滚动速度继承倍率',
  speedEaseX1: '墙飞速度 x1',
  speedEaseY1: '墙飞速度 y1',
  speedEaseX2: '墙飞速度 x2',
  speedEaseY2: '墙飞速度 y2',
  fillSeconds: '填充时长',
  fillEaseX1: '装配曲线 x1',
  fillEaseY1: '装配曲线 y1',
  fillEaseX2: '装配曲线 x2',
  fillEaseY2: '装配曲线 y2',
  assembleProgress: '开始拼接的时间',
  frontierNoise: '前沿不规则程度',
  nearMatchCount: '近距匹配前 N 名',
  nearMatchRadius: '近距匹配半径',
  rows: '行数',
  openingPadRows: '开场外延',
  openingMatchMinProgress: '开场可匹配最早进度',
  openingBend: '起步速度波动',
  flightEdgeDensity: '末端密度',
  flightDensityEaseX1: '飞行密度曲线 x1',
  flightDensityEaseY1: '飞行密度曲线 y1',
  flightDensityEaseX2: '飞行密度曲线 x2',
  flightDensityEaseY2: '飞行密度曲线 y2',
  lodGatePx1: 'LOD 档1门槛',
  lodGatePx2: 'LOD 档2门槛',
  lodGatePx3: 'LOD 档3门槛',
  lodGatePx4: 'LOD 档4门槛',
  lodGatePx5: 'LOD 档5门槛',
  lodKind1: 'LOD 档1类型',
  lodKind2: 'LOD 档2类型',
  lodKind3: 'LOD 档3类型',
  lodKind4: 'LOD 档4类型',
  lodKind5: 'LOD 档5类型',
  lodBakePx1: 'LOD 档1烘焙高',
  lodBakePx2: 'LOD 档2烘焙高',
  lodBakePx3: 'LOD 档3烘焙高',
  lodBakePx4: 'LOD 档4烘焙高',
  lodBakePx5: 'LOD 档5烘焙高',
  lodBlendPx: 'LOD 单色淡入带宽',
}

/** 布尔开关中文标签。 */
export const BOOL_LABELS: Record<LabBoolKey, string> = {
  freeView: '自由视野',
  assemblyOnly: '直接落位',
  pictureOnly: '只显示成品图',
  pathEaseAffectsSpeed: '路径缓动影响速度',
  showOffscreen: '框外也画',
  showNearMatchRadius: '显示近距半径',
  showFarView: '最远视野',
}
