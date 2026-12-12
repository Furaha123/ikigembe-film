import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { Chart } from 'chart.js';
import { EMPTY, Subject, of, throwError } from 'rxjs';
import { AdminDashboardComponent } from './admin-dashboard.component';
import { AdminService } from '../../services/admin.service';
import { AdminFinanceService } from '../../services/admin-finance.service';
import { AdminAnalyticsService } from '../../services/admin-analytics.service';
import { DashboardFinanceKpis, DashboardOverview, TransactionHistory } from '../../models/admin.interface';

const financeKpis: DashboardFinanceKpis = {
  filmTotals: { total_revenue: 0, platform_commission: 0, producer_share: 0 },
  real: { film_sales: 0, services: 0 }, simulated: { film_sales: 0, services: 0 },
  filmToday: 0, filmMonth: 0, completedPayouts: { real: 0, simulated: 0, unclassified: 0 },
  realPlanPayments: 5, simulatedPlanPayments: 0,
  realProviderFees: { actual: 0, estimated: 0, known_total: 0, unknown_payments: 0 },
  currentMonth: '2026-10-01', trend: [],
};
const dashboard: DashboardOverview = {
  total_viewers: 0, total_producers: 0, total_movies: 0, total_views: 0, pending_submissions: 0,
  total_watch_seconds: 3720, web_visitors: 0, subscriptions_confirmed: 5, finance_kpis: financeKpis,
  financials: { total_revenue: 0, producer_revenue: 0, platform_commission: 0,
    revenue_today: 0, revenue_this_month: 0, total_paid_to_producers: 0, total_profit: 0 },
};

describe('Admin dashboard payout summary', () => {
  let finance: jasmine.SpyObj<AdminFinanceService>;

  beforeEach(() => {
    finance = jasmine.createSpyObj('AdminFinanceService', ['pendingPayoutCount']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AdminFinanceService, useValue: finance },
        { provide: AdminAnalyticsService, useValue: { live: () => EMPTY } },
        { provide: AdminService, useValue: {
          getOverview: () => EMPTY,
          getRevenueTrend: () => EMPTY,
          getTransactions: () => of({ pending_withdrawals_total: 99, payments: [] } as unknown as TransactionHistory),
        } },
      ],
    });
  });

  it('shows the payout count independently of legacy withdrawal requests', () => {
    finance.pendingPayoutCount.and.returnValue(of({ pending_count: 3 }));
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.componentInstance.ngOnInit();
    expect(fixture.componentInstance.pendingCount()).toBe(3);
    expect(fixture.componentInstance.loadingPayouts()).toBeFalse();
  });

  it('keeps a failed summary unknown instead of showing zero pending payouts', () => {
    finance.pendingPayoutCount.and.returnValue(throwError(() => new Error('Unavailable')));
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.componentInstance.ngOnInit();
    expect(fixture.componentInstance.pendingCount()).toBeNull();
    expect(fixture.componentInstance.loadingPayouts()).toBeFalse();
  });

  it('renders recorded watching time, leaves unavailable presence blank, and shows real plan payments', async () => {
    finance.pendingPayoutCount.and.returnValue(EMPTY);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { admin: { traffic: { onlineNow: 'Online Now' }, dashboard: { stats: {
      watchingTime: 'Total Watching Time', hourMinute: '{{hours}} h {{minutes}} min',
      subscriptions: 'Subscriptions',
    } } } });
    translate.use('en');
    const admin = TestBed.inject(AdminService);
    spyOn(admin, 'getOverview').and.returnValue(of(dashboard));
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.scard'));
    const valueFor = (label: string) => cards.find(card => card.querySelector('.scard__label')?.textContent?.trim() === label)
      ?.querySelector('.scard__value')?.textContent?.trim();
    expect(valueFor('Total Watching Time')).toBe('1 h 2 min');
    expect(valueFor('Online Now')).not.toBe('0');
    expect(valueFor('Subscriptions')).toBe('5');
  });

  it('renders revenue after async data arrives without a metric click, then switches metrics', async () => {
    const response = new Subject<DashboardOverview>();
    const admin = TestBed.inject(AdminService);
    spyOn(admin, 'getOverview').and.returnValue(response);
    finance.pendingPayoutCount.and.returnValue(EMPTY);
    const fixture = TestBed.createComponent(AdminDashboardComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('canvas')).toBeNull();

    response.next({ ...dashboard, finance_kpis: { ...financeKpis, trend: [
      { period_start: '2026-10-01', total_revenue: 1200, platform_commission: 240, producer_share: 960 },
    ] } });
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
      component.overview.set({ ...dashboard, finance_kpis: { ...financeKpis, trend: [
        { period_start: '2026-10-01', total_revenue: 500, platform_commission: 100, producer_share: 400 },
        { period_start: '2026-08-01', total_revenue: 4000, platform_commission: 800, producer_share: 3200 },
        { period_start: '2026-09-01', total_revenue: 1000, platform_commission: 200, producer_share: 800 },
      ] } });
      expect(component.chartSummary()).toEqual(jasmine.objectContaining({ peakMonth: 'Aug 26', peakValue: 4000, currentValue: 500, change: -75 }));
      component.setTab('commission');
      expect(component.chartSummary()).toEqual(jasmine.objectContaining({ peakValue: 800, currentValue: 100, change: -75 }));
      expect(component.canUseLog()).toBeTrue();
      component.overview.set({ ...dashboard, finance_kpis: { ...financeKpis, trend: [
        { period_start: '2026-09-01', total_revenue: 0, platform_commission: 0, producer_share: 0 },
      ] } });
      expect(component.chartSummary()?.currentValue).toBeNull();
      expect(component.chartSummary()?.change).toBeNull();
      expect(component.canUseLog()).toBeFalse();
      expect(component.exactCurrency(4123.5)).toBe('RWF 4,123.5');
    } finally {
      jasmine.clock().uninstall();
    }
  });

});
