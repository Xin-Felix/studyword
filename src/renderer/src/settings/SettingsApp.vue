<script setup lang="ts">
import AccountSection from './AccountSection.vue'
import BehaviorSection from './BehaviorSection.vue'
import FloatSection from './FloatSection.vue'
import StatsSection from './StatsSection.vue'
import SyncSection from './SyncSection.vue'
import { useSettingsData } from './useSettingsData'

const { settings, auth, sync, stats, patch } = useSettingsData()
</script>

<template>
  <main class="page">
    <h1>StudyWord</h1>
    <AccountSection :auth="auth" />
    <SyncSection :auth="auth" :sync="sync" />
    <template v-if="settings">
      <FloatSection :settings="settings" @patch="patch" />
      <BehaviorSection :settings="settings" @patch="patch" />
    </template>
    <StatsSection :stats="stats" />
  </main>
</template>
