import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Chart } from 'chart.js';
import { EMPTY, Subject, of, throwError } from 'rxjs';
import { AdminDashboardComponent } from './admin-dashboard.component';
import { AdminService } from '../../services/admin.service';
import { AdminFinanceService, AdminPayouts } from '../../services/admin-finance.service';
import { TransactionHistory } from '../../models/admin.interface';

describe('Admin dashboard payout summary', () => {
  let finance: jasmine.SpyObj<AdminFinanceService>;

  beforeEach(() => {
    finance = jasmine.createSpyObj('AdminFinanceService', ['payouts']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AdminFinanceService, useValue: finance },
        { provide: AdminService, useValue: {
          getOverview: () => EMPTY,
          getRevenueTrend: () => EMPTY,
          getTransactions: () => of({ pending_withdrawals_total: 99, payments: [] } as unknown as TransactionHistory),
        } },
      ],
    });
  });

  it('shows the payout count independently of legacy withdrawal requests', () => {
    finance.payouts.and.returnValue(of({ summary: { pending: { count: 3, amount: 1000 } } } as AdminPayouts));
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.componentInstance.ngOnInit();
    expect(fixture.componentInstance.pendingCount()).toBe(3);
    expect(fixture.componentInstance.loadingPayouts()).toBeFalse();
  });

  it('keeps a failed summary unknown instead of showing zero pending payouts', () => {
    finance.payouts.and.returnValue(throwError(() => new Error('Unavailable')));
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.componentInstance.ngOnInit();
    expect(fixture.componentInstance.pendingCount()).toBeNull();
    expect(fixture.componentInstance.loadingPayouts()).toBeFalse();
  });
  it('renders revenue after async data arrives without a metric click, then switches metrics', async () => {
    const response = new Subject<unknown>();
    const admin = TestBed.inject(AdminService);
    spyOn(admin, 'getRevenueTrend').and.returnValue(response as ReturnType<AdminService['getRevenueTrend']>);
    finance.payouts.and.returnValue(EMPTY);
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('canvas')).toBeNull();

    response.next({ trend: [{ period_start: '2026-10-01', total_revenue: 1200, platform_commission: 240, producer_share: 960 }] });
    fixture.detectChanges();
    await fixture.whenStable();
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([1200]);

    fixture.componentInstance.setTab('commission');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([240]);
    fixture.componentInstance.setTab('producer');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([960]);
    fixture.componentInstance.logScale.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(Chart.getChart(canvas)?.scales['y'].type).toBe('logarithmic');
    // A responsive resize immediately before navigation must not update a destroyed canvas later.
    Chart.getChart(canvas)?.resize(640, 240);
    fixture.destroy();
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(Chart.getChart(canvas)).toBeUndefined();
  });

  it('summarizes sorted months for the selected metric and handles missing baselines', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 9, 18));
    try {
      const component = TestBed.createComponent(AdminDashboardComponent).componentInstance;
      component.trend.set([
        { period_start: '2026-10-01', total_revenue: 500, platform_commission: 100, producer_share: 400, failed_attempts: 0, purchase_count: 1 },
        { period_start: '2026-04-01', total_revenue: 4000, platform_commission: 800, producer_share: 3200, failed_attempts: 0, purchase_count: 8 },
        { period_start: '2026-09-01', total_revenue: 1000, platform_commission: 200, producer_share: 800, failed_attempts: 0, purchase_count: 2 },
      ]);
      expect(component.chartSummary()).toEqual(jasmine.objectContaining({ peakMonth: 'Apr 26', peakValue: 4000, currentValue: 500, change: -50 }));
      component.setTab('commission');
      expect(component.chartSummary()).toEqual(jasmine.objectContaining({ peakValue: 800, currentValue: 100, change: -50 }));
      expect(component.canUseLog()).toBeTrue();
      component.trend.set([{ period_start: '2026-09-01', total_revenue: 0, platform_commission: 0, producer_share: 0, failed_attempts: 0, purchase_count: 0 }]);
      expect(component.chartSummary()?.currentValue).toBeNull();
      expect(component.chartSummary()?.change).toBeNull();
      expect(component.canUseLog()).toBeFalse();
      expect(component.exactCurrency(4123.5)).toBe('RWF 4,123.5');
    } finally {
      jasmine.clock().uninstall();
    }
  });

});
