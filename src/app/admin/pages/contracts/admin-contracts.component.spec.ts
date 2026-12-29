import { ToastService } from '../../../shared/services/toast.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AdminContractsComponent } from './admin-contracts.component';
import { AdminService } from '../../services/admin.service';
import { ProducerContractItem } from '../../models/admin.interface';

const ACTIVE: ProducerContractItem = {
  id: 1, producer_id: 7, producer_email: 'producer@example.com', producer_name: 'Aline Uwase',
  studio_name: 'Studio', version: 1, status: 'active', signed_at: new Date().toISOString(),
  expires_at: new Date(Date.now() + 100 * 86400000).toISOString(), signature_photo_url: null,
  signature_method: 'id_document', has_identity_document: true, identity_document_type: 'national_id',
  identity_document_format: 'image', signed_name: 'Aline Uwase', language: 'en', terms_version: 1,
  terms_sha256: '', ip_address: '192.0.2.42', user_agent: 'Test browser', created_at: '',
};

describe('AdminContractsComponent', () => {
  let fixture: ComponentFixture<AdminContractsComponent>;
  let component: AdminContractsComponent;
  let admin: jasmine.SpyObj<AdminService>;

  beforeEach(async () => {
    admin = jasmine.createSpyObj('AdminService', ['getProducerContracts', 'terminateContract']);
    admin.getProducerContracts.and.returnValue(of([ACTIVE]));
    await TestBed.configureTestingModule({
      imports: [AdminContractsComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: AdminService, useValue: admin }],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminContractsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('keeps metadata collapsed and allows expanding the details', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).not.toContain(ACTIVE.ip_address);
    const trigger = el.querySelector<HTMLButtonElement>('.row-actions-cell button[aria-haspopup="menu"]')!;
    expect(el.querySelectorAll('.row-actions-cell > button').length).toBe(0);
    trigger.click(); fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain(ACTIVE.ip_address);
    expect(component.expanded()).toBe(ACTIVE.id);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens termination confirmation from the destructive menu action without submitting', () => {
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('.row-actions-cell button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    const items = el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    expect(items.length).toBe(3);
    expect(items[1].textContent).toContain('admin.contractsPage.viewDocument');
    expect(items[2].classList).toContain('destructive');
    items[2].click(); fixture.detectChanges();
    expect(el.querySelector('.termination-dialog')).not.toBeNull();
    expect(admin.terminateContract).not.toHaveBeenCalled();
    component.closeTermination(); fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('.row-actions-cell button[aria-haspopup="menu"]'));
  });

  it('omits unavailable ID and termination actions', () => {
    const expired = { ...ACTIVE, has_identity_document: false, status: 'expired' as const };
    component.contracts.set([expired]); fixture.detectChanges();
    expect(component.rowActions(expired).map(item => item.id)).toEqual(['review']);
    component.runRowAction(expired, { id: 'terminate', event: new Event('click') });
    component.runRowAction(expired, { id: 'identity', event: new Event('click') });
    expect(component.terminating()).toBeNull();
    expect(component.viewing()).toBeNull();
  });

  it('keeps terminated contracts out of the expired filter even after their expiry date', () => {
    const terminated = { ...ACTIVE, status: 'terminated' as const, expires_at: '2020-01-01' };
    component.contracts.set([terminated]);
    component.filter.set('terminated');
    expect(component.filtered()).toEqual([terminated]);
    expect(component.filterCount('expired')).toBe(0);
    expect(component.canTerminate(terminated)).toBeFalse();
    expect(component.canTerminate({ ...ACTIVE, renewal_status: 'renewal-required' })).toBeFalse();
  });

  it('uses server renewal state even when an older agreement has a later expiry date', () => {
    const renewed = { ...ACTIVE, renewal_status: 'renewed' as const };
    component.contracts.set([renewed]);
    component.filter.set('renewed');
    expect(component.filtered()).toEqual([renewed]);
    expect(component.canTerminate(renewed)).toBeFalse();
    expect(component.stateLabel(component.contractState(renewed))).toBe('admin.contractsPage.renewed');
  });

  it('requires a reason, prevents duplicate submissions, and updates the list after success', () => {
    const result = new Subject<{ contract: ProducerContractItem; unpublished_count: number }>();
    admin.terminateContract.and.returnValue(result);
    component.openTermination(ACTIVE);
    component.reason = '  ';
    component.terminate();
    expect(admin.terminateContract).not.toHaveBeenCalled();
    component.reason = '  Mutual agreement  ';
    component.terminate();
    component.terminate();
    component.closeTermination();
    expect(component.terminating()).toEqual(ACTIVE);
    expect(admin.terminateContract).toHaveBeenCalledOnceWith(1, 'Mutual agreement');
    result.next({ contract: { ...ACTIVE, status: 'terminated', termination_reason: 'Mutual agreement' }, unpublished_count: 2 });
    expect(component.terminating()).toBeNull();
    expect(component.contracts()[0].status).toBe('terminated');
    expect(component.filterCount('terminated')).toBe(1);
    expect(TestBed.inject(ToastService).notifications()).toContain(jasmine.objectContaining({ message: 'admin.contractsPage.terminateSuccess', tone: 'success' }));
  });

  it('preserves the reason and allows retry after a failed API request', () => {
    const result = new Subject<{ contract: ProducerContractItem; unpublished_count: number }>();
    admin.terminateContract.and.returnValue(result);
    component.openTermination(ACTIVE);
    component.reason = 'Breach of terms';
    component.terminate();
    result.error(new Error('Unavailable'));
    expect(component.reason).toBe('Breach of terms');
    expect(component.saving()).toBeFalse();
    expect(component.terminationError()).toBeTruthy();
    expect(component.contracts()[0].status).toBe('active');
    expect(component.terminating()).toEqual(ACTIVE);
  });

  it('cancels without making a request', () => {
    component.openTermination(ACTIVE);
    component.closeTermination();
    expect(component.terminating()).toBeNull();
    expect(admin.terminateContract).not.toHaveBeenCalled();
  });
});
