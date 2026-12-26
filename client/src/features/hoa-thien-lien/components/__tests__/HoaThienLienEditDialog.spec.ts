import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { HoaThienLienFolder, HoaThienLienImage } from '@bookorbit/types'
import HoaThienLienEditDialog from '../HoaThienLienEditDialog.vue'

let wrapper: VueWrapper
afterEach(() => wrapper.unmount())

const labels = () => Array.from(document.querySelectorAll('form label'), (label) => label.firstChild?.textContent?.trim())
const field = (name: string) => document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-testid="hoa-thien-lien-field-${name}"]`)!
const submit = () => document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))

async function open(folder: HoaThienLienFolder, image: Partial<HoaThienLienImage>) {
  wrapper = mount(HoaThienLienEditDialog, { props: { image: { id: 1, ...image } as HoaThienLienImage, folder, busy: false } })
  await flushPromises()
}

describe('HoaThienLienEditDialog', () => {
  it.each<HoaThienLienFolder>(['hoa-thien-lien', 'hinh-anh'])('asks for the same three texts in %s', async (folder) => {
    await open(folder, { title: 'A', description: 'Line 1\nLine 2', date: '13/12' })
    expect(labels()).toEqual(['Title', 'Date', 'Description'])
    expect(field('title').value).toBe('A')
    expect(field('date').value).toBe('13/12')
    expect(field('description').value).toBe('Line 1\nLine 2')
    submit()
    expect(wrapper.emitted('save')![0]![0]).toEqual({ title: 'A', description: 'Line 1\nLine 2', date: '13/12' })
  })

  it('keeps the date as free text and saves a blank date as not set', async () => {
    await open('hinh-anh', { title: '', description: '', date: null })
    expect(field('date').value).toBe('')
    field('date').value = '1542-1591'
    field('date').dispatchEvent(new Event('input'))
    await flushPromises()
    submit()
    field('date').value = '   '
    field('date').dispatchEvent(new Event('input'))
    await flushPromises()
    submit()
    expect(wrapper.emitted('save')!.map(([details]) => details)).toEqual([
      { title: '', description: '', date: '1542-1591' },
      { title: '', description: '', date: null },
    ])
  })
})
