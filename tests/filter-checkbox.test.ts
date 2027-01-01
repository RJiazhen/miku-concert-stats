// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import FilterCheckbox from '../app/components/FilterCheckbox.vue'

it.each([
  ['组曲', '是否将组曲中的单曲计入排行'],
  ['线上/VR', '是否包含网络直播、线上演出及 VR 演出'],
])('shows the %s hint on nested focus and allows label clicks', async (label, hint) => {
  const wrapper = mount(FilterCheckbox, {
    attachTo: document.body,
    props: { modelValue: true, label, hint },
    global: {
      stubs: {
        UTooltip: {
          props: ['open', 'text'],
          template: '<div @pointermove="$emit(\'update:open\', true)" @pointerleave="$emit(\'update:open\', false)"><slot /><span v-if="open" role="tooltip">{{ text }}</span></div>',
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
    for (const target of [input, wrapper.get('label')]) {
      await target.trigger('pointermove')
      expect(wrapper.get('[role="tooltip"]').text()).toBe(hint)
      await wrapper.get('div').trigger('pointerleave')
      expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
    }
    await input.trigger('focusin')
    expect(wrapper.get('label').text()).toBe(label)
    expect(wrapper.get('[role="tooltip"]').text()).toBe(hint)
    expect(wrapper.get('#' + input.attributes('aria-describedby')).text()).toBe(hint)
    await wrapper.get('label').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    await input.trigger('focusout')
    expect(wrapper.find('[role="tooltip"]').exists()).toBe(false)
  } finally {
    wrapper.unmount()
  }
})
