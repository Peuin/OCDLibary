import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import * as schema from '../../../db/schema';

export type IntroMediaDb = NodePgDatabase<typeof schema>;
export type IntroMediaTransaction = Parameters<Parameters<IntroMediaDb['transaction']>[0]>[0];
export type IntroMediaExecutor = Pick<IntroMediaDb, 'execute'> | IntroMediaTransaction;

export interface IntroMediaRow {
  id: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  createdBy: number | null;
  createdAt: Date;
}

export interface IntroMediaSummary {
  id: string;
  width: number;
  height: number;
  bytes: number;
}

export interface IntroMediaPage {
  items: IntroMediaSummary[];
  total: number;
}

export interface IntroMediaFileBody {
  bytes: Buffer;
}

export type IntroImageFormat = 'jpeg' | 'png' | 'webp';

export interface ProcessedIntroImage {
  bytes: Buffer;
  width: number;
  height: number;
  sha256: string;
  format: IntroImageFormat;
}
