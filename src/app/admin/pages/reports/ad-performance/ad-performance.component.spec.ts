import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { AdminCmsService } from '../../../services/admin-cms.service';
import { AdPerformance } from '../../../../shared/models/cms.interface';
import { AdPerformanceComponent } from './ad-performance.component';

describe('Campaign performance export', () => {
  it('uses the successful query and blocks export for pending filters or a failed rerun', () => {
    const results = new Subject<AdPerformance[]>();
    const api = {
      adPerformance: jasmine.createSpy().and.returnValues(of([{ campaign_id: 1 }]), results),
      exportAdPerformance: jasmine.createSpy().and.returnValue(new Subject<Blob>()),
    };
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), { provide: AdminCmsService, useValue: api },
    ] });
    const component = TestBed.createComponent(AdPerformanceComponent).componentInstance;
    component.draft.set({ start: '2026-08-01', end: '2026-08-31', placement: '' });
    component.loadPerformance();
    expect(component.canExport()).toBeTrue();
    component.edit('end', '2026-09-01');
    component.exportCsv();
    expect(api.exportAdPerformance).not.toHaveBeenCalled();
    component.edit('end', '2026-08-31');
    component.loadPerformance();
    expect(component.canExport()).toBeFalse();
    results.error(new Error('unavailable'));
    expect(component.canExport()).toBeFalse();
  });

  it('passes the applied date bounds and placement to the server-side exporter', () => {
    const api = {
      adPerformance: jasmine.createSpy().and.returnValue(of([{ campaign_id: 1 }])),
      exportAdPerformance: jasmine.createSpy().and.returnValue(new Subject<Blob>()),
    };
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), { provide: AdminCmsService, useValue: api },
    ] });
    const component = TestBed.createComponent(AdPerformanceComponent).componentInstance;
    component.draft.set({ start: '2026-08-01', end: '2026-08-31', placement: component.placements[0] });
    component.loadPerformance();
    component.exportCsv();
    expect(api.exportAdPerformance).toHaveBeenCalledOnceWith('2026-08-01', '2026-08-31', component.placements[0]);
  });
});
