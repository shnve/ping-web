import { SerieType } from './serie.model';
import { GlobalWarningType } from './warning.model';

export type BulletinPeriodicity = 'MONTHLY' | 'ANNUAL';

export interface BulletinPeriod {
  year: number;
  month?: number;
  totalCount: number;
  inForceCount: number;
  cancelledCount: number;
}

export interface BulletinPeriodsSummary {
  monthly: BulletinPeriod[];
  annual: BulletinPeriod[];
}

export interface BulletinItemSummary {
  id: string;
  serieId?: string;
  nameOfSeries: string;
  internationalSerieName?: string;
  serieType?: SerieType;
  globalWarningType?: GlobalWarningType;
  warningNumber: number;
  year: number;
  status: 'PUBLISHED' | 'CANCELLED';
  publicationTime: string;
  cancellationDate?: string;
  warningHazardTypeGeneral?: string;
  generalAreas?: Record<string, string[]>;
  localities?: Record<string, string[]>;
}

export interface SpringPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export interface BulletinPdfDownload {
  blob: Blob;
  filename: string;
}
