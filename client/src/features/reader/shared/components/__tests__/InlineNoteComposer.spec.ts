import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import InlineNoteComposer from '../InlineNoteComposer.vue'

const mounted: VueWrapper[] = []

afterEach(() => {
  while (mounted.length) mounted.pop()?.unmount()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function mountComposer(props: { modelValue?: string; saving?: boolean; saveFailed?: boolean } = {}) {
  const wrapper = mount(InlineNoteComposer, {
    props: { modelValue: '', placement: 'fixed', position: { x: 400, y: 300 }, showBelow: true, ...props },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}

/** Mounts the composer behind a v-model parent, the way both readers use it. */
function mountWithParent(initial = '') {
  const note = ref(initial)
  const onCommit = vi.fn<(reason: string) => void>()
  const Parent = defineComponent({
    setup() {
      return () =>
        h(InlineNoteComposer, {
          modelValue: note.value,
          placement: 'absolute',
          position: { x: 10, y: 20 },
          'onUpdate:modelValue': (value: string) => {
            note.value = value
          },
          onCommit,
        })
    },
  })
  const wrapper = mount(Parent, { attachTo: document.body })
  mounted.push(wrapper)
  return { wrapper, note, onCommit }
}

describe('InlineNoteComposer', () => {
  it('shows a one-line note input with a send button and the right-click hint', () => {
    const wrapper = mountComposer()
    const input = wrapper.get('[data-testid="inline-note-input"]')
    expect(input.attributes('rows')).toBe('1')
    expect(input.attributes('placeholder')).toBe('Add a note…')
    expect(wrapper.get('[data-testid="inline-note-send"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="inline-note-hint"]').text()).toContain('Right-click')
  })

  it('focuses the input so the reader can type right after selecting', async () => {
    const wrapper = mountComposer()
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="inline-note-input"]').element)
  })

  it('keeps multi-line Vietnamese text through v-model and saves it with Enter', async () => {
    const { wrapper, note, onCommit } = mountWithParent()
    const input = wrapper.get('[data-testid="inline-note-input"]')
    await input.setValue('Dòng một\nDòng hai')
    expect(note.value).toBe('Dòng một\nDòng hai')

    await input.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(onCommit).not.toHaveBeenCalled()

    await input.trigger('keydown', { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledWith('submit')
  })

  it('does not save while an IME is still composing the word', async () => {
    const { wrapper, onCommit } = mountWithParent('Tiếng Việt')
    await wrapper.get('[data-testid="inline-note-input"]').trigger('keydown', { key: 'Enter', isComposing: true })
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('saves with the send button only when there is text', async () => {
    const empty = mountComposer({ modelValue: '   ' })
    await empty.get('[data-testid="inline-note-send"]').trigger('click')
    expect(empty.emitted('commit')).toBeUndefined()

    const filled = mountComposer({ modelValue: 'note' })
    await filled.get('[data-testid="inline-note-send"]').trigger('click')
    expect(filled.emitted('commit')).toEqual([['submit']])
  })

  it('asks the reader to close on Escape and keeps keys away from the reader shortcuts', async () => {
    const windowKeydown = vi.fn<(event: KeyboardEvent) => void>()
    window.addEventListener('keydown', windowKeydown)
    const wrapper = mountComposer({ modelValue: 'x' })
    const input = wrapper.get('[data-testid="inline-note-input"]')

    await input.trigger('keydown', { key: 'ArrowRight' })
    await input.trigger('keydown', { key: 'Escape' })

    expect(windowKeydown).not.toHaveBeenCalled()
    expect(wrapper.emitted('commit')).toEqual([['escape']])
    window.removeEventListener('keydown', windowKeydown)
  })

  it('saves when the pointer goes down outside, but not inside or on the right-click menu', async () => {
    const wrapper = mountComposer({ modelValue: 'draft' })
    const menu = document.createElement('div')
    menu.setAttribute('data-reader-selection-menu', '')
    const menuButton = document.createElement('button')
    menu.append(menuButton)
    const outside = document.createElement('div')
    document.body.append(menu, outside)

    wrapper.get('[data-testid="inline-note-input"]').element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    menuButton.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 2 }))
    expect(wrapper.emitted('commit')).toBeUndefined()

    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(wrapper.emitted('commit')).toEqual([['outside']])
  })

  it('stops listening for outside clicks once closed', () => {
    const wrapper = mountComposer({ modelValue: 'draft' })
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    wrapper.unmount()
    mounted.pop()
    expect(removeSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function), true)
  })

  it('locks the note while saving', async () => {
    const wrapper = mountComposer({ modelValue: 'draft', saving: true })
    const input = wrapper.get('[data-testid="inline-note-input"]')
    expect(input.attributes('readonly')).toBeDefined()
    expect(wrapper.get('[data-testid="inline-note-send"]').attributes('disabled')).toBeDefined()

    await input.trigger('keydown', { key: 'Enter' })
    await input.trigger('keydown', { key: 'Escape' })
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    expect(wrapper.emitted('commit')).toBeUndefined()
  })

  it('shows the save error in place of the hint and keeps the text', () => {
    const wrapper = mountComposer({ modelValue: 'giữ chữ', saveFailed: true })
    expect(wrapper.get('[data-testid="inline-note-save-failed"]').attributes('role')).toBe('alert')
    expect(wrapper.find('[data-testid="inline-note-hint"]').exists()).toBe(false)
    expect((wrapper.get('[data-testid="inline-note-input"]').element as HTMLTextAreaElement).value).toBe('giữ chữ')
  })

  it('copies the selected book text with the copy shortcut while the note is empty', async () => {
    const wrapper = mountComposer()
    await wrapper.get('[data-testid="inline-note-input"]').trigger('keydown', { key: 'c', metaKey: true })
    expect(wrapper.emitted('copySelection')).toHaveLength(1)

    const typed = mountComposer({ modelValue: 'own text' })
    await typed.get('[data-testid="inline-note-input"]').trigger('keydown', { key: 'c', ctrlKey: true })
    expect(typed.emitted('copySelection')).toBeUndefined()
  })

  it('never writes drafts to device storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { wrapper } = mountWithParent()
    await wrapper.get('[data-testid="inline-note-input"]').setValue('draft')
    expect(setItem).not.toHaveBeenCalled()
  })
})
