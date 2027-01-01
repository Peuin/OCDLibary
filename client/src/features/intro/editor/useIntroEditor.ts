import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import * as shared from '@bookorbit/types'
import { clone, keys, type IntroSectionKey as Key, type IntroSnapshot, type Sections } from './model'
import { ApiError, read, write } from './editorApi'
import { t } from './editorLocale'
import { firstError } from './validation'

export function useIntroEditor() {
  const root = ref<HTMLElement>()
  const active = ref<Key>('history')
  const baseline = shallowRef<IntroSnapshot>()
  const draft = ref<Sections>()
  // SCRUM-130 adds the canonical defaults to the shared package.
  let originals = Reflect.get(shared, 'INTRO_DEFAULT_SECTIONS') as Sections | undefined
  const busy = ref(false),
    uploads = ref(0),
    blocked = ref(''),
    error = ref(''),
    notice = ref('')
  const conflict = ref(false),
    latest = shallowRef<IntroSnapshot>(),
    pending = ref<Key[]>([])
  const dirty = computed(() => keys.filter((k) => JSON.stringify(draft.value?.[k]) !== JSON.stringify(baseline.value?.sections[k])))
  watch(
    draft,
    () => {
      if (!busy.value && !conflict.value) clear()
    },
    { deep: true, flush: 'sync' },
  )
  const locked = computed(() => busy.value || uploads.value > 0 || !!blocked.value)
  function fail(e: unknown) {
    if (e instanceof ApiError && [401, 403].includes(e.status)) blocked.value = e.message
    else error.value = e instanceof ApiError ? e.message : t('failed')
  }
  provide('introUploads', uploads)
  provide('introDeny', (e: ApiError) => {
    if ([401, 403].includes(e.status)) fail(e)
  })
  function copySection<K extends Key>(target: Sections, source: Sections, k: K) {
    target[k] = clone(source[k])
  }
  function install(snapshot: IntroSnapshot, keep: Key[] = []) {
    const next = clone(snapshot.sections)
    if (draft.value) for (const k of keep) Object.assign(next, { [k]: draft.value[k] })
    baseline.value = snapshot
    draft.value = next
  }
  async function load() {
    if (locked.value) return
    busy.value = true
    error.value = ''
    try {
      const snapshot = await read()
      if (!snapshot.revision) originals = snapshot.sections
      install(snapshot)
    } catch (e) {
      fail(e)
    } finally {
      busy.value = false
    }
  }
  function reset() {
    if (locked.value || !draft.value || conflict.value) return
    if (!originals) {
      error.value = t('missingDefaults')
      return
    }
    if (confirm(t('restore'))) {
      copySection(draft.value, originals, active.value)
      clear()
    }
  }
  async function compare() {
    error.value = ''
    try {
      latest.value = await read()
      pending.value = [...dirty.value]
      if (!pending.value.length) pending.value = [active.value]
      active.value = pending.value[0]!
    } catch (e) {
      fail(e)
    }
  }
  function resolve(keep: boolean) {
    if (!latest.value || !draft.value) return
    const key = active.value
    if (!keep) copySection(draft.value, latest.value.sections, key)
    pending.value = pending.value.filter((k) => k !== key)
    if (pending.value.length) {
      active.value = pending.value[0]!
      return
    }
    install(
      latest.value,
      dirty.value.filter((k) => JSON.stringify(draft.value?.[k]) !== JSON.stringify(latest.value?.sections[k])),
    )
    conflict.value = false
    latest.value = undefined
    clear()
  }
  function clear() {
    notice.value = ''
    error.value = ''
    root.value?.querySelectorAll('[aria-invalid]').forEach((node) => node.removeAttribute('aria-invalid'))
  }
  async function save(key?: Key) {
    if (locked.value || conflict.value || !draft.value || !baseline.value) return
    clear()
    for (const k of key ? [key] : keys) {
      const panel = root.value?.querySelector('#panel-' + k)
      const invalid = panel && firstError(panel)
      if (invalid) {
        active.value = k
        error.value = invalid.error
        await nextTick()
        invalid.field.focus()
        return
      }
    }
    busy.value = true
    try {
      const snapshot = await write({ revision: baseline.value.revision, sections: draft.value }, key)
      install(snapshot, key ? dirty.value.filter((k) => k !== key) : [])
      notice.value = t('saved')
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && (!e.code || e.code === 'INTRO_CONFLICT')) {
        conflict.value = true
        await compare()
      } else fail(e)
    } finally {
      busy.value = false
    }
  }
  function unload(e: BeforeUnloadEvent) {
    if (dirty.value.length || uploads.value || (busy.value && draft.value)) {
      e.preventDefault()
      e.returnValue = ''
    }
  }
  onBeforeRouteLeave(() => (!dirty.value.length && !uploads.value && !(busy.value && draft.value)) || confirm(t('leave')))
  onMounted(() => {
    window.addEventListener('beforeunload', unload)
    void load()
  })
  onBeforeUnmount(() => window.removeEventListener('beforeunload', unload))
  return { root, active, draft, blocked, busy, error, notice, dirty, locked, load, save, reset, conflict, latest, pending, compare, resolve }
}
