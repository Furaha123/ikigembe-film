import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { CastingApplicationsComponent } from './casting-applications.component';
import { CastingService } from '../../../services/casting.service';
import { CastingApplication, CastingCall } from '../../../../shared/models/marketplace.interface';

const app = (over: Partial<CastingApplication> = {}): CastingApplication => ({
  id: 1, casting_call_id: 5, casting_call_title: 'Lead', actor_id: 9, stage_name: 'Grace Akimana',
  contact_email: 'grace@example.test', contact_phone: '0781234567',
  note: 'I can sing.', videos: [], status: 'submitted', created_at: '2026-10-01T10:00:00Z', updated_at: '', ...over,
});

describe('CastingApplicationsComponent applicant table', () => {
  const render = (
    apps: CastingApplication[],
    picker?: { calls: CastingCall[]; route: BehaviorSubject<ReturnType<typeof convertToParamMap>> },
  ) => {
    const casting = jasmine.createSpyObj<CastingService>('CastingService', ['getMyCalls', 'getApplications']);
    casting.getMyCalls.and.returnValue(of(picker?.calls ?? []));
    casting.getApplications.and.returnValue(of(apps));
    const params = convertToParamMap(picker ? {} : { id: '5' });
    const query = picker?.route ?? new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [CastingApplicationsComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: CastingService, useValue: casting },
        { provide: ActivatedRoute, useValue: {
          paramMap: of(params), queryParamMap: query,
          snapshot: { paramMap: params, queryParamMap: query.value },
        } },
      ],
    });
    const fixture = TestBed.createComponent(CastingApplicationsComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('selects an owned closed call from the URL and cancels stale applicant requests', () => {
    const route = new BehaviorSubject(convertToParamMap({ call: '11' }));
    const calls = [
      { id: 10, title: 'Music project', status: 'published', applicant_count: 2 },
      { id: 11, title: 'Dance project', status: 'closed', applicant_count: 0 },
    ] as CastingCall[];
    const fixture = render([], { calls, route });
    const casting = TestBed.inject(CastingService) as jasmine.SpyObj<CastingService>;
    expect(casting.getApplications).toHaveBeenCalledOnceWith(11);
    expect(fixture.componentInstance.call()?.id).toBe(11);

    const cancel = jasmine.createSpy('cancel');
    casting.getApplications.and.returnValue(new Observable(() => cancel));
    route.next(convertToParamMap({ call: '10' }));
    route.next(convertToParamMap({ call: '10', other: 'same call' }));
    expect(casting.getApplications).toHaveBeenCalledTimes(2);

    route.next(convertToParamMap({ call: '999' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(casting.getApplications).toHaveBeenCalledTimes(2);
    expect(casting.getMyCalls).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.call()).toBeNull();
    expect(fixture.componentInstance.error()).toBe('marketplace.casting.notFound');

    route.next(convertToParamMap({ call: '11' }));
    expect(casting.getApplications).toHaveBeenCalledWith(11);
  });

  it('shows actor contacts, location and submission time in six columns without status noise', () => {
    const fixture = render([app({ status: 'shortlisted', location: 'Remera', district: 'Gasabo', province: 'Kigali' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('thead th').length).toBe(6);
    expect(el.querySelector('.cm-location')?.textContent).toContain('Remera');
    expect(el.querySelector('.cm-location small')?.textContent).toContain('Gasabo, Kigali');
    expect(el.querySelector('tbody th')?.textContent).toContain('Grace Akimana');
    expect(el.querySelector('a[href="mailto:grace@example.test"]')).not.toBeNull();
    expect(el.querySelector('a[href="tel:0781234567"]')).not.toBeNull();
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-01T10:00:00Z');
    expect(el.querySelector('.cm-status')).toBeNull();
  });

  it('expands notes and audition videos on demand and collapses them again', () => {
    const fixture = render([app({ videos: [{ id: 3, title: 'Audition', description: '', video_url: 'https://cdn.example/v.mp4', created_at: '' }] })]);
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector<HTMLButtonElement>('.cm-actions button')!;
    expect(el.querySelector('.cm-detail-row')).toBeNull();
    toggle.click(); fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.cm-note')?.textContent).toContain('I can sing.');
    expect(el.querySelector('.cm-detail-row td')?.getAttribute('colspan')).toBe('6');
    expect(el.querySelector<HTMLButtonElement>('.cm-videos button')?.disabled).toBeFalse();
    toggle.click(); fixture.detectChanges();
    expect(el.querySelector('.cm-detail-row')).toBeNull();
  });

  it('renders missing contact details without fabricating links', () => {
    const fixture = render([app({ stage_name: null, contact_email: '', contact_phone: undefined, status: 'declined' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.cm-avatar')?.textContent?.trim()).toBe('?');
    expect(el.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(el.querySelector('a[href^="tel:"]')).toBeNull();
    expect(el.querySelector('.cm-status')).toBeNull();
    expect(el.querySelector('.cm-location')?.textContent?.trim()).toBe('—');
  });
});
