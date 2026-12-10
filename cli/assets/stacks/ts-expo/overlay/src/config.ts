// A device cannot reach "localhost" on your computer: see .env.example.
export const apiUrl = (value: string | undefined): string => (value || 'http://localhost:3001').replace(/\/+$/, '');

// Expo only inlines this exact property access into the bundle.
export const API_URL = apiUrl(process.env.EXPO_PUBLIC_API_URL);
