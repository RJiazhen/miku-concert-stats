<script setup lang="ts">
/**
 * 参数面板：分组 + 每个参数的 NumberField。
 *
 * 分组里的每一项只写「参数名 + 中文标签 + 步长」，区间与默认值全部来自 `LIMITS`——
 * 想加一个旋钮，只在 `LIMITS` 加一项、再在下面的分组里写一行，页面不需要别的改动。
 */
import { computed } from 'vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import type { LimitKey } from '../shared/normalize'
import { LIMITS } from '../shared/normalize'
import { PARAM_HINTS } from '../shared/param-hints'
import ParamField from './ParamField.vue'
import {
  CAMERA_EASE,
  CAMERA_PRESETS,
  DEFAULT_EASE,
  DENSITY_EASE,
  DENSITY_PRESETS,
  SPEED_EASE,
  SPEED_PRESETS,
} from '../shared/bezier'
import { PICTURE_CENTRE } from '../shared/world'
import { labDefaults, labResolvedDefaults, useLab } from '../composables/useLab'
import CurveEditor from './CurveEditor.vue'
import LodTierTable, { type LodTierRow } from './LodTierTable.vue'
import ParamFieldList, { type ParamSpec } from './ParamFieldList.vue'
import ParamSection from './ParamSection.vue'

/** 参数规格（控件类型等）；区间来自 `LIMITS`。 */
type Spec = ParamSpec

const lab = useLab()
const { form, openingPan } = lab

/**
 * 把四个独立 ease 参数绑成曲线编辑器的 `number[]`。
 *
 * @param keys 表单上的 x1/y1/x2/y2 键
 * @param fallback 未填时的控制点
 */
const easeBinding = (
  keys: readonly [LimitKey, LimitKey, LimitKey, LimitKey],
  fallback: { x1: number; y1: number; x2: number; y2: number },
) =>
  computed<number[]>({
    get: () => [
      form[keys[0]] ?? fallback.x1,
      form[keys[1]] ?? fallback.y1,
      form[keys[2]] ?? fallback.x2,
      form[keys[3]] ?? fallback.y2,
    ],
    set: (next) => {
      const [x1, y1, x2, y2] = next
      if (x1 !== undefined) form[keys[0]] = x1
      if (y1 !== undefined) form[keys[1]] = y1
      if (x2 !== undefined) form[keys[2]] = x2
      if (y2 !== undefined) form[keys[3]] = y2
    },
  })

/** 「已装配比例」曲线的四个控制点。 */
const fillEase = easeBinding(
  ['fillEaseX1', 'fillEaseY1', 'fillEaseX2', 'fillEaseY2'],
  DEFAULT_EASE,
)

/** 「运镜」曲线的四个控制点。 */
const cameraEase = easeBinding(
  ['moveEaseX1', 'moveEaseY1', 'moveEaseX2', 'moveEaseY2'],
  CAMERA_EASE,
)

/** 海报飞行速度曲线的四个控制点。 */
const speedEase = easeBinding(
  ['speedEaseX1', 'speedEaseY1', 'speedEaseX2', 'speedEaseY2'],
  SPEED_EASE,
)

/** Density transition from the filled wall to the outer flight edge. */
const densityEase = easeBinding(
  ['flightDensityEaseX1', 'flightDensityEaseY1', 'flightDensityEaseX2', 'flightDensityEaseY2'],
  DENSITY_EASE,
)

/** 表单键是否为 null（跟随内部默认）。 */
const isFollowing = (key: LimitKey): boolean => form[key] === null

/**
 * 一个参数当前显示的值。
 *
 * 表单为 `null`（未填）时显示**内部默认**：`freeX`/`freeY` 跟开场 pan，其它跟 `LIMITS.fallback`。
 * 改一次之后表单里存具体数字；想回到跟随就清空 / 单项重置。
 */
const shown = (key: LimitKey): number | null => {
  const raw = form[key]
  if (raw !== null) {
    if (key === 'flightEdgeDensity') {
      return Math.min(LIMITS.flightEdgeDensity.max, Math.max(LIMITS.flightEdgeDensity.min, raw))
    }
    return raw
  }
  if (key === 'freeX') return Math.round(openingPan.value.x * 100) / 100
  if (key === 'freeY') return Math.round(openingPan.value.y * 100) / 100
  const fallback = labResolvedDefaults[key]
  return typeof fallback === 'number' ? fallback : null
}

/**
 * 提交一个参数值；`null` = 留空（只有自由视野的 x / y 有意义）。
 *
 * 一处细节：数字框显示的是"跟随"时解析出来的那个数，用户只是在里面点了一下、没真的改，
 * 组件也会回传同一个值。那种情况保持 `null`，否则"跟随"会被一次无意的点击悄悄固定住。
 */
const commit = (key: LimitKey, value: number | null): void => {
  if (form[key] === null && value !== null && Math.abs(value - (shown(key) ?? value)) < 1e-9) return
  form[key] = value
}

/**
 * 一项的初始值。
 *
 * 取自同一份归一化默认值（`labDefaults`），所以「单项重置」和「全部重置」永远指向同一个数；
 * 自由视野的 x / y 在这里是 `null`，重置后回到「跟随开场镜头」。
 */
const initialOf = (key: LimitKey): number | null => labDefaults[key] ?? null

/** 某键的 hover 说明。 */
const hintOf = (key: LimitKey): string => PARAM_HINTS[key]

/**
 * 这一项是否偏离初始值。
 *
 * 比的是**原始表单值**，不是显示值：自由视野的 x / y 显示的是"跟随"解析出来的坐标，
 * 拿它和初始值 `null` 比会永远判脏。容差覆盖拉杆的浮点累加。
 */
const isDirty = (key: LimitKey): boolean => {
  const raw = form[key]
  const initial = initialOf(key)
  if (raw === null || initial === null) return raw !== initial
  return Math.abs(raw - initial) > 1e-9
}

/** 相机分组：曲线之前的那些数值。坐标与世界相关的量统一用拉杆（读数可点开输入精确值）。 */
const CAMERA: Spec[] = [
  { key: 'freeze', label: '视野 zoom', step: 0.05, digits: 2, unit: '×' },
  { key: 'freeX', label: '视野 x', step: 20, digits: 0 },
  { key: 'freeY', label: '视野 y', step: 20, digits: 0 },
  { key: 'startX', label: '开场 pan x', step: 20, digits: 0 },
  { key: 'startY', label: '开场 pan y', step: 20, digits: 0 },
  { key: 'anchorX', label: '拼接起点 x', step: 20, digits: 0 },
  { key: 'anchorY', label: '拼接起点 y', step: 20, digits: 0 },
  { key: 'pullProgress', label: '运镜结束进度', step: 0.005, digits: 3 },
]

/** 相机分组里曲线之后的那些数值。 */
const CAMERA_TAIL: Spec[] = [
  { key: 'panFollow', label: '平移跟随扩张', step: 0.05, digits: 2 },
  { key: 'openingZoom', label: '起始缩放', step: 0.01, digits: 2 },
]

/** 海报飞行的近距匹配。 */
const LANDERS_NEAR: Spec[] = [
  { key: 'nearMatchCount', label: '近距匹配前 N 名', step: 1, digits: 0, unit: ' 槽' },
]

/** 近距半径字段的 LIMITS。 */
const nearMatchRadiusLimit = LIMITS.nearMatchRadius

/** 预览圆开关。 */
const showNearMatchRadius = computed({
  get: () => form.showNearMatchRadius === true,
  set: (next: boolean) => {
    form.showNearMatchRadius = next
    lab.schedulePreviewDraw()
  },
})

/** 近距半径表单值（null = 跟随默认）。 */
const nearMatchRadiusModel = computed({
  get: () => form.nearMatchRadius,
  set: (next: number | null) => {
    commit('nearMatchRadius', next)
  },
})

/** 装配分组。 */
const ASSEMBLY: Spec[] = [
  { key: 'fillSeconds', label: '填充时长', step: 0.01, digits: 2, unit: ' s' },
  { key: 'fillBrakePercent', label: '收尾减速区间', step: 1, digits: 0, unit: '%' },
  { key: 'assembleProgress', label: '开始拼接的时间', step: 0.001, digits: 3 },
  { key: 'frontierNoise', label: '前沿不规则程度', step: 0.01, digits: 2 },
]

/** 飞行初速度和末段减速。 */
const motionFields: Spec[] = [
  { key: 'flightBrakePercent', label: '飞行末段减速比例', step: 1, digits: 0, unit: '%' },
  { key: 'driftMultiplier', label: '滚动速度继承倍率', step: 0.1, digits: 2 },
]

const WALL: Spec[] = [
  { key: 'rows', label: '行数', step: 2, digits: 0, unit: ' 行' },
  {
    key: 'openingPadRows',
    label: '开场上下外延',
    step: 1,
    digits: 0,
    unit: ' 行',
  },
  {
    key: 'openingMatchMinProgress',
    label: '开场可匹配最早进度',
    step: 0.01,
    digits: 2,
  },
  { key: 'openingBend', label: '起步速度波动', step: 0.02, digits: 2 },
  { key: 'flightEdgeDensity', label: '末端密度', step: 0.0001, digits: 6, unit: '×', scale: 'log' },
]

/**
 * 绘制 LOD：每行一档（门槛 | 类型 | 烘焙高）；单色是可选类型，不绑定末档。
 */
const LOD_ROWS: LodTierRow[] = [
  {
    name: '1',
    gate: 'lodGatePx1',
    gateStep: 1,
    gateDigits: 0,
    kind: 'lodKind1',
    bake: 'lodBakePx1',
    bakeStep: 1,
    bakeDigits: 0,
    hint: PARAM_HINTS.lodGatePx1,
  },
  {
    name: '2',
    gate: 'lodGatePx2',
    gateStep: 1,
    gateDigits: 0,
    kind: 'lodKind2',
    bake: 'lodBakePx2',
    bakeStep: 1,
    bakeDigits: 0,
    hint: PARAM_HINTS.lodGatePx2,
  },
  {
    name: '3',
    gate: 'lodGatePx3',
    gateStep: 1,
    gateDigits: 0,
    kind: 'lodKind3',
    bake: 'lodBakePx3',
    bakeStep: 1,
    bakeDigits: 0,
    hint: PARAM_HINTS.lodGatePx3,
  },
  {
    name: '4',
    gate: 'lodGatePx4',
    gateStep: 0.5,
    gateDigits: 1,
    kind: 'lodKind4',
    bake: 'lodBakePx4',
    bakeStep: 1,
    bakeDigits: 0,
    hint: PARAM_HINTS.lodGatePx4,
  },
  {
    name: '5',
    gate: 'lodGatePx5',
    gateStep: 0.5,
    gateDigits: 1,
    kind: 'lodKind5',
    bake: 'lodBakePx5',
    bakeStep: 1,
    bakeDigits: 0,
    hint: PARAM_HINTS.lodGatePx5,
  },
]

/** 单色 ↔ 小图交叉淡入带宽。 */
const LOD_BLEND: Spec[] = [
  {
    key: 'lodBlendPx',
    label: '单色淡入带宽',
    step: 0.5,
    digits: 1,
    unit: ' px',
  },
]
</script>

<template>
  <div class="params">
    <ParamSection id="motion" title="海报飞行">
      <p class="hint">每行的横向滚动速度在飞行中逐渐降为零，海报按原定时间到达槽位。</p>
      <ParamFieldList
        :specs="motionFields"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <CurveEditor
        v-model="speedEase"
        name="speed"
        label="飞行匀加速曲线（时间→速度）"
        :initial="SPEED_EASE"
        :presets="SPEED_PRESETS"
        x-label="飞行时间"
        y-label="相对速度"
        hint="横轴为飞行时间，纵轴为加速方向上的相对速度。曲线控制减速前的加速过程，横向初速度单独衰减。"
      />
      <ParamFieldList
        :specs="LANDERS_NEAR"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <div class="near-radius-row">
        <ParamField
          id="nearMatchRadius"
          label="近距匹配半径"
          :hint="hintOf('nearMatchRadius')"
          :min="nearMatchRadiusLimit.min"
          :max="nearMatchRadiusLimit.max"
          :step="20"
          :digits="0"
          control="number"
          :initial="initialOf('nearMatchRadius')"
          :dirty="isDirty('nearMatchRadius')"
          :following="isFollowing('nearMatchRadius')"
          v-model="nearMatchRadiusModel"
        />
        <label class="radius-switch" title="以拼接起点为圆心画半径圆（仅预览）">
          <span>显示半径</span>
          <SwitchRoot v-model="showNearMatchRadius" class="switch">
            <SwitchThumb class="knob" />
          </SwitchRoot>
        </label>
      </div>
      <p class="hint">
        前 <code>{{ shown('nearMatchCount') }}</code> 名槽位只从相对槽位
        <code>{{ shown('nearMatchRadius') }}</code> 半径内抽墙格；「显示半径」以拼接起点画同尺圆。
        每张墙海报从格子起点飞到匹配槽位；上曲线定相对速度，到达时间定总时长。墙匹配始终同图。
      </p>
    </ParamSection>

    <ParamSection id="assembly" title="装配">
      <CurveEditor
        v-model="fillEase"
        name="fill"
        label="已装配比例曲线"
        :initial="DEFAULT_EASE"
        hint="横轴 = 填充时间，纵轴 = 已装配比例，曲线越陡那一刻落位越密。默认 cubic-bezier(0.42, 0, 0.716, 0.6344)。"
      />
      <ParamFieldList
        :specs="ASSEMBLY"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <p class="hint">
        上面那条曲线就是到位时间表：横轴是填充时间，纵轴是已装配比例，斜率决定每一刻落位多密。
        填充顺序仍然是从拼接起点向外，时长由 <code>{{ shown('fillSeconds') }}</code> 决定。
        开始拼接时间 <code>{{ shown('assembleProgress') }}</code>；
        收尾减速会把部分落位提前，让最后一段逐渐放缓。
      </p>
    </ParamSection>

    <ParamSection id="camera" title="相机">
      <ParamFieldList
        :specs="CAMERA"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <CurveEditor
        v-model="cameraEase"
        name="camera"
        label="运镜曲线"
        :initial="CAMERA_EASE"
        :presets="CAMERA_PRESETS"
        x-label="运镜时间"
        y-label="拉远进度"
        hint="横轴 = 运镜时间，纵轴 = 已拉远的比例，斜率就是这一瞬间的拉远速度。默认「先冲后收」：起步快、到位时速度归零。"
      />
      <ParamFieldList
        :specs="CAMERA_TAIL"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <p class="hint">
        视野 x / y 留空时跟随开场镜头（当前
        <code>{{ Math.round(openingPan.x) }}, {{ Math.round(openingPan.y) }}</code>）。
        拼接起点是<b>另一件事</b>：填充顺序与出生方向围着它转，可以和开场镜头完全无关；
        默认值就落在开场镜头正对的那条竖线上（两者 x 都是 <code>0</code>），
        起点比镜头的注视点低 <code>220</code>。
        x 轴原点正是那一点，所以成品图整体偏在 <code>x = {{ PICTURE_CENTRE.x }}</code>。
        读数点一下可以输入精确值。
      </p>
    </ParamSection>

    <ParamSection id="wall" title="海报墙海报">
      <ParamFieldList
        :specs="WALL"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <CurveEditor
        v-model="densityEase"
        name="flight-density"
        label="飞行密度过渡曲线"
        :initial="DENSITY_EASE"
        :presets="DENSITY_PRESETS"
        x-label="离初始墙的距离"
        y-label="向末端密度过渡"
        hint="横轴为沿各方向从墙边到圆边的距离进度，纵轴为指数插值进度。曲线越早升高，海报越早变疏，生成半径通常越大。"
      />
      <p class="hint">
        开场完整墙相对首帧画框上下各外延
        <code>{{ shown('openingPadRows') }}</code> 行，左右不外延。
        填充进度 ≥ <code>{{ shown('openingMatchMinProgress') }}</code> 的槽位可抽开场格；
        未匹配的海报沿用飞散曲线
        <code>speedEase</code>。
        初始海报墙的起步速度波动幅度
        <code>{{ shown('openingBend') }}</code>。
        初始墙之外的飞行海报生成在以拼接起点为圆心的圆内，密度从墙边的铺满密度按指数过渡到圆边的
        <code>{{ shown('flightEdgeDensity') }}</code>
        倍，圆的半径随密度调整。
      </p>
    </ParamSection>

    <ParamSection id="lod" title="绘制 LOD">
      <LodTierTable
        :rows="LOD_ROWS"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        @commit="commit"
      />
      <ParamFieldList
        :specs="LOD_BLEND"
        :is-following="isFollowing"
        :initial-of="initialOf"
        :is-dirty="isDirty"
        :shown="shown"
        :hint-of="hintOf"
        @commit="commit"
      />
      <p class="hint">
        档位和图片占比按海报的逻辑高度（行高 × zoom）计算，不受 DPR 影响。
        每档自选类型（原图 / 小图 / 单色）；小图才填烘焙高。默认档 5 为单色，可改成小图。
        门槛乱序时运行时会整理为严格降序。
        淡入带宽：在上一档门槛下方这段区间内，单色垫底 + 小图 alpha 渐增。
      </p>
    </ParamSection>

    <ParamSection id="howto" title="这一页怎么改" :open="false">
      <p class="hint">
        这一页只负责布局和表单。任何输入变化都走同一条通路：
        <code>setupFrame(form)</code> 归一化并（按需）重建计划 → 选相机并
        <code>viewAt(progress)</code> 得到视野 → <code>renderFrame({ setup, view })</code> 画出来。
      </p>
      <p class="hint">
        <b>绘制入口</b> <code>render/frame.ts</code><br />
        <b>相机</b> <code>shared/camera.ts</code>：只暴露
        <code>viewAt(progress) → {{ '{' }} zoom, pan, box {{ '}' }}</code><br />
        <b>视口</b> <code>shared/viewport.ts</code>：固定 1920×1080（16:9）<br />
        <b>海报数据</b> <code>data/posters.ts</code>、<b>计划</b>
        <code>data/build-plan.ts</code>、<b>轨迹</b> <code>data/flight.ts</code><br />
        <b>参数区间</b> <code>shared/normalize.ts</code>
      </p>
      <p class="hint">
        完整说明见 <code>docs/entrance-motion.md</code>；控制台可用
        <code>__lab.plan()</code>、<code>__lab.frame(p)</code>。
      </p>
    </ParamSection>
  </div>
</template>

<style scoped>
.params {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hint {
  margin: 8px 0 0;
  color: var(--dim);
  font-size: 11px;
  line-height: 1.6;
}

.hint code {
  padding: 1px 4px;
  border-radius: 3px;
  background: #ffffff12;
  color: #d9d8e4;
  font: 10px var(--mono);
}

.near-radius-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: end;
}

.radius-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  color: #b9b9c6;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}

.switch {
  position: relative;
  flex: none;
  width: 30px;
  height: 16px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: #0c0e15;
  cursor: pointer;
}

.switch[data-state='checked'] {
  border-color: #8bffd366;
  background: #8bffd320;
}

.knob {
  display: block;
  width: 10px;
  height: 10px;
  margin: 2px;
  border-radius: 999px;
  background: var(--dim);
  transition: transform 120ms ease, background 120ms ease;
}

.switch[data-state='checked'] .knob {
  background: var(--mint);
  transform: translateX(14px);
}
</style>
