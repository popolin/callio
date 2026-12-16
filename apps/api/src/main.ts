import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { startupSettings } from './config.js';
import { AppModule } from './module.js';

async function main(): Promise<void> {
  const { port, extensionOrigin } = startupSettings();
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  if (extensionOrigin) {
    app.enableCors({
      origin: extensionOrigin,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
    });
  }
  try {
    await app.listen(port);
  } catch (error) {
    await app.close();
    throw error;
  }
}

void main().catch(() => {
  console.error('Callio API failed to start. Check configuration and database availability.');
  process.exitCode = 1;
});
