import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { AdminMarketplaceComponent } from './admin-marketplace.component';
import { AdminMarketplaceService } from '../../services/admin-marketplace.service';
import { VideoPlayerComponent } from '../../../shared/components/video-player/video-player.component';
import { ActorVideo, CastingCall } from '../../../shared/models/marketplace.interface';

@Component({ selector: 'app-video-player', template: '' })
class PlayerStubComponent { @Input() src = ''; @Input() autoplay = false; }

const VIDEO: ActorVideo = {
  id: 4, actor_id: 1, title: 'Monologue', description: '', status: 'approved', reject_reason: null,
  payment_status: 'Completed', amount: 5000, video_url: 'https://r2.test/v.mp4?sig', reviewed_at: null, created_at: '2026-09-01', updated_at: '',
};
const CALL: CastingCall = {
  id: 7, producer_id: 2, producer_name: 'Studio', studio_name: null, title: 'Lead role', description: '', roles: ['Lead'],
  deadline_at: '2030-01-01', status: 'published', published_at: null, payment_status: 'Completed', created_at: '', updated_at: '',
};
const pageOf = <T>(results: T[]) => ({ page: 1, results, total_results: results.length, total_pages: 1 });

describe('AdminMarketplaceComponent (moderation)', () => {
  let fixture: ComponentFixture<AdminMarketplaceComponent>;
  let svc: jasmine.SpyObj<AdminMarketplaceService>;

  const el = () => fixture.nativeElement as HTMLElement;
  const button = (text: string, root: ParentNode = el()) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.trim() === text)!;
  const dialog = () => el().querySelector('[role="dialog"]') as HTMLElement;
  const typeReason = (value: string) => {
    const ta = el().querySelector<HTMLTextAreaElement>('#am-reason')!;
    ta.value = value;
    ta.dispatchEvent(new Event('input'));
  };

  beforeEach(() => {
    svc = jasmine.createSpyObj<AdminMarketplaceService>('AdminMarketplaceService', [
      'listActorVideos', 'removeVideo', 'listCastingCalls', 'removeCastingCall',
    ]);
    svc.listActorVideos.and.returnValue(of(pageOf([VIDEO])));
    svc.listCastingCalls.and.returnValue(of(pageOf([CALL])));
    svc.removeVideo.and.returnValue(of({ detail: 'ok' }));
    svc.removeCastingCall.and.returnValue(of({ detail: 'ok' }));

    TestBed.configureTestingModule({
      imports: [AdminMarketplaceComponent],
      providers: [provideRouter([]), provideTranslateService(), { provide: AdminMarketplaceService, useValue: svc }],
    });
    TestBed.overrideComponent(AdminMarketplaceComponent, {
      remove: { imports: [VideoPlayerComponent] },
      add: { imports: [PlayerStubComponent] },
    });
    fixture = TestBed.createComponent(AdminMarketplaceComponent);
    fixture.detectChanges();
  });

  it('opens on the live videos and offers no approve or reject', () => {
    expect(svc.listActorVideos).toHaveBeenCalledWith('approved', 1);
    expect(el().textContent).toContain('Monologue');
    expect(button('admin.marketplace.approve')).toBeUndefined();
    expect(button('admin.marketplace.reject')).toBeUndefined();
  });

  it('keeps producer and submitted search filters across statuses and pages', () => {
    const c = fixture.componentInstance;
    c.setTab('casting');
    c.setCallProducer('7');
    c.callSearch.set(' Dance ');
    c.searchCalls();
    expect(svc.listCastingCalls).toHaveBeenCalledWith('', 1, '7', 'Dance');
    c.setCallStatus('published');
    c.loadCalls(2);
    expect(svc.listCastingCalls).toHaveBeenCalledWith('published', 2, '7', 'Dance');
    c.resetCallFilters();
    expect(svc.listCastingCalls).toHaveBeenCalledWith('published', 1, '', '');
  });

  it('names the actor (stage name + email) and falls back to the id', () => {
    expect(el().querySelector('.actor-name')?.textContent?.trim()).toBe('#1');
    svc.listActorVideos.and.returnValue(of(pageOf([{ ...VIDEO, actor_name: 'Uwase Aline', actor_email: 'aline@example.com' }])));
    fixture.componentInstance.setVideoStatus('removed');
    fixture.detectChanges();
    expect(el().querySelector('.actor-name')?.textContent?.trim()).toBe('Uwase Aline');
    expect(el().querySelector('.actor-email')?.textContent?.trim()).toBe('aline@example.com');
    expect(el().querySelector('.actor-avatar')?.textContent?.trim()).toBe('UA');
  });

  it('remove video: the reason is optional', () => {
    button('admin.marketplace.remove').click();
    fixture.detectChanges();
    button('admin.marketplace.confirm').click();
    expect(svc.removeVideo).toHaveBeenCalledOnceWith(4, undefined);
  });

  it('shows the backend error inside the dialog', () => {
    svc.removeVideo.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { error: 'Video is already removed.' },
    })));
    button('admin.marketplace.remove').click();
    fixture.detectChanges();
    button('admin.marketplace.confirm').click();
    fixture.detectChanges();
    expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('Video is already removed.');
  });

  it('casting calls tab: removal requires a reason', () => {
    button('admin.marketplace.tabCasting').click();
    fixture.detectChanges();
    expect(svc.listCastingCalls).toHaveBeenCalledWith('', 1, '', '');
    expect(el().textContent).toContain('Lead role');

    button('admin.marketplace.remove').click();
    fixture.detectChanges();
    button('admin.marketplace.confirm').click();
    expect(svc.removeCastingCall).not.toHaveBeenCalled();

    typeReason('Spam');
    button('admin.marketplace.confirm').click();
    expect(svc.removeCastingCall).toHaveBeenCalledOnceWith(7, 'Spam');
  });
});
