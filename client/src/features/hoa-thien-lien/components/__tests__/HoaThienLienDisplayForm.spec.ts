import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import HoaThienLienDisplayForm from '../HoaThienLienDisplayForm.vue'

const api = vi.hoisted(() => vi.fn<(input: string, init?: RequestInit) => Promise<Response>>())
vi.mock('@/lib/api', () => ({ api }))

describe('HoaThienLienDisplayForm', () => {
  beforeEach(() => {
    api.mockReset().mockImplementation(async (_url, init) => {
      const saved = init?.body ?? JSON.stringify({ effect: 'fade', intervalSeconds: 10 })
      return new Response(saved as string)
    })
  })

  it('saves the chosen interval and effect', async () => {
    const wrapper = mount(HoaThienLienDisplayForm, { global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    const [interval, effect] = wrapper.findAll('select')
    await interval!.setValue(30)
    await effect!.setValue('zoom')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const [, init] = api.mock.calls.at(-1)!
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(init?.body as string)).toEqual({ effect: 'zoom', intervalSeconds: 30 })
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })
})
