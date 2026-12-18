<script setup lang="ts">
import { computed, ref } from 'vue'
import AboutSection from './AboutSection.vue'
import AccountSection from './AccountSection.vue'
import AppearanceSection from './AppearanceSection.vue'
import BehaviorSection from './BehaviorSection.vue'
import FloatSection from './FloatSection.vue'
import LibrarySection from './LibrarySection.vue'
import StatsSection from './StatsSection.vue'
import SyncSection from './SyncSection.vue'
import TabBar from './TabBar.vue'
import WritebackSection from './WritebackSection.vue'
import { useLocal } from './useLocal'
import { useSettingsData } from './useSettingsData'
import { useUpdate } from './useUpdate'

const { settings, auth, sync, stats, writeback, patch, getStatsMonth } = useSettingsData()
const { update, check } = useUpdate()
const { library, lookup, catalog, importWords, removeBook, retryLookup, retryMissing, importBuiltinList } = useLocal()

/** 设置分成几页，每页不用往下滑就能看全；打开时停在第一页，登录入口在那里 */
const TABS = [
  { id: 'account', label: '账号与同步' },
  { id: 'library', label: '词库' },
  { id: 'study', label: '学习' },
  { id: 'look', label: '外观' },
  { id: 'behavior', label: '行为' },
  { id: 'stats', label: '统计' },
  { id: 'about', label: '关于' }
] as const
// 有新版本时，“关于”标签上亮一个小红点
const tabs = computed(() => TABS.map((t) => ({ ...t, dot: t.id === 'about' && update.value.state === 'available' })))
const tab = ref<string>(TABS[0].id)
</script>

<template>
  <main class="page">
    <header class="head">
      <h1>StudyWord</h1>
      <TabBar v-model="tab" :tabs="tabs" />
    </header>
    <!-- 用 v-show 而不是 v-if：切走再切回来，没写完的 token、没点完的确认面板都还在 -->
    <div class="panels">
      <div v-show="tab === 'account'" id="panel-account" class="panel-body" role="tabpanel" aria-labelledby="tab-account">
        <AccountSection :auth="auth" />
        <SyncSection :auth="auth" :sync="sync" />
        <WritebackSection v-if="settings" :settings="settings" :auth="auth" :status="writeback" @patch="patch" />
      </div>
      <div v-show="tab === 'library'" id="panel-library" class="panel-body" role="tabpanel" aria-labelledby="tab-library">
        <LibrarySection
          v-if="settings"
          :settings="settings"
          :library="library"
          :lookup="lookup"
          :catalog="catalog"
          :import-words="importWords"
          :remove-book="removeBook"
          :retry-lookup="retryLookup"
          :retry-missing="retryMissing"
          :import-builtin-list="importBuiltinList"
          @patch="patch"
        />
      </div>
      <div v-show="tab === 'study'" id="panel-study" class="panel-body" role="tabpanel" aria-labelledby="tab-study">
        <FloatSection v-if="settings" :settings="settings" @patch="patch" />
      </div>
      <div v-show="tab === 'look'" id="panel-look" class="panel-body" role="tabpanel" aria-labelledby="tab-look">
        <AppearanceSection v-if="settings" :settings="settings" @patch="patch" />
      </div>
      <div v-show="tab === 'behavior'" id="panel-behavior" class="panel-body" role="tabpanel" aria-labelledby="tab-behavior">
        <BehaviorSection v-if="settings" :settings="settings" @patch="patch" />
      </div>
      <div v-show="tab === 'stats'" id="panel-stats" class="panel-body" role="tabpanel" aria-labelledby="tab-stats">
        <StatsSection :stats="stats" :is-local="settings?.source === 'local'" :get-stats-month="getStatsMonth" />
      </div>
      <div v-show="tab === 'about'" id="panel-about" class="panel-body" role="tabpanel" aria-labelledby="tab-about">
        <AboutSection v-if="settings" :settings="settings" :update="update" @patch="patch" @check="check" />
      </div>
    </div>
  </main>
</template>
