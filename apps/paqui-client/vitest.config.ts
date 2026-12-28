import path from 'node:path';
import solidPlugin from 'vite-plugin-solid';
import { defineConfig } from 'vitest/config';
import { entityIconSetPlugin } from './src/modules/ui/icons/entity-icon-set.vite-plugin';

export default defineConfig({
  // Compiles the JSX of component tests (*.test.tsx)
  plugins: [solidPlugin(), entityIconSetPlugin()],
  test: {
    // Isolated: tests with a DOM and tests without one would share a process, and closing the DOM takes `URL` with it
    isolate: true,
    server: {
      deps: {
        // Node would load its server build next to the browser one when the tests run from the root of the repository
        inline: [/solid-js/],
      },
    },
    env: {
      TZ: 'UTC',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
