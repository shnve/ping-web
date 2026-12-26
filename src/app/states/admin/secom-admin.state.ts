import { Injectable } from '@angular/core';
import { Page } from '@app/models/page.model';
import {
  S100SignatureAuditEntry,
  SecomCertificatesStatus,
  SecomResignResult
} from '@app/models/secom-admin.model';
import { BehaviorSubject, Observable } from 'rxjs';

// PISAC (spec-005 V11-09): estado reactivo en memoria para la vista administrativa de gobernanza S-124 / SECOM
@Injectable({
  providedIn: 'root'
})
export class SecomAdminState {
  private readonly certificatesStatusSubject = new BehaviorSubject<SecomCertificatesStatus | null>(null);
  private readonly loadingCertificatesSubject = new BehaviorSubject<boolean>(false);
  private readonly resigningSubject = new BehaviorSubject<boolean>(false);
  private readonly lastResignResultSubject = new BehaviorSubject<SecomResignResult | null>(null);
  private readonly auditPageSubject = new BehaviorSubject<Page<S100SignatureAuditEntry> | null>(null);
  private readonly loadingAuditSubject = new BehaviorSubject<boolean>(false);

  getCertificatesStatus$(): Observable<SecomCertificatesStatus | null> {
    return this.certificatesStatusSubject.asObservable();
  }

  setCertificatesStatus(status: SecomCertificatesStatus | null): void {
    this.certificatesStatusSubject.next(status);
  }

  isLoadingCertificates$(): Observable<boolean> {
    return this.loadingCertificatesSubject.asObservable();
  }

  setLoadingCertificates(loading: boolean): void {
    this.loadingCertificatesSubject.next(loading);
  }

  isResigning$(): Observable<boolean> {
    return this.resigningSubject.asObservable();
  }

  isResigningSnapshot(): boolean {
    return this.resigningSubject.getValue();
  }

  setResigning(resigning: boolean): void {
    this.resigningSubject.next(resigning);
  }

  getLastResignResult$(): Observable<SecomResignResult | null> {
    return this.lastResignResultSubject.asObservable();
  }

  setLastResignResult(result: SecomResignResult | null): void {
    this.lastResignResultSubject.next(result);
  }

  getAuditPage$(): Observable<Page<S100SignatureAuditEntry> | null> {
    return this.auditPageSubject.asObservable();
  }

  setAuditPage(page: Page<S100SignatureAuditEntry> | null): void {
    this.auditPageSubject.next(page);
  }

  isLoadingAudit$(): Observable<boolean> {
    return this.loadingAuditSubject.asObservable();
  }

  setLoadingAudit(loading: boolean): void {
    this.loadingAuditSubject.next(loading);
  }
}
