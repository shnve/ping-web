import { Injectable } from '@angular/core';
import { DistributionRecipient, DistributionSerieOption } from '@app/models/distribution-recipient.model';
import { Page } from '@app/models/page.model';
import { BehaviorSubject, Observable } from 'rxjs';

// PISAC (spec-009): estado reactivo en memoria del modulo administrativo de destinatarios de distribucion
@Injectable({
  providedIn: 'root'
})
export class DistributionRecipientAdminState {
  private readonly pageSubject = new BehaviorSubject<Page<DistributionRecipient> | null>(null);
  private readonly eligibleSeriesSubject = new BehaviorSubject<DistributionSerieOption[]>([]);
  private readonly loadingSubject = new BehaviorSubject<boolean>(false);
  private readonly savingSubject = new BehaviorSubject<boolean>(false);

  getPage$(): Observable<Page<DistributionRecipient> | null> {
    return this.pageSubject.asObservable();
  }

  setPage(page: Page<DistributionRecipient> | null): void {
    this.pageSubject.next(page);
  }

  getEligibleSeries$(): Observable<DistributionSerieOption[]> {
    return this.eligibleSeriesSubject.asObservable();
  }

  setEligibleSeries(series: DistributionSerieOption[]): void {
    this.eligibleSeriesSubject.next(series || []);
  }

  isLoading$(): Observable<boolean> {
    return this.loadingSubject.asObservable();
  }

  setLoading(loading: boolean): void {
    this.loadingSubject.next(loading);
  }

  isSaving$(): Observable<boolean> {
    return this.savingSubject.asObservable();
  }

  setSaving(saving: boolean): void {
    this.savingSubject.next(saving);
  }
}
