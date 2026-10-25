import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY, Subject } from 'rxjs';
import { Chart } from 'chart.js';
import { AdminService } from '../../../services/admin.service';
import { RevenueTrendComponent } from './revenue-trend.component';
import { RevenueTrendItem } from '../../../models/admin.interface';

describe('Revenue report', () => {
  const row = (month: string, amount: number): RevenueTrendItem => ({ period_start: month + '-01', total_revenue: amount, producer_share: amount * .8, platform_commission: amount * .2, purchase_count: amount / 100, failed_attempts: 0 });
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService(), { provide: AdminService, useValue: { getRevenueTrend: () => EMPTY } }] }));

  it('retains missing months as gaps and keeps sorting independent of chart chronology', () => {
    const component = TestBed.createComponent(RevenueTrendComponent).componentInstance;
    component.dateFrom.set('2026-07-01'); component.dateTo.set('2026-10-18');
    component.trend.set([row('2026-10', 500), row('2026-07', 4000)]);
    expect(component.timeline().map(item => item.row?.total_revenue ?? null)).toEqual([4000, null, null, 500]);
    component.sortBy('total_revenue');
    expect(component.sortedRows().map(item => item.total_revenue)).toEqual([500, 4000]);
    component.sortBy('total_revenue');
    expect(component.sortedRows().map(item => item.total_revenue)).toEqual([4000, 500]);
    expect(component.timeline()[0].period).toBe('2026-07-01');
    component.sortBy('purchase_count');
    expect(component.sortedRows()[0].purchase_count).toBe(5);
  });

  it('renders async data with null gaps and switches the tooltip metric', async () => {
    const response = new Subject<{ trend: RevenueTrendItem[] }>();
    spyOn(TestBed.inject(AdminService), 'getRevenueTrend').and.returnValue(response);
    const fixture = TestBed.createComponent(RevenueTrendComponent);
    const component = fixture.componentInstance;
    component.dateFrom.set('2026-07-01'); component.dateTo.set('2026-10-18');
    fixture.detectChanges();
    response.next({ trend: [row('2026-07', 4000), row('2026-10', 500)] });
    fixture.detectChanges(); await fixture.whenStable();
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([4000, null, null, 500]);
    component.switchTab('commission'); fixture.detectChanges(); await fixture.whenStable();
    expect(Chart.getChart(canvas)?.data.datasets[0].data).toEqual([800, null, null, 100]);
    expect(Chart.getChart(canvas)?.data.datasets[0].label).toBe('admin.reports.revenueTrend.platformCommission');
    Chart.getChart(canvas)?.resize(640, 240);
    fixture.componentRef.setInput('showChart', false); fixture.detectChanges(); await fixture.whenStable();
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(Chart.getChart(canvas)).toBeUndefined();
  });
});
