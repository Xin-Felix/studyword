<script setup lang="ts">
import AccountSection from './AccountSection.vue'
import AppearanceSection from './AppearanceSection.vue'
import BehaviorSection from './BehaviorSection.vue'
import FloatSection from './FloatSection.vue'
import StatsSection from './StatsSection.vue'
import SyncSection from './SyncSection.vue'
import WritebackSection from './WritebackSection.vue'
import { useSettingsData } from './useSettingsData'

const { settings, auth, sync, stats, writeback, patch } = useSettingsData()
</script>

<template>
  <main class="page">
    <h1>StudyWord</h1>
    <AccountSection :auth="auth" />
    <SyncSection :auth="auth" :sync="sync" />
    <template v-if="settings">
      <WritebackSection :settings="settings" :auth="auth" :status="writeback" @patch="patch" />
      <FloatSection :settings="settings" @patch="patch" />
      <AppearanceSection :settings="settings" @patch="patch" />
      <BehaviorSection :settings="settings" @patch="patch" />
    </template>
    <StatsSection :stats="stats" />
  </main>
</template>
