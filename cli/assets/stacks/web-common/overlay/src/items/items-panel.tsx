'use client';

import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createItem, listItems } from './api';

function Items() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const items = useQuery({ queryKey: ['items'], queryFn: listItems });
  const add = useMutation({
    mutationFn: createItem,
    onSuccess: () => {
      setTitle('');
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  });

  return (
    <section>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim()) add.mutate(title.trim());
        }}
      >
        <label htmlFor="title">New item</label>{' '}
        <input id="title" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />{' '}
        <button type="submit" disabled={add.isPending}>
          Add
        </button>
      </form>
      {add.isError && <p role="alert">Could not add the item.</p>}
      {items.isPending && <p>Loading…</p>}
      {items.isError && <p role="alert">Could not reach the API.</p>}
      {items.data && items.data.length === 0 && <p>No items yet.</p>}
      <ul>
        {items.data?.map((item) => (
          <li key={item.id} style={{ overflowWrap: 'anywhere' }}>
            {item.title}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ItemsPanel() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <Items />
    </QueryClientProvider>
  );
}
