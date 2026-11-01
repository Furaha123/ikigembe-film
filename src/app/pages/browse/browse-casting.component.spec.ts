import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { BrowseCastingComponent } from './browse-casting.component';
import { ActorMarketplaceService } from '../../shared/services/actor-marketplace.service';
import { CastingCall } from '../../shared/models/marketplace.interface';

describe('BrowseCastingComponent', () => {
  let marketplace: jasmine.SpyObj<ActorMarketplaceService>;
  const call = (id: number, overrides: Partial<CastingCall> = {}): CastingCall => ({
    id, producer_id: 1, producer_name: '', studio_name: null, title: '', description: 'Project description',
    roles: [], deadline_at: new Date(Date.now() + 86400000).toISOString(), status: 'published',
    published_at: `2026-01-${String(id).padStart(2, '0')}T00:00:00Z`, payment_status: 'Completed',
    created_at: '', updated_at: '', ...overrides,
  });

  beforeEach(() => {
    marketplace = jasmine.createSpyObj('ActorMarketplaceService', ['getCastingCalls']);
    TestBed.configureTestingModule({ providers: [{ provide: ActorMarketplaceService, useValue: marketplace }] });
    TestBed.overrideComponent(BrowseCastingComponent, { set: { template: '', imports: [] } });
  });

  it('shows at most four published, unexpired calls, newest first', () => {
    marketplace.getCastingCalls.and.returnValue(of({ page: 1, total_pages: 1, total_results: 8,
      results: [call(1), call(2), call(3), call(4), call(5), call(6, { status: 'draft' }),
        call(7, { deadline_at: '2020-01-01' }), call(8, { status: 'closed' })] }));
    const component = TestBed.createComponent(BrowseCastingComponent).componentInstance;
    component.ngOnInit();
    expect(component.calls().map(c => c.id)).toEqual([5, 4, 3, 2]);
    expect(component.loading()).toBeFalse();
  });

  it('recovers from a casting request failure on retry', () => {
    marketplace.getCastingCalls.and.returnValue(throwError(() => new Error('offline')));
    const component = TestBed.createComponent(BrowseCastingComponent).componentInstance;
    component.ngOnInit();
    expect(component.failed()).toBeTrue();
    expect(component.loading()).toBeFalse();
    marketplace.getCastingCalls.and.returnValue(of({ page: 1, total_pages: 0, total_results: 0, results: [] }));
    component.load();
    expect(component.failed()).toBeFalse();
    expect(component.calls()).toEqual([]);
  });
});
