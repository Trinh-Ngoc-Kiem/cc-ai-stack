<script setup lang="ts">
import { QueryClient, useMutation, useQuery } from '@tanstack/vue-query';
import { onMounted, onUnmounted, ref } from 'vue';
import { createItem, listItems } from './api';

// Passed to the hooks directly, so the panel needs no plugin and works in any app and in tests.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
onMounted(() => queryClient.mount());
onUnmounted(() => queryClient.unmount());

const title = ref('');
// Set at once, before the button is disabled by the next render: too late for a double click.
let sending = false;
const { data, isPending, isError } = useQuery({ queryKey: ['items'], queryFn: listItems }, queryClient);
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
      <input id="title" v-model="title" maxlength="200" />{{ ' ' }}
      <button type="submit" :disabled="isAdding">Add</button>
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
