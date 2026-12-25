import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { HoaThienLienFolder, HoaThienLienImage } from '@bookorbit/types'
import HoaThienLienEditDialog from '../HoaThienLienEditDialog.vue'

let wrapper: VueWrapper
afterEach(() => wrapper.unmount())

describe('HoaThienLienEditDialog', () => {
  it.each<[HoaThienLienFolder, string[], string]>([
    ['hoa-thien-lien', ['Name', 'Quote', 'Quote heading', 'Source'], 'years'],
    ['hinh-anh', ['Name', 'Years', 'Feast day', 'Short biography'], 'quote'],
  ])('asks only for the texts %s shows and keeps the others', async (folder, labels, hidden) => {
    const image = { id: 1, name: 'A', years: 'kept', quote: 'kept' } as HoaThienLienImage
    wrapper = mount(HoaThienLienEditDialog, { props: { image, folder, busy: false } })
    await flushPromises()
    expect(Array.from(document.querySelectorAll('form label'), (label) => label.textContent?.trim())).toEqual(labels)
    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(wrapper.emitted('save')![0]![0]).toMatchObject({ name: 'A', [hidden]: 'kept' })
  })
})
