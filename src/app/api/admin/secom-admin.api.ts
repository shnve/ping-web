import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Page } from '@app/models/page.model';
import {
  S100SignatureAuditEntry,
  SecomCertificatesStatus,
  SecomResignResult,
  SignatureAuditSearchParams
} from '@app/models/secom-admin.model';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// PISAC (spec-005 V11-09): cliente HTTP tipado hacia /admin-api/secom/** (exclusivo para functional-admin)
@Injectable({
  providedIn: 'root'
})
export class SecomAdminApi {
  readonly certificatesStatusUrl = environment.baseAdminApiUrl + environment.adminApi.secom.certificatesStatus;
  readonly resignPublishedUrl = environment.baseAdminApiUrl + environment.adminApi.secom.resignPublished;
  readonly signatureAuditUrl = environment.baseAdminApiUrl + environment.adminApi.secom.signatureAudit;

  constructor(private readonly http: HttpClient) {}

  getCertificatesStatus$(): Observable<SecomCertificatesStatus> {
    return this.http.get<SecomCertificatesStatus>(this.certificatesStatusUrl);
  }

  resignPublished$(): Observable<SecomResignResult> {
    return this.http.post<SecomResignResult>(this.resignPublishedUrl, {});
  }

  getSignatureAudit$(params: SignatureAuditSearchParams): Observable<Page<S100SignatureAuditEntry>> {
    let httpParams = new HttpParams()
      .set('page', String(Math.max(0, params.page || 0)))
      .set('size', String(params.size || 20));

    if (params.operationType === 'PUBLISH' || params.operationType === 'RESIGN') {
      httpParams = httpParams.set('operationType', params.operationType);
    }
    if (params.status === 'SUCCESS' || params.status === 'FAILED') {
      httpParams = httpParams.set('status', params.status);
    }
    if (params.batchId && UUID_REGEX.test(params.batchId.trim())) {
      httpParams = httpParams.set('batchId', params.batchId.trim());
    }
    if (params.warningId && UUID_REGEX.test(params.warningId.trim())) {
      httpParams = httpParams.set('warningId', params.warningId.trim());
    }

    return this.http.get<Page<S100SignatureAuditEntry>>(this.signatureAuditUrl, { params: httpParams });
  }
}
