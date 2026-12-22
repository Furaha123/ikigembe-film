import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ProducerItem } from '../../models/admin.interface';
import { AdminService } from '../../services/admin.service';
import { AdminProducersComponent } from './admin-producers.component';

describe('Producer directory account updates', () => {
  it('updates the visible rows and status counts after successful account actions', () => {
    const producer: ProducerItem = {
      id: 7, name: 'Paul Producer', email: 'producer@example.test', phone_number: null,
      movies_uploaded: 0, total_earnings: 0, balance: 0, pending_withdrawals: 0,
      total_withdrawn: 0, date_joined: '2026-01-01', is_active: true,
      status: 'ready', profile_complete: true, contract_signed: true,
    };
    TestBed.configureTestingModule({ providers: [provideTranslateService(), {
      provide: AdminService, useValue: {
        suspendProducer: () => of({}),
        reactivateProducer: () => of({ profile_complete: true, contract_signed: false }),
        deleteUser: () => of({}),
      },
    }] });
    const component = TestBed.createComponent(AdminProducersComponent).componentInstance;
    component.producers.set([producer]);
    component.statusFilter.set('ready');

    component.openSuspendModal(7);
    component.confirmSuspend();
    expect(component.filteredProducers()).toEqual([]);
    expect(component.filterCount('suspended')).toBe(1);

    component.reactivate(7);
    expect(component.filteredProducers()).toEqual([]);
    expect(component.filterCount('suspended')).toBe(0);
    component.statusFilter.set('incomplete');
    expect(component.filteredProducers().map(row => row.id)).toEqual([7]);

    component.openDeleteConfirm(7);
    component.confirmDelete();
    expect(component.filteredProducers()).toEqual([]);
    expect(component.filterCount('incomplete')).toBe(0);
  });
});
