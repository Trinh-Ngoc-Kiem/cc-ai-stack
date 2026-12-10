<script setup lang="ts">
import ItemsPanel from '../src/items/ItemsPanel.vue';

useHead({ title: '__PROJECT_NAME__', htmlAttrs: { lang: 'en' } });
</script>

<template>
  <main>
    <h1>__PROJECT_NAME__</h1>
    <ItemsPanel />
  </main>
</template>
