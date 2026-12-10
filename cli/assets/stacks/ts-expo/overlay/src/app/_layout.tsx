// First, so errors raised while the rest loads are reported.
import '../observability';
import { Stack } from 'expo-router';

export default function Layout() {
  return <Stack screenOptions={{ title: '__PROJECT_NAME__' }} />;
}
