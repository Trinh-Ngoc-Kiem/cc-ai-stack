import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { createItem, listItems } from './api';

function Items() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  // isPending only updates on the next render, too late for a double tap.
  const sending = useRef(false);
  const items = useQuery({ queryKey: ['items'], queryFn: listItems });
  const add = useMutation({
    mutationFn: createItem,
    onSettled: () => {
      sending.current = false;
    },
    onSuccess: () => {
      setTitle('');
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  });

  const submit = () => {
    if (!title.trim() || sending.current) return;
    sending.current = true;
    add.mutate(title.trim());
  };

  return (
    <View style={styles.screen}>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="New item"
          placeholder="New item"
          value={title}
          maxLength={200}
          onChangeText={setTitle}
          onSubmitEditing={submit}
          style={styles.input}
        />
        <Pressable accessibilityRole="button" disabled={add.isPending} onPress={submit} style={styles.button}>
          <Text style={styles.buttonText}>Add</Text>
        </Pressable>
      </View>
      {add.isError && <Text role="alert">Could not add the item.</Text>}
      {items.isPending && <Text>Loading…</Text>}
      {items.isError && <Text role="alert">Could not reach the API.</Text>}
      {items.data && items.data.length === 0 && <Text>No items yet.</Text>}
      <FlatList data={items.data} keyExtractor={(item) => String(item.id)} renderItem={({ item }) => <Text style={styles.item}>{item.title}</Text>} />
    </View>
  );
}

export function ItemsScreen() {
  // The client lives as long as the screen, so cached data needs no expiry timer (which would also keep Jest running).
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, gcTime: Infinity }, mutations: { gcTime: Infinity } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Items />
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 8, backgroundColor: '#fff' },
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: '#999', borderRadius: 6, padding: 10 },
  button: { justifyContent: 'center', paddingHorizontal: 16, borderRadius: 6, backgroundColor: '#208AEF' },
  buttonText: { color: '#fff', fontWeight: '600' },
  item: { paddingVertical: 8 },
});
