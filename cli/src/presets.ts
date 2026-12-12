import { parse } from 'yaml';
import { readAsset } from './assets-dir';
import type { Lang } from './catalog/catalog';
import { parseManifest, type Manifest } from './manifest/schema';

export const PRESETS = ['nest-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg', 'fastapi-next-pg', 'spring-next-pg', 'gin-next-pg', 'nest-next-expo-pg', 'nest-next-aws'] as const;

export function loadPreset(preset: string, values: { name: string; lang: Lang }): Manifest {
  if (!(PRESETS as readonly string[]).includes(preset)) {
    throw new Error(`Unknown preset "${preset}". Available: ${PRESETS.join(', ')}`);
  }
  const data = parse(readAsset(`presets/${preset}.yaml`)) as Manifest;
  const result = parseManifest({ ...data, name: values.name, ai: { ...data.ai, lang: values.lang } });
  if (!result.ok) throw new Error(`Invalid preset ${preset}: ${result.errors.join('; ')}`);
  return result.manifest;
}
