<script setup lang="ts">
import { ref } from 'vue'
import AccountSection from './AccountSection.vue'
import AppearanceSection from './AppearanceSection.vue'
import BehaviorSection from './BehaviorSection.vue'
import FloatSection from './FloatSection.vue'
import StatsSection from './StatsSection.vue'
import SyncSection from './SyncSection.vue'
import TabBar from './TabBar.vue'
import WritebackSection from './WritebackSection.vue'
import { useSettingsData } from './useSettingsData'

const { settings, auth, sync, stats, writeback, patch } = useSettingsData()

/** 设置分成几页，每页不用往下滑就能看全；打开时停在第一页，登录入口在那里 */
const TABS = [
  { id: 'account', label: '账号与同步' },
  { id: 'study', label: '学习' },
  { id: 'look', label: '外观' },
  { id: 'behavior', label: '行为' },
  { id: 'stats', label: '统计' }
] as const
const tab = ref<string>(TABS[0].id)
</script>

<template>
  <main class="page">
    <header class="head">
      <h1>StudyWord</h1>
      <TabBar v-model="tab" :tabs="TABS" />
    </header>
    <!-- 用 v-show 而不是 v-if：切走再切回来，没写完的 token、没点完的确认面板都还在 -->
    <div class="panels">
      <div v-show="tab === 'account'" id="panel-account" class="panel-body" role="tabpanel" aria-labelledby="tab-account">
        <AccountSection :auth="auth" />
        <SyncSection :auth="auth" :sync="sync" />
        <WritebackSection v-if="settings" :settings="settings" :auth="auth" :status="writeback" @patch="patch" />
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
        <StatsSection :stats="stats" />
      </div>
    </div>
  </main>
</template>
