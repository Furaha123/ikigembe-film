import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class AdminPermissionState {
  readonly permissions = signal<readonly string[]>([]);

  hasPermission(permission: string): boolean {
    return this.permissions().includes(permission);
  }
}
