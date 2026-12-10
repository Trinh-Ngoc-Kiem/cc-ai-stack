<script setup lang="ts">
import { QueryClient, useMutation, useQuery } from '@tanstack/vue-query';
import { onMounted, onUnmounted, ref } from 'vue';
import { createItem, listItems } from './api';

// Passed to the hooks directly, so the panel needs no plugin and works in any app and in tests.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
// A server-rendered page is visible before it works: typing or submitting then would be lost.
const ready = ref(false);
onMounted(() => {
  queryClient.mount();
  ready.value = true;
});
onUnmounted(() => queryClient.unmount());

const title = ref('');
// Set at once, before the button is disabled by the next render: too late for a double click.
let sending = false;
// Not on the server either, where the relative URL of the API cannot be fetched.
const { data, isPending, isError } = useQuery({ queryKey: ['items'], queryFn: listItems, enabled: ready }, queryClient);
const add = useMutation(
  {
    mutationFn: createItem,
    onSettled: () => {
      sending = false;
    },
    onSuccess: () => {
      title.value = '';
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  },
  queryClient,
);
const { isPending: isAdding, isError: addFailed } = add;

function submit() {
  const value = title.value.trim();
  if (!value || sending) return;
  sending = true;
  add.mutate(value);
}
</script>

<template>
  <section>
    <form @submit.prevent="submit">
      <label for="title">New item</label>{{ ' ' }}
      <input id="title" v-model="title" maxlength="200" :disabled="!ready" />{{ ' ' }}
      <button type="submit" :disabled="!ready || isAdding">Add</button>
    </form>
    <p v-if="addFailed" role="alert">Could not add the item.</p>
    <p v-if="isPending">Loading…</p>
    <p v-if="isError" role="alert">Could not reach the API.</p>
    <p v-if="data && data.length === 0">No items yet.</p>
    <ul>
      <li v-for="item in data" :key="item.id" style="overflow-wrap: anywhere">{{ item.title }}</li>
    </ul>
  </section>
</template>
