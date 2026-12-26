// PISAC (spec-005 V11-09): contratos tipados en paridad exacta con los DTOs de SecomAdminController (ping-api)

export type CertificateValidityStatus =
  | 'VALID'
  | 'EXPIRING_SOON'
  | 'EXPIRED'
  | 'NOT_YET_VALID'
  | 'MISSING';

export type CertificateRole =
  | 'S100_SIGNING'
  | 'S100_CA'
  | 'SECOM_SIGNING'
  | 'SECOM_CA';

export type SignatureOperationType = 'PUBLISH' | 'RESIGN';

export type SignatureAuditStatus = 'SUCCESS' | 'FAILED';

export interface PublicCertificateSummary {
  role: CertificateRole | string;
  alias: string;
  present: boolean;
  subjectDn: string | null;
  issuerDn: string | null;
  serialNumberHex: string | null;
  notBeforeUtc: string | null;
  notAfterUtc: string | null;
  signatureAlgorithm: string | null;
  publicKeyAlgorithm: string | null;
  sha256Fingerprint: string | null;
  validityStatus: CertificateValidityStatus;
  daysUntilExpiration: number | null;
}

export interface SecomCertificatesStatus {
  checkedAtUtc: string;
  keystoreAvailable: boolean;
  embeddedTestKeystore: boolean;
  configuredS100SigningAlgorithm: string;
  configuredSecomSignatureAlgorithm: string;
  errorCode: string | null;
  certificates: PublicCertificateSummary[];
}

export interface ResignFailureItem {
  warningId: string;
  warningFullNumber: string | null;
  language: string;
  datasetIdentifier: string;
  errorCode: string;
  errorSummary: string;
}

export interface SecomResignResult {
  batchId: string;
  startedAtUtc: string;
  completedAtUtc: string;
  durationMs: number;
  triggeredBy: string;
  embeddedTestKeystore: boolean;
  totalPublishedEvaluated: number;
  eligibleWarningsCount: number;
  skippedNonS124WarningsCount: number;
  packagesResignedSuccess: number;
  packagesFailedCount: number;
  s100CertificateSerial: string | null;
  s100CertificateSubject: string | null;
  s100CertificateSha256: string | null;
  secomCertificateSerial: string | null;
  secomCertificateSubject: string | null;
  secomCertificateSha256: string | null;
  failures: ResignFailureItem[];
}

export interface S100SignatureAuditEntry {
  id: string;
  batchId: string | null;
  signedAtUtc: string;
  warningId: string;
  warningFullNumber: string | null;
  language: string;
  datasetIdentifier: string;
  operationType: SignatureOperationType;
  status: SignatureAuditStatus;
  gmlSha384: string | null;
  zipSha256: string | null;
  s100CertSerial: string | null;
  s100CertSubject: string | null;
  s100CertSha256: string | null;
  secomCertSerial: string | null;
  secomCertSubject: string | null;
  secomCertSha256: string | null;
  s100SigningAlgorithm: string;
  secomSigningAlgorithm: string;
  triggeredBy: string;
  errorCode: string | null;
  errorSummary: string | null;
}

export interface SignatureAuditSearchParams {
  page: number;
  size: number;
  operationType?: SignatureOperationType | null;
  status?: SignatureAuditStatus | null;
  batchId?: string | null;
  warningId?: string | null;
}

export interface AdminErrorResponse {
  timestampUtc?: string;
  status?: number;
  code?: string;
  message?: string;
}
