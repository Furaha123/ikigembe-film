import { ToastService } from '../../../shared/services/toast.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AdminAbuseReportsComponent } from './admin-abuse-reports.component';
import { AbuseReportService, AdminAbuseReport } from '../../../core/services/abuse-report.service';

const REPORT: AdminAbuseReport = {
  id: 4, target_type: 'film', target_id: 7, target_label: 'Umurage', category: 'copyright', status: 'open',
  created_at: '2026-10-01T10:00:00Z', details: 'Uploaded from my channel', resolution_note: '', reporter: 'v@example.com',
  reviewed_by: null, reviewed_at: null, admin_link: '/admin/movies/edit/7', open_reports_for_item: 2,
};

describe('AdminAbuseReportsComponent', () => {
  let fixture: ComponentFixture<AdminAbuseReportsComponent>;
  let api: jasmine.SpyObj<AbuseReportService>;

  beforeEach(async () => {
    api = jasmine.createSpyObj('AbuseReportService', ['adminList', 'resolve']);
    api.adminList.and.returnValue(of({ results: [REPORT], counts: { open: 1, actioned: 0, dismissed: 0 } }));
    await TestBed.configureTestingModule({
      imports: [AdminAbuseReportsComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: AbuseReportService, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminAbuseReportsComponent);
    fixture.detectChanges();
  });

  it('lists open reports with a link to the moderation page', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(api.adminList).toHaveBeenCalledWith({ status: 'open', target_type: '', page: 1, page_size: 10 });
    expect(el.textContent).toContain('Umurage');
    expect(el.querySelector('a[href="/admin/movies/edit/7"]')).toBeTruthy();
  });

  it('shows seven table columns and expands report evidence on review', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('thead th').length).toBe(7);
    expect(el.querySelector('.report-id')?.textContent).toContain('#4');
    expect(el.querySelector('.report-reporter')?.textContent).toContain('v@example.com');
    expect(el.querySelector('.report-status')?.textContent).toContain('admin.abuse.tableStatus.open');
    const trigger = el.querySelector<HTMLButtonElement>('.report-row-actions button[aria-haspopup="menu"]')!;
    expect(el.querySelectorAll('.report-row-actions > button').length).toBe(0);
    trigger.click(); fixture.detectChanges();
    const review = el.querySelector<HTMLButtonElement>('[role="menuitem"]')!;
    expect(review.textContent).toContain('admin.abuse.reviewReport');
    expect(el.querySelectorAll('[role="menuitem"]').length).toBe(3);
    expect(el.querySelector('.report-detail-row')).toBeNull();
    review.click(); fixture.detectChanges();
    expect(fixture.componentInstance.expandedId()).toBe(REPORT.id);
    expect(el.querySelector('.report-notes')?.textContent).toContain('Uploaded from my channel');
    trigger.click(); fixture.detectChanges();
    review.click(); fixture.detectChanges();
    expect(el.querySelector('.report-detail-row')).toBeNull();
  });

  it('opens the inline dismissal form and submits the existing dismissal action', () => {
    const cmp = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.report-row-actions button[aria-haspopup="menu"]')!.click();
    fixture.detectChanges();
    el.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[2].click(); fixture.detectChanges();
    expect(cmp.expandedId()).toBe(REPORT.id);
    expect(el.querySelector('.resolve-form')).not.toBeNull();
    api.resolve.and.returnValue(of({ ...REPORT, status: 'dismissed' }));
    cmp.note = 'Duplicate report';
    cmp.confirmResolve();
    expect(api.resolve).toHaveBeenCalledWith(REPORT.id, 'dismissed', 'Duplicate report');
  });

  it('requires a note before marking action taken', () => {
    const cmp = fixture.componentInstance;
    cmp.startResolve(4, 'actioned');
    cmp.confirmResolve();
    expect(api.resolve).not.toHaveBeenCalled();
    expect(cmp.error()).toBeTruthy();

    api.resolve.and.returnValue(of({ ...REPORT, status: 'actioned' }));
    cmp.note = 'Film unpublished pending rights check';
    cmp.confirmResolve();
    expect(api.resolve).toHaveBeenCalledWith(4, 'actioned', 'Film unpublished pending rights check');
    expect(cmp.resolving()).toBeNull();
  });
  it('uses server pages and resets page on a filter change', () => {
    const cmp = fixture.componentInstance;
    api.adminList.and.returnValue(of({ results: [REPORT], counts: { open: 23, actioned: 0, dismissed: 0 }, count: 23 }));
    cmp.load(); cmp.goToPage(3);
    expect(api.adminList).toHaveBeenCalledWith({ status: 'open', target_type: '', page: 3, page_size: 10 });
    cmp.targetType = 'actor'; cmp.filterChanged();
    expect(cmp.page()).toBe(1);
    expect(api.adminList).toHaveBeenCalledWith({ status: 'open', target_type: 'actor', page: 1, page_size: 10 });
  });

  it('ignores stale filter responses', () => {
    const oldRequest = new Subject<{ results: AdminAbuseReport[]; counts: Record<'open' | 'actioned' | 'dismissed', number> }>();
    api.adminList.and.returnValue(oldRequest);
    const cmp = fixture.componentInstance;
    cmp.load();
    api.adminList.and.returnValue(of({ results: [], counts: { open: 0, actioned: 0, dismissed: 0 } }));
    cmp.setStatus('dismissed');
    oldRequest.next({ results: [REPORT], counts: { open: 1, actioned: 0, dismissed: 0 } });
    expect(cmp.reports()).toEqual([]);
    expect(cmp.status).toBe('dismissed');
  });

  it('prevents duplicate submissions and preserves note and error after a failed decision', () => {
    const pending = new Subject<AdminAbuseReport>();
    api.resolve.and.returnValue(pending);
    const cmp = fixture.componentInstance;
    cmp.startResolve(REPORT.id, 'actioned'); cmp.note = 'Rights checked';
    cmp.confirmResolve(); cmp.confirmResolve();
    expect(api.resolve).toHaveBeenCalledTimes(1);
    expect(cmp.busyId()).toBe(REPORT.id);
    cmp.startResolve(9, 'dismissed');
    expect(cmp.resolving()?.id).toBe(REPORT.id);
    pending.error(new Error('Unavailable'));
    expect(cmp.busyId()).toBeNull();
    expect(cmp.note).toBe('Rights checked');
    expect(TestBed.inject(ToastService).notifications()).toContain(jasmine.objectContaining({ message: 'marketplace.errors.actionFailed', tone: 'error' }));
    expect(cmp.resolving()?.id).toBe(REPORT.id);
  });

  it('shows a retry state instead of stale tickets after filter errors', () => {
    api.adminList.and.returnValue(throwError(() => new Error('Unavailable')));
    fixture.componentInstance.setStatus('dismissed'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.report-row')).toBeNull();
    expect(fixture.componentInstance.hasLoadError()).toBeTrue();
  });

  it('shows the sensitive category badge and resolved history', () => {
    fixture.componentInstance.reports.set([{ ...REPORT, category: 'minor_safety', status: 'actioned', reviewed_by: 'mod@example.com', resolution_note: 'Reviewed and removed' }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.severity--urgent')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.report-status--resolved')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('[role="menuitem"]').length).toBe(1);
    fixture.componentInstance.toggleReview(REPORT.id); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Reviewed and removed');
  });

});
