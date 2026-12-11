import { observeServer } from '../../src/server-observability';

export default defineNitroPlugin((nitroApp) => {
  observeServer(nitroApp);
});
