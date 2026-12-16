<script setup lang="ts">
/**
 * 计划视图：这一帧与整份计划到底算出了什么。
 *
 * 全部是纯读数——不控制任何东西，所以可以边看画面边核对数字。
 * 数据来自 `report`（这一帧）、`planReport()`（计划构建），不做第二套统计。
 */
import { computed } from 'vue'
import { meta } from 'virtual:portrait-meta'
import { unionCoverageFrac } from '../data/coverage'
import { rectAt } from '../shared/rect'
import { useLab } from '../composables/useLab'
import ReadoutBlock from '../components/ReadoutBlock.vue'
import { formatEase } from '../shared/bezier'
import { PICTURE_CENTRE } from '../shared/world'

const { report, index, totalFrames, openingPan, form, remotePlan, remoteFrame } = useLab()

/** 这一帧的读数。 */
const frameLines = computed(() => {
  const painted = report.value
  if (painted === null) return ['加载中…']
  const { view, backing, animatedBox } = painted
  return [
    `帧号        ${index.value} / ${totalFrames.value - 1}`,
    `进度        ${view.progress.toFixed(3)}`,
    `zoom        ${view.zoom.toFixed(4)}`,
    `pan         ${view.pan.x.toFixed(1)}, ${view.pan.y.toFixed(1)}`,
    `box         ${Math.round(view.box.left)}, ${Math.round(view.box.top)} → ${Math.round(view.box.right)}, ${Math.round(view.box.bottom)}`,
    // 自由视野下画面上那个虚线框就是这块矩形；正常预览时它等于 box。
    `动画视野    ${Math.round(animatedBox.left)}, ${Math.round(animatedBox.top)} → ${Math.round(animatedBox.right)}, ${Math.round(animatedBox.bottom)}`,
    `backing     ${backing.width}×${backing.height}`,
    `画了         ${painted.drawn} 张`,
    `在飞         ${painted.flying} 张`,
    `已填槽位     ${painted.filled} 张`,
    `本帧耗时     ${painted.paintMs.toFixed(1)} ms`,
    (() => {
      const plan = remotePlan.value
      const frame = remoteFrame.value
      if (!plan || !frame) return '视野占比    —'
      const boxes = frame.visibleFilled.map(id => {
        const slot = plan.slots[id]!
        return rectAt(slot.x, slot.y, slot.width, slot.height)
      })
      for (let i = 0; i < frame.count; i++) {
        boxes.push(rectAt(frame.x[i]!, frame.y[i]!, frame.width[i]!, frame.height[i]!))
      }
      return `视野占比    ${(unionCoverageFrac(boxes, animatedBox) * 100).toFixed(1)} %`
    })(),
  ]
})

/** 相机的推导。 */
const cameraLines = computed(() => {
  const painted = report.value
  if (painted === null) return ['加载中…']
  const { framing, scene, viewport, options, view } = painted
  return [
    `起始 zoom   ${framing.startZoom.toFixed(4)}`,
    `目标 zoom   ${framing.targetZoom.toFixed(4)}`,
    `拉远倍数    ${(framing.startZoom / framing.targetZoom).toFixed(1)}×`,
    `开场海报    ${framing.openingPosterPixels.toFixed(0)} px 高`,
    `成品海报    ${framing.posterPixels.toFixed(2)} px 高`,
    `运镜进度    ${options.pullProgress.toFixed(3)}（settle ${framing.settleProgress.toFixed(3)}）`,
    `运镜曲线    ${formatEase({
      x1: options.moveEaseX1,
      y1: options.moveEaseY1,
      x2: options.moveEaseX2,
      y2: options.moveEaseY2,
    }, 2)}（斜率 = 拉远速度）`,
    `平移跟随    ${options.panFollow.toFixed(2)}（1 = 用满画框余量）`,
    '',
    `逻辑视口    ${viewport.width}×${viewport.height}（固定 16:9）`,
    `行高        ${scene.rowHeight.toFixed(1)} 世界单位`,
    `成品世界高  ${framing.pictureWorldHeight.toFixed(0)}`,
    `成品中心    ${PICTURE_CENTRE.x}, ${PICTURE_CENTRE.y}（世界坐标，x 轴原点在它左边）`,
    `画布边界    上 ${framing.canvasTop.toFixed(0)} · 左 ${framing.canvasLeft.toFixed(0)}`,
    `开场 pan    ${options.startX}, ${options.startY}`,
    `终点 pan    ${-PICTURE_CENTRE.x}, ${-PICTURE_CENTRE.y}（正对成品图中心）`,
    `本帧 pan    ${Math.round(view.pan.x)}, ${Math.round(view.pan.y)}`,
    `拼接起点    ${options.anchorX}, ${options.anchorY}（世界坐标）`,
    `起点偏移    距开场镜头 ${Math.round(Math.hypot(
      options.anchorX + options.startX,
      options.anchorY + options.startY,
    ))} 世界单位`,
    `预览        ${options.freeView
      ? `自由视野 ${options.freeze.toFixed(2)}×（一张海报 ${(framing.posterPixels * options.freeze).toFixed(1)} px）`
      : '跟随动画相机'}`,
    `视野 x / y  ${form.freeX ?? `跟随 ${Math.round(openingPan.value.x)}`}, ${form.freeY ?? `跟随 ${Math.round(openingPan.value.y)}`}`,
  ]
})

/** 成品图（固定）的几何。 */
const pictureLines = computed(() => {
  const painted = report.value
  return [
    `计划尺寸    ${meta.width} × ${meta.height} px`,
    `海报行数    ${meta.rows} 行（固定，来自计划）`,
    `每行高      ${meta.bandHeight.toFixed(2)} px`,
    `图宽高比    ${meta.aspect.toFixed(4)}`,
    `成品世界高  ${painted === null ? '—' : painted.framing.pictureWorldHeight.toFixed(0)}`,
    `成品世界宽  ${painted === null ? '—' : painted.framing.pictureWorldWidth.toFixed(0)}`,
  ]
})

/** 墙面的行构成（背景不画它，行高仍然决定一张海报多大）。 */
const wallLines = computed(() => {
  const painted = report.value
  if (painted === null) return ['加载中…']
  const { scene } = painted
  return [
    `行高        ${scene.rowHeight.toFixed(1)} 世界单位`,
    `行距周期    ${scene.stackPeriod.toFixed(1)}`,
    `行数        ${scene.rows.length}`,
    '背景        空（不画墙）',
  ]
})

/** 计划构建的结果。 */
const planLines = computed(() => {
  const built = remotePlan.value?.report
  if (!built) return ['加载中…']
  return [
    built.pictureOnly
      ? '装配模式    成品常驻（无飞行 / 无开场，仅运镜）'
      : built.assemblyOnly
        ? '装配模式    直接落位（无飞行 / 无开场海报）'
        : '装配模式    完整生成流（飞行 + 开场）',
    `槽位        ${built.slots}（${built.levels} 层）`,
    `生成海报    ${built.stream}`,
    `开场海报    ${built.openingPosters}（画面里唯一的现成墙上海报）`,
    `开场板块    下方补 ${built.openingRowsBelow} 行`,
    `严格同图    ${built.exactLandings}`,
    `出生帧      ${built.spawnFrames} 帧，峰值 ${built.maxSpawnPerFrame} / 均值 ${built.meanSpawnPerFrame.toFixed(1)} 张`,
    `装配曲线    停稳时已装 ${(built.assembledAtSettle * 100).toFixed(1)} %（填充窗口 ${built.fillFrom.toFixed(3)} – ${built.fillTo.toFixed(3)}）`,
    `首次落位    ${built.firstArrival.toFixed(3)}`,
    `末次落位    ${built.lastArrival.toFixed(3)}`,
    `最长飞行    ${built.longestFlight.toFixed(2)} s`,
    `运镜停稳    ${built.settleProgress.toFixed(3)}`,
    `建表耗时    ${Math.round(built.buildMs)} ms`,
  ]
})
</script>

<template>
  <div class="plan">
    <ReadoutBlock title="帧" :lines="frameLines" />
    <ReadoutBlock title="相机" :lines="cameraLines" />
    <ReadoutBlock title="成品图（固定）" :lines="pictureLines" />
    <ReadoutBlock title="计划" :lines="planLines" />
    <ReadoutBlock title="墙" :lines="wallLines" />
  </div>
</template>

<style scoped>
.plan {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
