import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { INTRO_MEDIA_UPLOAD_RATE_LIMIT, INTRO_MEDIA_UPLOAD_RATE_WINDOW_MS } from './intro-media.constants';

interface RateWindow {
  startedAt: number;
  count: number;
}

@Injectable()
export class IntroMediaRateLimitService {
  private readonly windows = new Map<number, RateWindow>();

  consume(actorId: number, now = Date.now()): void {
    const current = this.windows.get(actorId);
    if (!current || now - current.startedAt >= INTRO_MEDIA_UPLOAD_RATE_WINDOW_MS) {
      this.windows.set(actorId, { startedAt: now, count: 1 });
    } else {
      if (current.count >= INTRO_MEDIA_UPLOAD_RATE_LIMIT) {
        throw new HttpException('Intro media upload rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      }
      current.count += 1;
    }
    if (this.windows.size > 1_000) this.prune(now);
  }

  private prune(now: number): void {
    for (const [actorId, window] of this.windows) {
      if (now - window.startedAt >= INTRO_MEDIA_UPLOAD_RATE_WINDOW_MS) this.windows.delete(actorId);
    }
  }
}
