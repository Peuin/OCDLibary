import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import NoteDialog from '../NoteDialog.vue'

const mounted: VueWrapper[] = []

function mountDialog(props: { modelValue: string; saving?: boolean; saveFailed?: boolean }) {
  const wrapper = mount(NoteDialog, {
    props: { selectedText: 'Selected quote', ...props },
    attachTo: document.body,
    global: { stubs: { teleport: true } },
  })
  mounted.push(wrapper)
  return wrapper
}

/** Mounts the dialog behind a v-model parent, the way both readers use it. */
function mountWithParent(initial: string) {
  const note = ref(initial)
  const onCancel = vi.fn<() => void>()
  const onSave = vi.fn<(value: string) => void>()
  const Parent = defineComponent({
    setup() {
      return () =>
        h(NoteDialog, {
          selectedText: 'Selected quote',
          modelValue: note.value,
          'onUpdate:modelValue': (value: string) => {
            note.value = value
          },
          onCancel,
          onSave,
        })
    },
  })
  const wrapper = mount(Parent, { attachTo: document.body, global: { stubs: { teleport: true } } })
  mounted.push(wrapper)
  return { wrapper, note, onCancel, onSave }
}

function pressEscape() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  document.body.dispatchEvent(event)
  return event
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
})

describe('NoteDialog', () => {
  it('emits note updates, save, and cancel actions', async () => {
    const wrapper = mountDialog({ modelValue: 'initial note' })

    await wrapper.get('textarea').setValue('updated note')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['updated note'])

    const buttons = wrapper.findAll('button')
    await buttons[0]!.trigger('click')
    await buttons[1]!.trigger('click')

    expect(wrapper.emitted('cancel')?.length).toBe(1)
    expect(wrapper.emitted('save')?.[0]).toEqual(['initial note'])
  })

  it('emits cancel when backdrop is clicked and nothing changed', async () => {
    const wrapper = mountDialog({ modelValue: '' })

    await wrapper.get('.fixed.inset-0').trigger('click')
    expect(wrapper.emitted('cancel')?.length).toBe(1)
  })

  it('renders a wide, resizable eight-row textarea inside a viewport-bounded scrolling dialog', () => {
    const wrapper = mountDialog({ modelValue: '' })
    const textarea = wrapper.get('textarea')
    const dialog = wrapper.get('[role="dialog"]')

    expect(textarea.attributes('rows')).toBe('8')
    expect(textarea.classes()).toContain('resize-y')
    expect(textarea.classes()).not.toContain('resize-none')
    expect(dialog.classes()).toEqual(expect.arrayContaining(['max-w-lg', 'max-h-[calc(100dvh-2rem)]']))
    expect(wrapper.get('[data-testid="note-dialog-body"]').classes()).toContain('overflow-y-auto')
    expect(dialog.attributes('aria-modal')).toBe('true')
  })

  it.each([
    ['backdrop', async (wrapper: VueWrapper) => wrapper.get('.fixed.inset-0').trigger('click')],
    ['cancel button', async (wrapper: VueWrapper) => wrapper.findAll('button')[0]!.trigger('click')],
    ['Escape', async () => pressEscape()],
  ])('asks before discarding edited text via %s and keeps writing by default', async (_label, close) => {
    const { wrapper, note, onCancel } = mountWithParent('Ghi chú cũ')
    await wrapper.get('textarea').setValue('Ghi chú cũ\nDòng mới có dấu: ảnh, ưu, đọc')

    await close(wrapper)
    await nextTick()

    expect(onCancel).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="note-discard-confirm"]').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="note-keep-writing"]').element)

    await wrapper.get('[data-testid="note-keep-writing"]').trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="note-discard-confirm"]').exists()).toBe(false)
    expect(note.value).toBe('Ghi chú cũ\nDòng mới có dấu: ảnh, ưu, đọc')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe(note.value)
    expect(document.activeElement).toBe(wrapper.get('textarea').element)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('emits cancel only after the reader confirms the discard', async () => {
    const { wrapper, onCancel } = mountWithParent('')
    await wrapper.get('textarea').setValue('draft')

    pressEscape()
    await nextTick()
    await wrapper.get('[data-testid="note-discard"]').trigger('click')

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('treats Escape on the confirmation as keep writing', async () => {
    const { wrapper, onCancel } = mountWithParent('')
    await wrapper.get('textarea').setValue('draft')

    pressEscape()
    await nextTick()
    pressEscape()
    await nextTick()

    expect(wrapper.find('[data-testid="note-discard-confirm"]').exists()).toBe(false)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('compares the note verbatim, so a trailing newline counts as a change', async () => {
    const { wrapper, onCancel } = mountWithParent('line')
    await wrapper.get('textarea').setValue('line\n')

    await wrapper.get('.fixed.inset-0').trigger('click')
    expect(onCancel).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="note-discard-confirm"]').exists()).toBe(true)
  })

  it('closes without asking when the text is restored to its original value', async () => {
    const { wrapper, onCancel } = mountWithParent('original')
    await wrapper.get('textarea').setValue('changed')
    await wrapper.get('textarea').setValue('original')

    await wrapper.get('.fixed.inset-0').trigger('click')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('stops Escape from reaching reader shortcuts on window', () => {
    const readerHandler = vi.fn<(event: KeyboardEvent) => void>()
    window.addEventListener('keydown', readerHandler)
    try {
      const wrapper = mountDialog({ modelValue: '' })
      const event = pressEscape()

      expect(readerHandler).not.toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(true)
      expect(wrapper.emitted('cancel')?.length).toBe(1)
    } finally {
      window.removeEventListener('keydown', readerHandler)
    }
  })

  it('removes its Escape listener when it closes', () => {
    const readerHandler = vi.fn<(event: KeyboardEvent) => void>()
    window.addEventListener('keydown', readerHandler)
    try {
      mountDialog({ modelValue: '' })
      mounted.pop()!.unmount()
      pressEscape()
      expect(readerHandler).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener('keydown', readerHandler)
    }
  })

  it('locks closing and repeated saves while saving', async () => {
    const wrapper = mountDialog({ modelValue: 'changed', saving: true })

    await wrapper.get('.fixed.inset-0').trigger('click')
    pressEscape()
    await wrapper.findAll('button')[1]!.trigger('click')

    expect(wrapper.emitted('cancel')).toBeUndefined()
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(wrapper.find('[data-testid="note-discard-confirm"]').exists()).toBe(false)
    expect(wrapper.get('textarea').attributes('readonly')).toBeDefined()
    expect(wrapper.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('keeps the text and shows an error after a failed save, then allows a retry', async () => {
    const wrapper = mountDialog({ modelValue: 'multi\nline note', saving: true })
    await wrapper.setProps({ saving: false, saveFailed: true })

    expect(wrapper.get('[data-testid="note-save-failed"]').attributes('role')).toBe('alert')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('multi\nline note')

    await wrapper.findAll('button')[1]!.trigger('click')
    expect(wrapper.emitted('save')?.[0]).toEqual(['multi\nline note'])
  })

  it('does not write drafts to browser storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    try {
      const { wrapper } = mountWithParent('')
      await wrapper.get('textarea').setValue('draft that must stay in memory only')
      await wrapper.get('.fixed.inset-0').trigger('click')
      expect(setItem).not.toHaveBeenCalled()
    } finally {
      setItem.mockRestore()
    }
  })
})
