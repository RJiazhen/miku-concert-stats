// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import InstrumentalCheckbox from '../app/components/InstrumentalCheckbox.vue'

vi.mock('~/composables/useLocale.ts', () => ({
  /** Keep the translated label and description distinct in the test DOM. */
  useLocale: () => ({ t: (key: string) => key }),
}))

it('opens the hint on nested focus without adding a tab stop or intercepting label clicks', async () => {
  const wrapper = mount(InstrumentalCheckbox, {
    attachTo: document.body,
    props: { modelValue: true },
    global: {
      stubs: {
        UTooltip: {
          props: ['open', 'text'],
          template: '<div><slot /><span v-if="open" role="tooltip">{{ text }}</span></div>',
        },
        UCheckbox: {
          props: ['label', 'modelValue'],
          inheritAttrs: false,
          template: `<label><input v-bind="$attrs" type="checkbox" :checked="modelValue"
            @change="$emit('update:modelValue', $event.target.checked)" />{{ label }}</label>`,
        },
      },
    },
  })
  try {
    const input = wrapper.get('input')
    expect(wrapper.find('[tabindex]').exists()).toBe(false)
    await input.trigger('focusin')
    const hint = wrapper.get('[role="tooltip"]').text()
    expect(wrapper.get('#' + input.attributes('aria-describedby')).text()).toBe(hint)
    await wrapper.get('label').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    await input.trigger('focusout')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
