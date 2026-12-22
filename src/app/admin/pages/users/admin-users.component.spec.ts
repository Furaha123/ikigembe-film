import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AdminService } from '../../services/admin.service';
import { ViewerDetail } from '../../models/admin.interface';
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

describe('User status updates', () => {
  it('uses the returned active state in the open drawer and refreshes the directory', () => {
    const suspendUser = jasmine.createSpy().and.returnValues(of({ is_active: false }), of({ is_active: true }));
    TestBed.configureTestingModule({ providers: [provideTranslateService(), {
      provide: AdminService, useValue: { suspendUser },
    }] });
    const component = TestBed.createComponent(AdminUsersComponent).componentInstance;
    const reload = spyOn(component, 'reload');
    component.detailUser.set({ id: 7, is_active: true } as ViewerDetail);

    for (const active of [false, true]) {
      component.openSuspendConfirm(7);
      component.confirmSuspend();
      expect(component.detailUser()?.is_active).toBe(active);
    }
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
