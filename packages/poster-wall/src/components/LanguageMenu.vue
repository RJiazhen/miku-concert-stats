<script setup lang="ts">
/**
 * The interface-language dropdown.
 *
 * Reka UI supplies the behaviour (button semantics, focus return, outside-click and Escape
 * dismissal) and `floating-ui` positioning, so the list is portaled to `<body>` and placed with
 * collision handling. That is what keeps the dialog card's layout untouched when the list opens
 * — an in-flow menu inside the scrollable dialog used to add scrollable overflow.
 */
import { Check, Languages } from '@lucide/vue'
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { LOCALES, activeLocale, localeSelfName, setLocale, t, type Locale } from '../i18n'
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <button type="button" class="language-trigger" :aria-label="t('poster.language')">
        <Languages :size="13" :stroke-width="1.6" />
        <span class="language-trigger-label">{{ localeSelfName(activeLocale) }}</span>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="language-menu" align="end" :side-offset="6" :collision-padding="8">
        <DropdownMenuRadioGroup
          :model-value="activeLocale"
          @update:model-value="(next) => setLocale(next as Locale)"
        >
          <DropdownMenuRadioItem v-for="value in LOCALES" :key="value" :value="value" class="language-item">
            {{ localeSelfName(value) }}
            <DropdownMenuItemIndicator class="language-check">
              <Check :size="13" :stroke-width="2.4" />
            </DropdownMenuItemIndicator>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
/*
 * A quiet text button: the dialog footer is for secondary actions, so this reads as small
 * muted type with an icon instead of a boxed control.
 */
.language-trigger {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 0;
  border: 0; background: transparent; color: #a6a5b0;
  font: 10px var(--mono); letter-spacing: .06em; cursor: pointer;
}
.language-trigger:hover { color: #e9e7e4; }
.language-trigger-label { text-transform: uppercase; }
</style>
