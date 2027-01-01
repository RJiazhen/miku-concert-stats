// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import TourPosterCredit from '../app/components/TourPosterCredit.vue'

it('switches the artist and profile together without linking the poster source', async () => {
  const artistSocialUrl = 'https://social.example/artist'
  const wrapper = mount(TourPosterCredit, {
    props: { poster: { artistCredit: 'A', artistSocialUrl } },
  })
  expect(wrapper.text()).toBe('© A')
  expect(wrapper.get('a').text()).toBe('A')
  expect(wrapper.get('a').attributes('href')).toBe(artistSocialUrl)
  const next = { artistCredit: 'B', sourcePage: 'https://social.example/organizer' }
  await wrapper.setProps({ poster: next })
  expect(wrapper.text()).toBe('© B')
  expect(wrapper.find('a').exists()).toBe(false)
  await wrapper.setProps({ poster: { artistCredit: null, artistSocialUrl } })
  expect(wrapper.text()).toBe('')
  wrapper.unmount()
})
