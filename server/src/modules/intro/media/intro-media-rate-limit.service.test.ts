import { HttpStatus } from '@nestjs/common';

import { IntroMediaRateLimitService } from './intro-media-rate-limit.service';

describe('IntroMediaRateLimitService', () => {
  it('allows ten writes per actor per minute and rejects the eleventh', () => {
    const limiter = new IntroMediaRateLimitService();
    const now = 1_000_000;
    for (let index = 0; index < 10; index += 1) limiter.consume(7, now + index);
    expect(() => limiter.consume(7, now + 10)).toThrow(expect.objectContaining({ status: HttpStatus.TOO_MANY_REQUESTS }) as object);
    expect(() => limiter.consume(8, now + 10)).not.toThrow();
  });

  it('opens a new window after one minute', () => {
    const limiter = new IntroMediaRateLimitService();
    const now = 1_000_000;
    for (let index = 0; index < 10; index += 1) limiter.consume(7, now + index);
    expect(() => limiter.consume(7, now + 60_000)).not.toThrow();
  });
});
