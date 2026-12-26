import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {PermissionAction, PermissionActionAccess, Permissions} from '../models/permissions.model';
import {PermissionsProvider} from '@app/privileges/permissions-provider';

@Injectable({
  providedIn: 'root'
})
export class PrivilegesService {

  private customPermissions: Permissions | undefined;

  constructor(private readonly http: HttpClient,
              private readonly permissionsProvider: PermissionsProvider) {
  }

  // PISAC (spec-003): lectura diferida desde PermissionsProvider porque AuthService (en APP_INITIALIZER) instancia
  // PrivilegesService antes de que concluya la carga asincrona de assets/permissions.json.
  get permissions(): Permissions | undefined {
    return this.customPermissions ?? this.permissionsProvider.getPermissions() ?? undefined;
  }

  set permissions(value: Permissions | undefined) {
    this.customPermissions = value;
  }

  hasAccess(scope: string, action: string, ...userProfiles: Array<string>): boolean {
    const perms = this.permissions?.permissions?.filter(p => p.scope === scope);
    if (!perms?.length) { return false; }

    const perm = perms[0];
    const pa: PermissionAction = perm.actions?.find(a => a.label === action);
    if (!pa?.access) { return false; }
    const keys = Object.keys(pa.access).filter(k => userProfiles.includes(k));
    return keys.find(k => pa.access[k]) !== undefined;
  }

  hasAccessToScope(scope: string, ...userProfiles: Array<string>): boolean {
    const perms = this.permissions?.permissions?.filter(p => p.scope === scope);
    if (!perms?.length) { return false; }

    const perm = perms[0];
    const paa: PermissionActionAccess = perm.access;
    if (!paa) { return false; }
    const keys = Object.keys(paa).filter(k => userProfiles.includes(k));
    return keys.find(k => paa[k]) !== undefined;
  }
}
