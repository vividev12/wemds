import path from 'node:path';
import express from 'express';
import { app } from './api.ts';

const PORT = Number(process.env.PORT) || 3000;

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.use((_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => console.log(`Servidor em http://localhost:${PORT}`));
