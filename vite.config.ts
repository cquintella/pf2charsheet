import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiApplication {
  handle(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void>;
  close(): void;
}
interface ApiModule {
  createApiApplication(options: { dbPath: string; userDbPath: string; distDir: string; iconsDir: string; dataDir: string }): Promise<ApiApplication>;
}

class ApplicationApiPlugin {
  plugin(): Plugin {
    return {
      name: 'pf2e-application-api',
      async configureServer(server) {
        const require = createRequire(import.meta.url);
        const api = require('./electron/apiServer.cjs') as ApiModule;
        const dbPath = process.env.SQLITE_DB_PATH || path.resolve(import.meta.dirname, 'pf2e.db');
        const application = await api.createApiApplication({
          dbPath,
          userDbPath: process.env.USER_DB_PATH || path.join(path.dirname(dbPath), 'user.db'),
          distDir: path.resolve(import.meta.dirname, 'public'),
          iconsDir: path.resolve(import.meta.dirname, 'public/assets/icons/spells'),
          dataDir: path.join(path.dirname(dbPath), '.local-data'),
        });
        server.httpServer?.once('close', () => application.close());
        server.middlewares.use((req, res, next) => {
          void application.handle(req, res, next).catch(next);
        });
      },
    };
  }
}

export default defineConfig({
  plugins: [react(), new ApplicationApiPlugin().plugin()],
  base: './',
  server: { port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
