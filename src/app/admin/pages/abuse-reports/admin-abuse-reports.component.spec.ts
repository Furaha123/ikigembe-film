import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { ABUSE_REVIEW_THRESHOLDS, AdminAbuseReportsComponent } from './admin-abuse-reports.component';
import { AbuseReportService, AdminAbuseReportDetail } from '../../../core/services/abuse-report.service';
import { ToastService } from '../../../shared/services/toast.service';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';

const REPORT: AdminAbuseReportDetail = {
  id: 4, target_type: 'film', target_id: 7, target_label: 'Umurage', category: 'minor_safety',
  status: 'open', created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  details: 'Private report description', resolution_note: '', reporter_reference: 19,
  reviewed_at: null, admin_link: '/admin/movies/edit/7', open_reports_for_item: 2,
  content_owner: 'Film studio', history: [],
};
const COUNTS = { open: 1, actioned: 0, dismissed: 0 };

describe('AdminAbuseReportsComponent', () => {
  let fixture: ComponentFixture<AdminAbuseReportsComponent>;
  let api: jasmine.SpyObj<AbuseReportService>;
  let page: AdminAbuseReportsComponent;
  let el: HTMLElement;

  beforeEach(async () => {
    api = jasmine.createSpyObj('AbuseReportService', ['adminList', 'adminDetail', 'resolve']);
    api.adminList.and.returnValue(of({ results: [REPORT], counts: COUNTS, urgent_count: 1 }));
    api.adminDetail.and.returnValue(of(REPORT));
    await TestBed.configureTestingModule({
      imports: [AdminAbuseReportsComponent],
      providers: [
        provideRouter([]), provideTranslateService(), { provide: AbuseReportService, useValue: api },
        { provide: ABUSE_REVIEW_THRESHOLDS, useValue: { urgent: 1, standard: 24 } },
      ],
    }).compileComponents();
    TestBed.inject(AdminPermissionState).permissions.set([ADMIN_FULL]);
    fixture = TestBed.createComponent(AdminAbuseReportsComponent);
    page = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.detectChanges();
  });

  it('highlights overdue safety reports and only fetches sensitive details on review', () => {
    expect(api.adminDetail).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain(REPORT.details);
    expect(el.querySelector('.urgent-row.overdue-row')).toBeTruthy();
    expect(page.counts().urgent).toBe(1);
    el.querySelector<HTMLButtonElement>('.report-link')!.click();
    fixture.detectChanges();
    expect(api.adminDetail).toHaveBeenCalledOnceWith(REPORT.id);
    expect(el.querySelector('dialog')?.matches(':modal')).toBeTrue();
    expect(el.querySelector('details')?.open).toBeFalse();
    expect(el.querySelector('dialog a[href="/admin/movies/edit/7"]')).toBeTruthy();
    expect(el.querySelector('dialog')?.textContent).toContain('Film studio');
    page.closeReview();
    fixture.detectChanges();
    expect(el.textContent).not.toContain(REPORT.details);
  });

  it('applies queue-wide filters, resets pagination, and uses the urgent summary as a shortcut', () => {
    api.adminList.and.returnValue(of({ results: [REPORT], counts: COUNTS, count: 45 }));
    page.load();
    page.goToPage(3);
    expect(api.adminList).toHaveBeenCalledWith({ status: 'open', page: 3, page_size: 10 });
    page.search = ' Umurage ';
    page.category = 'minor_safety';
    page.fromDate = '2026-01-01';
    page.applyFilters();
    expect(api.adminList).toHaveBeenCalledWith(jasmine.objectContaining({
      search: 'Umurage', category: 'minor_safety', from_date: '2026-01-01', page: 1,
    }));
    page.showSummary('urgent');
    expect(api.adminList).toHaveBeenCalledWith({ status: 'open', priority: 'urgent', page: 1, page_size: 10 });
  });

  it('requires a reason and confirmation for both decisions, then refreshes the queue', () => {
    page.openReview(REPORT);
    for (const outcome of ['actioned', 'dismissed'] as const) {
      page.chooseDecision(outcome);
      page.note = '   ';
      page.confirmResolve();
      expect(page.noteError()).toBeTrue();
      expect(api.resolve).not.toHaveBeenCalled();
    }
    api.resolve.and.returnValue(of({ ...REPORT, status: 'dismissed' }));
    page.note = ' Context checked ';
    page.confirmResolve();
    expect(api.resolve).toHaveBeenCalledOnceWith(REPORT.id, 'dismissed', 'Context checked');
    expect(api.adminList).toHaveBeenCalledTimes(2);
    expect(TestBed.inject(ToastService).notifications()).toContain(jasmine.objectContaining({
      tone: 'success', message: 'admin.abuse.moderation.dismissed',
    }));
  });

  it('blocks duplicate decisions and keeps the reason on a retryable error', () => {
    const pending = new Subject<AdminAbuseReportDetail>();
    api.resolve.and.returnValue(pending);
    page.openReview(REPORT);
    page.chooseDecision('actioned');
    page.note = 'Reviewed';
    page.confirmResolve();
    page.confirmResolve();
    page.closeReview();
    expect(api.resolve).toHaveBeenCalledTimes(1);
    expect(el.querySelector('dialog')?.open).toBeTrue();
    pending.error(new Error('Unavailable'));
    expect(page.busyId()).toBeNull();
    expect(page.note).toBe('Reviewed');
    expect(TestBed.inject(ToastService).notifications()).toContain(jasmine.objectContaining({
      tone: 'error', message: 'admin.abuse.moderation.saveFailed',
    }));
  });

  it('refreshes the report and disables further decisions on a concurrent resolution', () => {
    const pending = new Subject<AdminAbuseReportDetail>();
    api.resolve.and.returnValue(pending);
    page.openReview(REPORT);
    page.chooseDecision('actioned');
    page.note = 'Reviewed';
    page.confirmResolve();
    api.adminDetail.and.returnValue(of({ ...REPORT, status: 'actioned', resolution_note: 'Closed elsewhere' }));
    pending.error(new HttpErrorResponse({ status: 409 }));
    fixture.detectChanges();
    expect(page.decision()).toBeNull();
    expect(el.querySelector('.decision-actions')).toBeNull();
    expect(el.textContent).toContain('Closed elsewhere');
    expect(api.adminList).toHaveBeenCalledTimes(2);
  });

  it('shows a retry state instead of stale rows when loading fails', () => {
    api.adminList.and.returnValue(throwError(() => new Error('Unavailable')));
    page.setStatus('dismissed');
    fixture.detectChanges();
    expect(el.querySelector('.report-row')).toBeNull();
    expect(el.querySelector('.queue-state[role="alert"]')).toBeTruthy();
  });

  it('withholds decision controls without the full admin permission', () => {
    TestBed.inject(AdminPermissionState).permissions.set([]);
    page.openReview(REPORT);
    page.chooseDecision('actioned');
    page.confirmResolve();
    fixture.detectChanges();
    expect(el.querySelector('.decision-actions')).toBeNull();
    expect(api.resolve).not.toHaveBeenCalled();
  });
});
