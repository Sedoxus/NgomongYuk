import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Env } from './config/env.schema';
import { ConfigService } from '@nestjs/config';
import { configureApp } from './bootstrap/configure-app';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService<Env, true>);
  const port = config.get('PORT', { infer: true }) ?? config.get('API_PORT', { infer: true });
  configureApp(app, { WEB_ORIGIN: config.get('WEB_ORIGIN', { infer: true }) });
  const swaggerConfig = new DocumentBuilder().setTitle('NgomongYuk API').setDescription('NgomongYuk backend API').setVersion("0.1.0").build()
  const document = SwaggerModule.createDocument(app, swaggerConfig)
  SwaggerModule.setup('docs', app, document, {useGlobalPrefix: true})
  await app.listen(Number(port), '0.0.0.0');
}
// `void` menandai secara eksplisit bahwa kita sengaja tidak menunggu promise
// bootstrap di top-level (tidak ada yang bisa menangani hasilnya di sini).
void bootstrap();
