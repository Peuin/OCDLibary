<script setup lang="ts">
import { Eye, Save } from '@lucide/vue'
import { computed, reactive, toRefs, onMounted } from 'vue'
import { loadFonts } from './preview'
import { keys } from './model'
import { t } from './editorLocale'
import { useIntroEditor } from './useIntroEditor'
import EditorTabs from './EditorTabs.vue'
import SectionPanel from './SectionPanel.vue'
import BannerForm from './BannerForm.vue'
import HistoryForm from './HistoryForm.vue'
import SpiritualityForm from './SpiritualityForm.vue'
import VietnamForm from './VietnamForm.vue'
import SaintsForm from './SaintsForm.vue'
import GalleryEditor from './GalleryEditor.vue'
import FlowerEditor from './FlowerEditor.vue'
import LinksForm from './LinksForm.vue'
import './editor.css'
const { root, active, draft, blocked, busy, error, notice, dirty, locked, load, save, reset, conflict, latest, pending, compare, resolve } =
  useIntroEditor()
// GalleryEditor owns the library preview. Forward edits to the draft without loading a second gallery.
const flowerDraft = computed(() => draft.value && reactive({ ...toRefs(draft.value.media), galleryEnabled: false }))
onMounted(loadFonts)
</script>
<template>
  <div ref="root" class="intro-editor">
    <header class="bar">
      <div>
        <nav>
          <RouterLink to="/">{{ t('home') }}</RouterLink> › <RouterLink to="/gioi-thieu">{{ t('intro') }}</RouterLink> › {{ t('edit') }}
        </nav>
        <h1>{{ t('heading') }}</h1>
      </div>
      <div class="actions">
        <a href="/gioi-thieu" target="_blank" rel="noopener noreferrer"><Eye />{{ t('view') }}</a>
        <button class="primary" :disabled="!draft || locked || conflict" @click="save()"><Save />{{ t('save') }}</button>
      </div>
    </header>
    <p v-if="blocked" role="alert">{{ blocked }}</p>
    <template v-else>
      <p v-if="error" role="alert">
        {{ error }} <button v-if="!draft" @click="load">{{ t('retry') }}</button>
      </p>
      <p role="status">{{ busy ? t('loading') : notice }}</p>
      <template v-if="draft">
        <EditorTabs v-model="active" :dirty="dirty" />
        <aside v-if="conflict" role="alert">
          <h2>{{ t('conflict') }}</h2>
          <button v-if="!latest" :disabled="busy" @click="compare">{{ t('retry') }}</button>
          <template v-else>
            <div class="actions">
              <button v-for="key in pending" :key="key" @click="active = key">{{ t(key) }}</button>
            </div>
            <div class="fields">
              <div>
                {{ t('mine') }}
                <pre>{{ JSON.stringify(draft[active], null, 2) }}</pre>
              </div>
              <div>
                {{ t('latest') }}
                <pre>{{ JSON.stringify(latest.sections[active], null, 2) }}</pre>
              </div>
            </div>
            <div v-if="pending.includes(active)" class="actions">
              <button @click="resolve(true)">{{ t('keep') }}</button><button @click="resolve(false)">{{ t('accept') }}</button>
            </div>
          </template>
        </aside>
        <fieldset :disabled="locked || conflict">
          <SectionPanel
            v-for="key in keys"
            v-show="active === key"
            :key="key"
            :section="key"
            :model-value="draft[key]"
            :locked="locked || conflict"
            @save="save(key)"
            @reset="reset"
          >
            <BannerForm v-if="key === 'banner'" v-model="draft.banner" />
            <HistoryForm v-else-if="key === 'history'" v-model="draft.history" />
            <SpiritualityForm v-else-if="key === 'spirituality'" v-model="draft.spirituality" />
            <VietnamForm v-else-if="key === 'vietnam'" v-model="draft.vietnam" />
            <SaintsForm v-else-if="key === 'saints'" v-model="draft.saints" />
            <template v-else-if="key === 'media'"
              ><GalleryEditor v-model="draft.media" :active="active === key" /><FlowerEditor v-if="flowerDraft" :model-value="flowerDraft"
            /></template>
            <LinksForm v-else v-model="draft.links" />
          </SectionPanel></fieldset></template
    ></template>
  </div>
</template>
