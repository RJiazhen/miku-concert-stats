<script setup lang="ts">
/**
 * 顶部的调试开关：自由视野、框外也画、直接落位、只显示成品图。
 *
 * 它们不属于任何一组参数，而是"当前在看什么"的视图切换，所以从参数面板搬到页面顶部：
 * 切到「计划」读数时也还在，调参时也不用滚到面板深处去找。
 *
 * 直接落位与只显示成品图互相排斥（同时打开时成品图优先）。
 */
import { computed } from 'vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import { useLab } from '../composables/useLab'

const lab = useLab()
const { form } = lab

/** 自由视野：只替换预览相机，画面上会画出动画视野的取景框。 */
const freeView = computed({
  get: () => form.freeView,
  set: (next: boolean) => {
    form.freeView = next
    lab.schedulePreviewDraw()
  },
})

/** 直接落位：不派海报，目标图直接出现在槽位上（调试装配节奏）。 */
const assemblyOnly = computed({
  get: () => form.assemblyOnly,
  set: (next: boolean) => {
    form.assemblyOnly = next
    // 成品图模式不显示任何过程；打开这个就把它让开，避免"开了却没反应"。
    if (next) form.pictureOnly = false
    // 改装配模式要重建计划：立刻画一帧（会清掉面板 debounce）。
    lab.scheduleDraw()
  },
})

/** 只显示成品图：整个过程都不显示，只留成品与运镜（调试相机曲线）。 */
const pictureOnly = computed({
  get: () => form.pictureOnly,
  set: (next: boolean) => {
    form.pictureOnly = next
    if (next) form.assemblyOnly = false
    lab.scheduleDraw()
  },
})

/** Farthest animation-camera view, drawn as a frame. */
const showFarView = computed({
  get: () => form.showFarView !== false,
  set: (next: boolean) => {
    form.showFarView = next
    lab.schedulePreviewDraw()
  },
})

/** 框外也画：不按动画取景裁剪，自由视野下看全体飞行/槽位。 */
const showOffscreen = computed({
  get: () => form.showOffscreen === true,
  set: (next: boolean) => {
    form.showOffscreen = next
    lab.schedulePreviewDraw()
  },
})

/** 开关说明，做成 `title` 提示。 */
const SWITCHES = [
  { key: 'freeView', label: '自由视野', title: '巡视镜头（跟手；近景真图、远景色块，与动画预览同一 LOD）', model: freeView },
  {
    key: 'showFarView',
    label: '最远视野',
    title: '画出动画镜头拉到最远时的视野框',
    model: showFarView,
  },
  {
    key: 'showOffscreen',
    label: '框外也画',
    title: '不裁掉动画取景外的海报，方便自由视野下看总体飞行/槽位',
    model: showOffscreen,
  },
  { key: 'assemblyOnly', label: '直接落位', title: '不派海报，目标图按时间表直接出现在槽位上', model: assemblyOnly },
  { key: 'pictureOnly', label: '只显示成品图', title: '成品图始终完整，不显示任何过程（调试运镜）', model: pictureOnly },
] as const
</script>

<template>
  <div class="switches">
    <label v-for="item in SWITCHES" :key="item.key" class="toggle" :title="item.title">
      <span>{{ item.label }}</span>
      <SwitchRoot v-model="item.model.value" class="switch">
        <SwitchThumb class="knob" />
      </SwitchRoot>
    </label>
  </div>
</template>

<style scoped>
.switches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 14px;
  min-width: 0;
}

.toggle {
  display: flex;
  align-items: center;
  gap: 6px;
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
