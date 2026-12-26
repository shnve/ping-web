import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterModule } from '@angular/router';
import { AuthTokenStore } from '@app/auth/auth-token.store';
import { PermissionsProvider } from '@app/privileges/permissions-provider';
import { TranslateModule } from '@ngx-translate/core';

import { RedirectAfterAuthenticationComponent } from './redirect-after-authentication.component';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';

describe('RedirectAfterAuthenticationComponent', () => {
  let component: RedirectAfterAuthenticationComponent;
  let fixture: ComponentFixture<RedirectAfterAuthenticationComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
    declarations: [RedirectAfterAuthenticationComponent],
    imports: [TranslateModule.forRoot(),
        RouterModule.forRoot([])],
    providers: [
        PermissionsProvider,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
    ]
})
    .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(RedirectAfterAuthenticationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('con state invalido descarta verificador PKCE y nonce y no deja tokens en memoria (L-2)', () => {
    sessionStorage.clear();
    sessionStorage.setItem('_state', 'esperado');
    sessionStorage.setItem('_nonce', 'n-1');
    sessionStorage.setItem('_pkce_verifier', 'v-1');
    spyOn(console, 'error');

    const other = TestBed.createComponent(RedirectAfterAuthenticationComponent);
    other.detectChanges();

    expect(sessionStorage.getItem('_state')).toBeNull();
    expect(sessionStorage.getItem('_nonce')).toBeNull();
    expect(sessionStorage.getItem('_pkce_verifier')).toBeNull();
    expect(TestBed.inject(AuthTokenStore).accessToken).toBeNull();
    expect(other.componentInstance.submitting).toBeFalse();
  });
});
