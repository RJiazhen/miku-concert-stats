<script setup lang="ts">
import { LOCALES, localeSelfName, type Locale } from '~~/shared/i18n/index.ts'
import { useAiChatPanel } from '~/composables/useAiChatPanel.ts'
import { useLocale } from '~/composables/useLocale.ts'
import { countVisibleLinks, inlineNavWidth } from '~~/shared/header-navigation.ts'
import { headerSocialLinks } from '~~/shared/header-social.ts'
import { RANKING_PATH, SERIES_WALL_PATH } from '~~/shared/homepage.ts'
import type { MessageKey } from '~~/shared/i18n/index.ts'

const { t, locale, setLocale, showOriginalTitle } = useLocale()
const { openPanel } = useAiChatPanel()
const colorMode = useColorMode()

/** Language choices without flags or emoji: the active language first, then the rest in switcher order. */
const languageItems = computed(() => {
  const current = locale.value
  const ordered: Locale[] = [current, ...LOCALES.filter((value) => value !== current)]
  return ordered.map((value) => ({ value, label: localeSelfName(value) }))
})

/** Whether the original-title switch can be used; Japanese titles are already the originals. */
const originalTitleDisabled = computed(() => locale.value === 'ja')

/** What the switch shows: always off in Japanese, otherwise the stored preference. */
const originalTitleShown = computed(() => !originalTitleDisabled.value && showOriginalTitle.value)

/** Applies the switch, keeping the stored preference untouched while Japanese is active. */
const toggleOriginalTitle = (next: boolean): void => {
  if (originalTitleDisabled.value) return
  showOriginalTitle.value = next
}

/**
 * True when the pointer can hover. Language opens on hover only then; touch / coarse
 * pointers keep click-to-open so the menu does not flash open on a tap.
 */
const HOVER_OPEN_QUERY = '(hover: hover) and (pointer: fine)'

/** Whether hover-open menus are allowed on this device. */
const hoverOpenMenus = ref(false)

let hoverOpenQuery: MediaQueryList | null = null

/** Syncs hover-open capability when the pointer media query changes. */
const syncHoverOpen = (): void => {
  hoverOpenMenus.value = hoverOpenQuery?.matches === true
}

/** Starts listening for hover-capable pointer changes. */
const startHoverOpenTracking = (): void => {
  hoverOpenQuery = window.matchMedia(HOVER_OPEN_QUERY)
  hoverOpenMenus.value = hoverOpenQuery.matches
  hoverOpenQuery.addEventListener('change', syncHoverOpen)
}

/** Releases the hover-capability listener. */
const stopHoverOpenTracking = (): void => {
  hoverOpenQuery?.removeEventListener('change', syncHoverOpen)
  hoverOpenQuery = null
}

/** Whether the language popover is open. */
const languageOpen = ref(false)

/** Pending close for the language popover, so crossing the gap into the panel never closes it. */
let languageCloseTimer: ReturnType<typeof setTimeout> | undefined

/** Opens the language popover on hover-capable devices and cancels a scheduled close. */
const openLanguage = (): void => {
  if (!hoverOpenMenus.value) return
  if (languageCloseTimer !== undefined) {
    clearTimeout(languageCloseTimer)
    languageCloseTimer = undefined
  }
  languageOpen.value = true
}

/** Closes the language popover after a short delay on hover-capable devices. */
const closeLanguageSoon = (): void => {
  if (!hoverOpenMenus.value) return
  if (languageCloseTimer !== undefined) clearTimeout(languageCloseTimer)
  languageCloseTimer = setTimeout(() => {
    languageOpen.value = false
    languageCloseTimer = undefined
  }, 180)
}

/** Cancels a pending language close when the header unmounts. */
const stopLanguageCloseTimer = (): void => {
  if (languageCloseTimer === undefined) return
  clearTimeout(languageCloseTimer)
  languageCloseTimer = undefined
}

/** Whether the compact navigation panel is open. */
const menuOpen = ref(false)

/** Hover-open state of the desktop "more" navigation popover. */
const moreOpen = ref(false)

/** Pending close for the "more" popover, so crossing the gap into the panel never closes it. */
let moreCloseTimer: ReturnType<typeof setTimeout> | undefined

/** Opens the "more" popover and cancels a scheduled close. */
const openMore = (): void => {
  if (moreCloseTimer !== undefined) {
    clearTimeout(moreCloseTimer)
    moreCloseTimer = undefined
  }
  moreOpen.value = true
}

/** Closes the "more" popover after a short delay, long enough to reach the panel. */
const closeMoreSoon = (): void => {
  if (moreCloseTimer !== undefined) clearTimeout(moreCloseTimer)
  moreCloseTimer = setTimeout(() => {
    moreOpen.value = false
    moreCloseTimer = undefined
  }, 180)
}

/** Cancels a pending "more" close when the header unmounts. */
const stopMoreCloseTimer = (): void => {
  if (moreCloseTimer === undefined) return
  clearTimeout(moreCloseTimer)
  moreCloseTimer = undefined
}

/** Picks a language and closes whichever menu opened the choice. */
const pickLanguage = (next: Locale): void => {
  setLocale(next)
  languageOpen.value = false
  menuOpen.value = false
}

/** Opens the trailing AI inspector from the compact menu and closes the menu. */
const openAiChat = (): void => {
  openPanel()
  menuOpen.value = false
}

/** Closes the compact navigation panel after the visitor picks a destination. */
const closeMenu = (): void => {
  menuOpen.value = false
}

const visibleCount = ref(0)
/** The same measured split controls navigation, utility buttons and fullscreen sheets. */
const inlineNav = computed(() => visibleCount.value > 0)

/** Dismiss portaled panels and release any sheet scroll lock on layout changes. */
watch(inlineNav, () => {
  stopMoreCloseTimer()
  stopLanguageCloseTimer()
  menuOpen.value = false
  moreOpen.value = false
  languageOpen.value = false
})

/**
 * Opens or closes the compact language sheet. Closes the nav panel first so the two
 * fullscreen sheets never stack.
 */
const toggleLanguageSheet = (): void => {
  menuOpen.value = false
  languageOpen.value = !languageOpen.value
}

/** Opens the compact nav panel and closes the language sheet if it was open. */
const toggleMenu = (): void => {
  languageOpen.value = false
  menuOpen.value = !menuOpen.value
}

/**
 * Drives the desktop language popover only while the wide header is active, so the
 * portaled panel never appears over the compact fullscreen sheet.
 */
const desktopLanguageOpen = computed({
  get: () => inlineNav.value && languageOpen.value,
  set: (next: boolean) => {
    if (!inlineNav.value) return
    languageOpen.value = next
  },
})

/** Closes every open menu, used by the Escape key. */
const closeMenus = (event: KeyboardEvent): void => {
  if (event.key !== 'Escape') return
  menuOpen.value = false
  moreOpen.value = false
  languageOpen.value = false
}

/**
 * Keeps the page behind an open compact sheet from scrolling. The desktop language
 * popover does not need a lock; only the nav panel and the language sheet do.
 */
const syncBodyScroll = (): void => {
  const languageSheet = languageOpen.value && !inlineNav.value
  document.body.style.overflow = menuOpen.value || languageSheet ? 'hidden' : ''
}
watch([menuOpen, languageOpen, inlineNav], syncBodyScroll)

onMounted(() => {
  startHoverOpenTracking()
  window.addEventListener('keydown', closeMenus)
})
onUnmounted(() => {
  stopHoverOpenTracking()
  window.removeEventListener('keydown', closeMenus)
  document.body.style.overflow = ''
})

/** Whether the dark theme is active; used for the appearance row's switch. */
const isDark = computed(() => colorMode.value === 'dark')

/** Switches between light and dark; an explicit choice replaces the system preference. */
const setDark = (next: boolean): void => {
  colorMode.preference = next ? 'dark' : 'light'
}

/**
 * Primary navigation. Labels are resolved in the active language at render time.
 * The admin backend (`/admin/...`) is intentionally absent: it is a hidden entry point reached
 * only by direct URL and protected by Cloudflare Access, so never add it here or to the footer.
 * Desktop preserves link order as space changes. The compact panel lists every entry.
 */
type NavLink = {
  /** Message key for the visible label. */
  readonly key: MessageKey
  /** Route the entry opens. */
  readonly to: string
  /** Icon shown before the label. */
  readonly icon: string
}

const links: readonly NavLink[] = [
  { key: 'nav.songs', to: RANKING_PATH, icon: 'i-lucide-music' },
  { key: 'nav.producers', to: '/producers', icon: 'i-lucide-user-round' },
  { key: 'nav.timeline', to: '/timeline', icon: 'i-lucide-chart-line' },
  {
    key: 'series.modeWall',
    to: SERIES_WALL_PATH,
    icon: 'i-lucide-layout-grid',
  },
  { key: 'nav.series', to: '/series', icon: 'i-lucide-layers' },
  { key: 'nav.cities', to: '/cities', icon: 'i-lucide-map-pin' },
]

const desktopNav = ref<HTMLElement | null>(null)
const inlineTools = ref<HTMLElement | null>(null)
const compactTools = ref<HTMLElement | null>(null)
let navObserver: ResizeObserver | undefined

/** Remaining destinations in their original order. */
const overflowLinks = computed(() => links.slice(visibleCount.value))

/** Measure the actual controls, including those parked outside the flex flow. */
function fitNavigation(): void {
  const nav = desktopNav.value
  const full = inlineTools.value
  const compact = compactTools.value
  if (!nav || !full || !compact) return
  const buttons = nav.querySelectorAll('[data-nav-button]')
  const widths = Array.from(buttons, button => button.getBoundingClientRect().width)
  const more = widths.pop()
  if (more === undefined || widths.length !== links.length) return

  // Always budget for the inline toolbar, even while the shorter compact toolbar is shown.
  const available = inlineNavWidth(
    nav.getBoundingClientRect().width,
    full.getBoundingClientRect().width,
    compact.getBoundingClientRect().width,
  )
  const gap = parseFloat(getComputedStyle(nav).columnGap) || 0
  visibleCount.value = countVisibleLinks(available, widths, gap, more)
  if (!visibleCount.value || !overflowLinks.value.length) {
    stopMoreCloseTimer()
    moreOpen.value = false
  }
}

/** Track remaining space and intrinsic widths through locale, font and utility changes. */
onMounted(() => {
  const nav = desktopNav.value
  const full = inlineTools.value
  const compact = compactTools.value
  if (!nav || !full || !compact) return
  navObserver = new ResizeObserver(fitNavigation)
  navObserver.observe(nav)
  navObserver.observe(full)
  navObserver.observe(compact)
  for (const button of nav.querySelectorAll('[data-nav-button]')) {
    navObserver.observe(button, { box: 'border-box' })
  }
  fitNavigation()
})

onBeforeUnmount(() => {
  navObserver?.disconnect()
  stopMoreCloseTimer()
  stopLanguageCloseTimer()
})
</script>

<template>
  <!-- One row at every width: nothing wraps, and narrow screens fold items away instead. -->
  <header class="glass-header sticky top-0 z-40">
    <div class="mx-auto flex max-w-chrome items-center gap-x-2 px-4 py-3 sm:gap-x-4 sm:px-6">
      <NuxtLink to="/" class="group flex min-w-0 items-center gap-2.5 text-inherit no-underline">
        <img
          src="/logo.png"
          :alt="t('common.appName')"
          width="32"
          height="32"
          class="size-8 shrink-0 rounded-lg ring-1 ring-black/10 dark:ring-white/15"
        >
        <span class="min-w-0 leading-tight">
          <span class="block truncate text-sm font-semibold tracking-tight">{{ t('common.appShort') }}</span>
          <span class="block truncate text-[11px] text-muted">{{ t('common.appSuffix') }}</span>
        </span>
      </NuxtLink>

      <!-- Hidden controls keep their intrinsic width for measurement without consuming row space. -->
      <nav ref="desktopNav" :inert="!inlineNav" class="relative flex min-w-0 flex-1 items-center gap-1" :aria-label="t('nav.main')">
        <UButton
          v-for="(link, index) in links"
          data-nav-button
          :class="{ 'invisible absolute start-0': index >= visibleCount }"
          :key="link.to"
          :to="link.to"
          :icon="link.icon"
          :label="t(link.key)"
          :aria-label="t(link.key)"
          color="neutral"
          variant="ghost"
          size="sm"
          class="w-max shrink-0"
        />
        <!--
          Hover opens the panel; a click pins or unpins it for keyboard and touch use.
          Deliberately no `@focus` and no `mode="hover"`: Reka's `onCloseAutoFocus` moves focus
          back to the trigger on close, so a focus-opened panel reopens right after it closes
          (the pointer is already gone, so nothing would close it again).
        -->
        <UPopover
          v-model:open="moreOpen"
          :content="{ align: 'start', sideOffset: 6, collisionPadding: 8 }"
        >
          <UButton
            data-nav-button
            :class="{ 'invisible absolute start-0': !inlineNav || !overflowLinks.length }"
            icon="i-lucide-ellipsis"
            :label="t('nav.more')"
            color="neutral"
            variant="ghost"
            size="sm"
            class="w-max shrink-0"
            :aria-label="t('nav.more')"
            aria-haspopup="menu"
            :aria-expanded="moreOpen"
            @mouseenter="openMore"
            @mouseleave="closeMoreSoon"
          />
          <template #content>
            <div
              class="flex w-44 flex-col gap-1 p-1.5"
              @mouseenter="openMore"
              @mouseleave="closeMoreSoon"
            >
              <UButton
                v-for="link in overflowLinks"
                :key="link.to"
                :to="link.to"
                :icon="link.icon"
                :label="t(link.key)"
                :aria-label="t(link.key)"
                color="neutral"
                variant="ghost"
                size="sm"
                class="justify-start"
                @click="moreOpen = false"
              />
            </div>
          </template>
        </UPopover>
      </nav>

      <div class="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 lg:gap-3">
        <!-- Input from `xl`; below that the same search stays available as its icon button. -->
        <SiteSearch />
        <div
          ref="inlineTools"
          :inert="!inlineNav"
          :class="{ 'invisible absolute right-0': !inlineNav }"
          class="flex w-max shrink-0 items-center gap-1 sm:gap-2 lg:gap-3"
        >
          <div>
            <AiPromptButton />
          </div>
          <USeparator
            orientation="vertical"
            decorative
            class="h-4"
          />
          <!--
            Wide screens: icon-only language trigger with a hover/click popover. No focus-open:
            Reka restores focus to the trigger on close, which would reopen the panel after a choice.
          -->
          <div>
            <UPopover
              v-model:open="desktopLanguageOpen"
              :content="{ align: 'end', sideOffset: 8, collisionPadding: 8 }"
            >
              <UButton
                icon="i-lucide-languages"
                color="neutral"
                variant="ghost"
                size="sm"
                :aria-label="t('nav.language')"
                aria-haspopup="menu"
                :aria-expanded="desktopLanguageOpen"
                @mouseenter="openLanguage"
                @mouseleave="closeLanguageSoon"
              />
              <template #content>
                <div
                  class="flex w-52 flex-col gap-1 p-1.5"
                  @mouseenter="openLanguage"
                  @mouseleave="closeLanguageSoon"
                >
                  <UButton
                    v-for="item in languageItems"
                    :key="item.value"
                    color="neutral"
                    :variant="item.value === locale ? 'soft' : 'ghost'"
                    size="sm"
                    class="justify-between"
                    :label="item.label"
                    :trailing-icon="item.value === locale ? 'i-lucide-check' : undefined"
                    @click="pickLanguage(item.value)"
                  />
                  <div class="mt-1 flex items-center justify-between gap-3 border-t border-default px-2 pt-2 pb-1">
                    <span
                      class="text-xs whitespace-nowrap"
                      :class="originalTitleDisabled ? 'text-dimmed' : 'text-muted'"
                    >{{ t('nav.showOriginalTitle') }}</span>
                    <USwitch
                      :model-value="originalTitleShown"
                      :disabled="originalTitleDisabled"
                      size="sm"
                      :aria-label="t('nav.showOriginalTitle')"
                      @update:model-value="toggleOriginalTitle"
                    />
                  </div>
                </div>
              </template>
            </UPopover>
          </div>
          <!-- Separates language from theme / social icons. -->
          <USeparator
            orientation="vertical"
            decorative
            class="h-4"
          />
          <div>
            <UColorModeButton color="neutral" variant="ghost" size="sm" />
          </div>
          <div
            v-for="link in headerSocialLinks"
            :key="link.key"
          >
            <UTooltip :text="t(link.tooltipKey)">
              <UButton
                :to="link.href"
                target="_blank"
                rel="noopener noreferrer"
                :icon="link.icon"
                color="neutral"
                variant="ghost"
                size="sm"
                :aria-label="t(link.ariaKey)"
              />
            </UTooltip>
          </div>
        </div>
        <div v-show="!inlineNav" ref="compactTools" class="flex shrink-0 items-center gap-1 sm:gap-2 lg:gap-3">
          <UButton
            icon="i-lucide-languages"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="t('nav.language')"
            aria-haspopup="dialog"
            :aria-expanded="languageOpen"
            @click="toggleLanguageSheet"
          />
          <USeparator orientation="vertical" decorative class="h-4" />
          <UButton
            icon="i-lucide-menu"
            color="neutral"
            variant="ghost"
            size="sm"
            class="shrink-0"
            :aria-label="t('nav.open')"
            aria-haspopup="dialog"
            :aria-expanded="menuOpen"
            @click="toggleMenu"
          />
        </div>
      </div>
    </div>
  </header>

  <!-- Compact layout: language choices fill the viewport under the header, same stacking as the nav panel. -->
  <div
    v-if="!inlineNav && languageOpen"
    class="fixed inset-0 z-30 bg-default"
    role="dialog"
    aria-modal="true"
    :aria-label="t('nav.language')"
  >
    <div class="mx-auto h-full max-w-chrome overflow-y-auto px-4 pt-16 pb-6 sm:px-6">
      <div class="flex flex-col gap-0.5">
        <UButton
          v-for="item in languageItems"
          :key="item.value"
          color="neutral"
          :variant="item.value === locale ? 'soft' : 'ghost'"
          size="md"
          class="justify-between"
          :label="item.label"
          :trailing-icon="item.value === locale ? 'i-lucide-check' : undefined"
          @click="pickLanguage(item.value)"
        />
        <div class="mt-1 flex items-center justify-between gap-3 border-t border-default px-2.5 pt-3 pb-1">
          <span
            class="text-sm whitespace-nowrap"
            :class="originalTitleDisabled ? 'text-dimmed' : 'text-muted'"
          >{{ t('nav.showOriginalTitle') }}</span>
          <USwitch
            :model-value="originalTitleShown"
            :disabled="originalTitleDisabled"
            size="sm"
            :aria-label="t('nav.showOriginalTitle')"
            @update:model-value="toggleOriginalTitle"
          />
        </div>
      </div>
    </div>
  </div>

  <!-- In compact mode the panel and the header together fill the viewport: the sheet covers even the
       header area, so no page content shows through its translucent background. It is a sibling
       of `<header>` rather than a child, because the header's `backdrop-filter` would otherwise
       re-anchor `position: fixed` to the header box. -->
  <div
    v-if="!inlineNav && menuOpen"
    class="fixed inset-0 z-30 bg-default"
    role="dialog"
    aria-modal="true"
    :aria-label="t('nav.open')"
  >
    <div class="mx-auto h-full max-w-chrome overflow-y-auto px-4 pt-16 pb-6 sm:px-6">
      <div class="flex flex-col gap-0.5">
          <UButton
            v-for="link in links"
            :key="link.to"
            :to="link.to"
            :icon="link.icon"
            :label="t(link.key)"
            :aria-label="t(link.key)"
            color="neutral"
            variant="ghost"
            size="md"
            class="justify-start"
            @click="closeMenu"
          />
          <!-- Appearance: label on the left, a themed switch whose thumb shows sun or moon. -->
          <div class="mt-1 flex flex-col gap-0.5 border-t border-default pt-1">
            <label class="flex items-center justify-between gap-3 px-2.5 py-2 whitespace-nowrap">
              <span class="text-sm text-muted">{{ t('nav.appearance') }}</span>
              <USwitch
                :model-value="isDark"
                checked-icon="i-tabler:moon-filled"
                unchecked-icon="i-tabler:sun-filled"
                :aria-label="t('nav.appearance')"
                size="sm"
                @update:model-value="setDark"
              />
            </label>
          </div>
          <!-- AI inspector on its own full-width row, then GitHub, X, and Bilibili icons centred below. -->
          <div class="mt-1 flex flex-col gap-0.5 border-t border-default pt-1">
            <UButton
              icon="i-tabler:message-question"
              :label="t('chat.open')"
              color="neutral"
              variant="ghost"
              size="md"
              class="justify-start"
              @click="openAiChat"
            />
          </div>
          <div class="mt-1 flex items-center justify-center gap-1 border-t border-default pt-1.5">
            <UTooltip
              v-for="link in headerSocialLinks"
              :key="link.key"
              :text="t(link.tooltipKey)"
            >
              <UButton
                :to="link.href"
                target="_blank"
                rel="noopener noreferrer"
                :icon="link.icon"
                color="neutral"
                variant="ghost"
                size="md"
                :aria-label="t(link.ariaKey)"
              />
            </UTooltip>
          </div>
      </div>
    </div>
  </div>
</template>
