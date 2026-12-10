import { Catch, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';

// The SDK ships its filter without constructor metadata, which Nest warns about at start-up.
@Catch()
class ReportingFilter extends SentryGlobalFilter {
  constructor() {
    super();
  }
}

// Reports the exceptions that no other filter handles; HTTP errors such as 400 and 404 are not reported.
@Module({
  imports: [SentryModule.forRoot()],
  providers: [{ provide: APP_FILTER, useClass: ReportingFilter }],
})
export class ObservabilityModule {}
