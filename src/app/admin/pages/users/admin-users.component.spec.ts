import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { throwError } from 'rxjs';
import { AdminService } from '../../services/admin.service';
import { AdminUsersComponent } from './admin-users.component';

describe('Protected account deletion', () => {
  it('keeps the confirmation open and explains why the server refused deletion', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), {
      provide: AdminService,
      useValue: { deleteUser: () => throwError(() => new HttpErrorResponse({ status: 409, error: {
        code: 'account_records_protected', error: 'This account has retained records. Suspend it instead.',
      } })) },
    }] });
    const component = TestBed.createComponent(AdminUsersComponent).componentInstance;
    component.openDeleteConfirm(7);
    component.confirmDelete();
    expect(component.confirmDeleteId()).toBe(7);
    expect(component.actionId()).toBeNull();
    expect(component.deleteError()).toContain('Suspend it instead.');
    component.cancelDelete();
    expect(component.deleteError()).toBeNull();
  });
});
