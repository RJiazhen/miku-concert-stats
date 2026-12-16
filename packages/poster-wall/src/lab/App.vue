<script setup lang="ts">
/**
 * lab 的外壳：标题栏 + 画布 + 播放条 + 右侧路由区。
 *
 * 画布**不随路由卸载**，所以切到「计划」读数时播放还能继续；路由切换的只是右侧那一栏
 * （参数 / 计划）。键盘快捷键也在这里统一注册，和按钮共用同一批动作。
 *
 * 右侧栏滚动位置按路由写入 localStorage，刷新或切回时恢复。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import DirtyOverridesFab from './components/DirtyOverridesFab.vue'
import LabStage from './components/LabStage.vue'
import TransportBar from './components/TransportBar.vue'
import ViewSwitches from './components/ViewSwitches.vue'
import { useLab } from './composables/useLab'
import { readPanelScroll, writePanelScroll } from './shared/panel-ui-storage'

const lab = useLab()
const route = useRoute()
/** 右侧可滚动栏。 */
const panelEl = ref<HTMLElement | null>(null)
/** 滚动写入节流句柄。 */
let scrollWriteFrame = 0
/** 恢复滚动时跳过一次写入，避免把旧值盖掉。 */
let suppressScrollWrite = false

/**
 * 焦点是否在「正在打字」的控件里。
 *
 * 只对文本类 input / textarea / contenteditable 让路；拉杆拇指、进度条 range、
 * 按钮上的空格/方向键仍走播放快捷键（否则调完参数后快捷键像失灵）。
 */
const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.tagName === 'TEXTAREA') return true
  if (target.tagName !== 'INPUT') return false
  const type = (target as HTMLInputElement).type
  return type === 'text' || type === 'number' || type === 'search' || type === 'password' || type === ''
}

/**
 * 全局快捷键：空格播放/暂停，左右方向键逐帧。
 *
 * 捕获阶段注册：Reka 拉杆等会在目标阶段先吃掉方向键；冒泡阶段再听就太晚。
 */
const onKeydown = (event: KeyboardEvent): void => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.code !== 'Space' && event.code !== 'ArrowLeft' && event.code !== 'ArrowRight') return
  if (isTypingTarget(event.target)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.code === 'Space') {
    lab.togglePlay()
    return
  }
  lab.pause()
  lab.setFrame(lab.index.value + (event.code === 'ArrowRight' ? 1 : -1))
}

/**
 * 把缓存的 scrollTop 应用到右侧栏（等路由内容布局后再设）。
 *
 * @param path 当前 path
 */
const restorePanelScroll = async (path: string): Promise<void> => {
  const top = readPanelScroll(path)
  if (top == null) return
  suppressScrollWrite = true
  await nextTick()
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
  const el = panelEl.value
  if (el != null) el.scrollTop = top
  suppressScrollWrite = false
}

/**
 * 滚动时节流写入当前路由的 scrollTop。
 */
const onPanelScroll = (): void => {
  if (suppressScrollWrite) return
  const el = panelEl.value
  if (el == null) return
  if (scrollWriteFrame !== 0) return
  scrollWriteFrame = window.requestAnimationFrame(() => {
    scrollWriteFrame = 0
    const node = panelEl.value
    if (node == null) return
    writePanelScroll(route.path, node.scrollTop)
  })
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  void restorePanelScroll(route.path)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  if (scrollWriteFrame !== 0) {
    window.cancelAnimationFrame(scrollWriteFrame)
    scrollWriteFrame = 0
  }
})

watch(
  () => route.path,
  (path, prev) => {
    const el = panelEl.value
    if (el != null && prev != null && prev !== path) {
      writePanelScroll(prev, el.scrollTop)
    }
    void restorePanelScroll(path)
  },
)
</script>

<template>
  <div class="shell">
    <header class="nav">
      <span class="title">ENTRANCE LAB</span>
      <nav class="links">
        <RouterLink to="/">参数</RouterLink>
        <RouterLink to="/plan">计划</RouterLink>
      </nav>
      <!-- 三个调试开关常驻顶部：切到「计划」读数时也还在。 -->
      <ViewSwitches />
      <span class="note">空格播放 · ← → 逐帧</span>
    </header>

    <main class="lab">
      <LabStage />
      <TransportBar />
    </main>

    <aside class="panel">
      <div ref="panelEl" class="panel-scroll" @scroll.passive="onPanelScroll">
        <RouterView />
      </div>
      <DirtyOverridesFab />
    </aside>
  </div>
</template>

<style scoped>
.shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-areas:
    'nav panel'
    'lab panel';
  gap: 12px 16px;
  height: 100%;
  padding: 16px;
  background: var(--bg);
  color: var(--text);
  font: 12px/1.5 var(--sans);
}

.nav {
  display: flex;
  flex-wrap: wrap;
  grid-area: nav;
  align-items: center;
  gap: 8px 16px;
  min-width: 0;
}

.title {
  color: var(--mint);
  font: 10px var(--mono);
  letter-spacing: 0.14em;
}

.links {
  display: flex;
  gap: 6px;
}

.links a {
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  color: #b9b9c6;
  font: 10px var(--mono);
  text-decoration: none;
}

.links a:hover {
  border-color: #ffffff40;
  color: var(--text);
}

/* 当前路由高亮：`router-link-active` 由 vue-router 自动加。 */
.links a.router-link-active {
  border-color: #8bffd366;
  color: var(--mint);
  background: #8bffd314;
}

.note {
  margin-left: auto;
  color: var(--dim);
  font: 10px var(--mono);
}

.lab {
  display: flex;
  grid-area: lab;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  min-height: 0;
}

.panel {
  position: relative;
  display: flex;
  grid-area: panel;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.panel-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
  padding-bottom: 52px;
}

@media (max-width: 900px) {
  .shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'nav'
      'lab'
      'panel';
    height: auto;
    min-height: 100%;
  }

  .note {
    display: none;
  }

  .lab {
    min-height: 60vh;
  }
}
</style>
