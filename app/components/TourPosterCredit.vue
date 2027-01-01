<script setup lang="ts">
import { computed } from 'vue'
import type { HomepagePosterRecord } from '~~/shared/homepage-carousel.ts'

const props = defineProps<{ poster: Pick<HomepagePosterRecord, 'artistCredit' | 'artistSocialUrl'> }>()

/** Accept only an explicitly registered web profile for the selected artwork. */
const profile = computed(() => {
  const url = props.poster.artistSocialUrl?.trim()
  return url && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null
})
</script>

<template>
  <p v-if="poster.artistCredit?.trim()" class="mt-2 text-center text-xs text-muted">
    © <a
      v-if="profile"
      :href="profile"
      target="_blank"
      rel="noopener noreferrer"
      class="underline underline-offset-2 hover:text-primary"
    >{{ poster.artistCredit }}</a><template v-else>{{ poster.artistCredit }}</template>
  </p>
</template>
