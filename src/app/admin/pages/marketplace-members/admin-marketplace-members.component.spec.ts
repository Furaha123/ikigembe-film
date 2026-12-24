import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { AdminMarketplaceMembersComponent, memberFiltersFromParams } from './admin-marketplace-members.component';
import { AdminMarketplaceService, MemberPage, MemberRow } from '../../services/admin-marketplace.service';

const row = (over: Partial<MemberRow> = {}): MemberRow => ({
  user: { id: 1, name: 'Uwase Aline', email: 'aline@example.com', phone_number: '0781234567', role: 'Viewer' },
  plan: 'actor', status: 'active',
  starts_at: '2026-01-10T00:00:00Z', expires_at: '2027-01-10T00:00:00Z', member_since: '2026-01-10T00:00:00Z',
  years_bought: 1, ...over,
});
const page = (results: MemberRow[]): MemberPage => ({
  page: 1, page_size: 6, total_results: results.length, total_pages: 1,
  active: { actor: 4, producer_full: 2, producer_view: 1 }, results,
  revenue: { currency: 'RWF', simulated: false,
    actors: { total: 12500, membership: 10000, talent_upload: 2500 },
    producers: { total: 21000, plans: 15000, casting: 5000, directory: 1000 } },
});

describe('AdminMarketplaceMembersComponent', () => {
  let fixture: ComponentFixture<AdminMarketplaceMembersComponent>;
  let service: jasmine.SpyObj<AdminMarketplaceService>;
  let query: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(() => {
    service = jasmine.createSpyObj<AdminMarketplaceService>('AdminMarketplaceService', ['listMembers', 'exportMembers']);
    service.listMembers.and.returnValue(of(page([
      row(),
      row({ user: { id: 2, name: 'Studio K', email: 'k@example.com', phone_number: null, role: 'Producer' },
            plan: 'producer_full', status: 'upcoming', years_bought: 2 }),
      row({ user: { id: 3, name: '', email: 'old@example.com', phone_number: null, role: 'Viewer' }, status: 'expired' }),
    ])));
    query = new BehaviorSubject(convertToParamMap({ plan: 'actor', status: 'bogus', page: '2' }));
    TestBed.configureTestingModule({
      imports: [AdminMarketplaceMembersComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: AdminMarketplaceService, useValue: service },
        { provide: ActivatedRoute, useValue: { queryParamMap: query, get snapshot() { return { queryParamMap: query.value }; } } },
      ],
    });
    fixture = TestBed.createComponent(AdminMarketplaceMembersComponent);
    fixture.detectChanges();
  });

  it('reads known filters from the URL and ignores the rest', () => {
    expect(service.listMembers).toHaveBeenCalledWith({ q: '', plan: 'actor', status: '', page: 2 });
    expect(memberFiltersFromParams(convertToParamMap({ plan: 'gold', page: '-1' })))
      .toEqual({ q: '', plan: '', status: '', page: 1 });
  });

  it('shows one row per member with plan, dates and a status badge', () => {
    const rows = el().querySelectorAll('tbody tr');
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('Uwase Aline');
    expect(rows[0].textContent).toContain('aline@example.com');
    expect(rows[0].querySelector('.member-active')?.textContent).toContain('admin.members.status.active');
    expect(rows[1].querySelector('.plan-producer_full')).not.toBeNull();
    expect(rows[1].querySelector('.member-upcoming')).not.toBeNull();
    expect(rows[1].textContent).toContain('admin.members.yearsBought');
    expect(rows[2].textContent).toContain('old@example.com');
    expect(rows[2].querySelector('.member-expired')).not.toBeNull();
  });

  it('a summary card filters to that plan\'s active members through the URL', () => {
    expect(el().querySelector('.member-kpi__value')?.textContent).toContain('4');
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    el().querySelectorAll<HTMLButtonElement>('.member-kpi')[1].click();
    expect(navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
      queryParams: { plan: 'producer_full', status: 'active', page: null },
    }));
  });

  it('explains every plan and shows the actor/producer revenue breakdown', () => {
    const info = el().querySelector<HTMLButtonElement>('[popovertarget="subscription-plan-actor"]')!;
    const panel = el().querySelector<HTMLElement>('#subscription-plan-actor')!;
    expect(panel.matches(':popover-open')).toBeFalse();
    info.click();
    expect(panel.matches(':popover-open')).toBeTrue();
    expect(panel.textContent).toContain('admin.members.planDetails.actor');
    expect(el().querySelectorAll('.member-kpis [popover]').length).toBe(3);
    expect(el().querySelector('#subscription-info')?.textContent).toContain('admin.members.filmUploadNote');
    expect(el().querySelector('#subscription-revenue-info')?.textContent).toContain('admin.members.revenue.scope');
    panel.hidePopover();
    const cards = el().querySelectorAll('.revenue-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('12,500');
    expect(cards[0].querySelectorAll('dl > div').length).toBe(2);
    expect(cards[1].textContent).toContain('21,000');
    expect(cards[1].querySelectorAll('dl > div').length).toBe(3);
    expect(el().querySelector('.member-revenue__demo')).toBeNull();
  });

  it('labels simulated totals and handles an API without revenue data', () => {
    const simulated = page([]);
    simulated.revenue!.simulated = true;
    service.listMembers.and.returnValue(of(simulated));
    fixture.componentInstance.load(); fixture.detectChanges();
    expect(el().querySelector('.member-revenue__demo')).not.toBeNull();
    const unavailable = page([]);
    delete unavailable.revenue;
    service.listMembers.and.returnValue(of(unavailable));
    fixture.componentInstance.load(); fixture.detectChanges();
    expect(el().querySelectorAll('.revenue-card').length).toBe(0);
    expect(el().querySelector('.member-revenue__unavailable')?.textContent).toContain('admin.members.revenue.unavailable');
  });

  it('exports the current filters and reports a failure', () => {
    service.exportMembers.and.returnValue(throwError(() => new Error('x')));
    fixture.componentInstance.export();
    fixture.detectChanges();
    expect(service.exportMembers).toHaveBeenCalledWith(jasmine.objectContaining({ plan: 'actor' }));
    expect(el().querySelector('[role=alert]')?.textContent).toContain('admin.members.exportFailed');
  });
});
