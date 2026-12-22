// PISAC (spec-009): contratos tipados del modulo administrativo de distribucion automatica por correo (PDF / S-124 EN)

export type DistributionDeliveryFormat = 'PDF' | 'S124' | 'BOTH';

export interface DistributionSerieOption {
  id: string;
  name: string;
  internationalName: string | null;
  type: string;
  englishS124Capable: boolean;
}

export interface DistributionRecipient {
  id: string;
  name: string;
  email: string;
  deliveryFormat: DistributionDeliveryFormat;
  active: boolean;
  series: DistributionSerieOption[];
  createdAtUtc: string;
  updatedAtUtc: string;
  createdBy: string | null;
  updatedBy: string | null;
}

export interface DistributionRecipientUpsertPayload {
  name: string;
  email: string;
  deliveryFormat: DistributionDeliveryFormat;
  active: boolean;
  serieIds: string[];
}

export interface DistributionRecipientSearchParams {
  page: number;
  size: number;
  search?: string | null;
  active?: boolean | null;
  deliveryFormat?: DistributionDeliveryFormat | null;
}
