import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';

/** Lokale Entwicklung: .env im Repository-Wurzelverzeichnis laden. Bereits gesetzte Variablen bleiben unveraendert. */
function loadLocalEnvFile() {
  const file = resolve(__dirname, '../../../.env'); // apps/api/dist -> Repository-Wurzel
  if (existsSync(file)) process.loadEnvFile(file);
}

async function bootstrap() {
  loadLocalEnvFile();
  const env = loadEnv(); // bricht beim Start ab, wenn die Konfiguration unvollstaendig ist
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  // Importe senden bis zu einigen tausend Zeilen als JSON; das Standardlimit (100 kB) waere zu klein.
  app.useBodyParser('json', { limit: '5mb' });
  app.useBodyParser('urlencoded', { limit: '5mb', extended: true });
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();
