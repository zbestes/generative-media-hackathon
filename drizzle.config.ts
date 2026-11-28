import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` şemadaki değişikliklerden ./drizzle altına SQL migration üretir.
// Migration'lar sunucu açılışında otomatik uygulanır (src/server/db/client.ts).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/server/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: `${process.env.DATA_DIR ?? './data'}/feast-lens.db`,
  },
});
