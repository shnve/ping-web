import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  DistributionRecipient,
  DistributionRecipientSearchParams,
  DistributionRecipientUpsertPayload,
  DistributionSerieOption
} from '@app/models/distribution-recipient.model';
import { Page } from '@app/models/page.model';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

// PISAC (spec-009): cliente HTTP tipado hacia /admin-api/distribution-recipients/** (exclusivo para functional-admin)
@Injectable({
  providedIn: 'root'
})
export class DistributionRecipientAdminApi {
  readonly rootUrl = environment.baseAdminApiUrl + environment.adminApi.distributionRecipients.root;
  readonly eligibleSeriesUrl = environment.baseAdminApiUrl + environment.adminApi.distributionRecipients.eligibleSeries;

  constructor(private readonly http: HttpClient) {}

  search$(params: DistributionRecipientSearchParams): Observable<Page<DistributionRecipient>> {
    let httpParams = new HttpParams()
      .set('page', String(Math.max(0, params.page || 0)))
      .set('size', String(params.size || 20));

    if (params.search && params.search.trim().length > 0) {
      httpParams = httpParams.set('search', params.search.trim());
    }
    if (params.active === true || params.active === false) {
      httpParams = httpParams.set('active', String(params.active));
    }
    if (params.deliveryFormat === 'PDF' || params.deliveryFormat === 'S124' || params.deliveryFormat === 'BOTH') {
      httpParams = httpParams.set('deliveryFormat', params.deliveryFormat);
    }

    return this.http.get<Page<DistributionRecipient>>(this.rootUrl, { params: httpParams });
  }

  getEligibleSeries$(): Observable<DistributionSerieOption[]> {
    return this.http.get<DistributionSerieOption[]>(this.eligibleSeriesUrl);
  }

  create$(payload: DistributionRecipientUpsertPayload): Observable<DistributionRecipient> {
    return this.http.post<DistributionRecipient>(this.rootUrl, payload);
  }

  update$(id: string, payload: DistributionRecipientUpsertPayload): Observable<DistributionRecipient> {
    return this.http.put<DistributionRecipient>(this.buildItemUrl(id), payload);
  }

  updateActive$(id: string, active: boolean): Observable<DistributionRecipient> {
    return this.http.patch<DistributionRecipient>(`${this.buildItemUrl(id)}/active`, { active });
  }

  delete$(id: string): Observable<void> {
    return this.http.delete<void>(this.buildItemUrl(id));
  }

  private buildItemUrl(id: string): string {
    const trimmed = (id || '').trim();
    if (!UUID_REGEX.test(trimmed)) {
      throw new Error('Invalid recipient UUID');
    }
    return `${this.rootUrl}/${trimmed}`;
  }
}
