import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY, Subject } from 'rxjs';
import { Chart } from 'chart.js';
import { AdminService } from '../../../services/admin.service';
import { RevenueTrendComponent } from './revenue-trend.component';
import { RevenueTrendItem, RevenueTrendReport } from '../../../models/admin.interface';

describe('Revenue report', () => {
  const row = (month: string, amount: number): RevenueTrendItem => ({ period_start: month + '-01', total_revenue: amount, producer_share: amount * .8, platform_commission: amount * .2, purchase_count: amount / 100, failed_attempts: 0 });
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService(), { provide: AdminService, useValue: { getRevenueTrend: () => EMPTY } }] }));

  it('uses the calendar buckets supplied by the server and keeps sorting independent of chart chronology', () => {
    const component = TestBed.createComponent(RevenueTrendComponent).componentInstance;
    component.dateFrom.set('2026-07-01'); component.dateTo.set('2026-10-18');
    component.trend.set([row('2026-07', 4000), row('2026-08', 0), row('2026-09', 0), row('2026-10', 500)]);
    expect(component.timeline().map(item => item.row?.total_revenue ?? null)).toEqual([4000, 0, 0, 500]);
    component.sortBy('total_revenue');
    expect(component.sortedRows().map(item => item.total_revenue)).toEqual([0, 0, 500, 4000]);
    component.sortBy('total_revenue');
    expect(component.sortedRows().map(item => item.total_revenue)).toEqual([4000, 500, 0, 0]);
    expect(component.timeline()[0].period).toBe('2026-07-01');
    component.sortBy('purchase_count');
    expect(component.sortedRows()[0].purchase_count).toBe(0);
  });

  it('renders async data with empty calendar buckets and switches the tooltip metric', async () => {
    const response = new Subject<RevenueTrendReport>();
    spyOn(TestBed.inject(AdminService), 'getRevenueTrend').and.returnValue(response);
    const fixture = TestBed.createComponent(RevenueTrendComponent);
    const component = fixture.componentInstance;
    component.dateFrom.set('2026-07-01'); component.dateTo.set('2026-10-18');
    fixture.detectChanges();
    response.next({
      trend: [row('2026-07', 4000), row('2026-08', 0), row('2026-09', 0), row('2026-10', 500)],
      summary: { total_revenue: 4500, producer_share: 3600, platform_commission: 900, purchase_count: 45 },
    });
    fixture.detectChanges(); await fixture.whenStable();
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([4000, 0, 0, 500]);
    const amounts = [4000, 0, 0, 500];
    expect(component.sortedRows().map(item => item.total_revenue)).toEqual(amounts);
    expect(component.exportRows().slice(5, 9).map(item => item[1])).toEqual(amounts);
    expect(component.exportRows().at(-1)?.[1]).toBe(component.totalRevenue());
    expect(fixture.nativeElement.querySelector('tfoot').textContent).toContain(component.exactCurrency(4500));
    expect(fixture.nativeElement.querySelector('.metric-grid').textContent).toContain(component.exactCurrency(4500));
    component.switchTab('commission'); fixture.detectChanges(); await fixture.whenStable();
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([800, 0, 0, 100]);
    expect(Chart.getChart(canvas)?.data.datasets[0].label).toBe('admin.reports.revenueTrend.platformCommission');
    Chart.getChart(canvas)?.resize(640, 240);
    fixture.componentRef.setInput('showChart', false); fixture.detectChanges(); await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(Chart.getChart(canvas)).toBeUndefined();
  });
});
