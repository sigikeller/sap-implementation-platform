import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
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
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableShutdownHooks();
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();
