import { Module } from '@nestjs/common';
import { NewsController, PublicNewsController } from './news.controllers';
import { NewsService } from './news.service';
import { RevalidateClient } from './revalidate.client';

/** Website news (BE-8.1). */
@Module({
  controllers: [NewsController, PublicNewsController],
  providers: [NewsService, RevalidateClient],
})
export class NewsModule {}
