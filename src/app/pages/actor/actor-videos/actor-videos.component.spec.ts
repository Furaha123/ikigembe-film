import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ActorVideosComponent } from './actor-videos.component';
import { HeaderComponent } from '../../../core/components/header/header.component';
import { FooterComponent } from '../../../core/components/footer/footer.component';
import { VideoPlayerComponent } from '../../../shared/components/video-player/video-player.component';
import { ActorMarketplaceService } from '../../../shared/services/actor-marketplace.service';
import { ToastService } from '../../../shared/services/toast.service';
import { MultipartUploadService, UploadError } from '../../../shared/services/multipart-upload.service';
import { ActorVideo, MembershipStatus } from '../../../shared/models/marketplace.interface';
import { MultipartUploadApi } from '../../../shared/models/upload.interface';
import { marketplaceUser, provideMarketplaceUser } from '../../../shared/testing/marketplace-session';

@Component({ selector: 'app-header', template: '' })
class HeaderStubComponent { @Input() userImg = ''; }
@Component({ selector: 'app-footer', template: '' })
class FooterStubComponent {}
@Component({ selector: 'app-video-player', template: '' })
class PlayerStubComponent { @Input() src = ''; @Input() autoplay = false; }

const video = (over: Partial<ActorVideo> = {}): ActorVideo => ({
  id: 9, actor_id: 1, title: 'Monologue', description: '', status: 'pending_upload', reject_reason: null,
  payment_status: 'Completed', amount: 5000, video_url: null, reviewed_at: null, created_at: '', updated_at: '',
  ...over,
});

const membership = (active: boolean): MembershipStatus => ({
  actor: { active, expires_at: active ? '2030-01-01T00:00:00Z' : null },
  producer: { plan: null, expires_at: null, can_view_directory: false, casting_included: false, legacy_search_until: null },
});

describe('ActorVideosComponent', () => {
  let fixture: ComponentFixture<ActorVideosComponent>;
  let marketplace: jasmine.SpyObj<ActorMarketplaceService>;
  let uploader: jasmine.SpyObj<MultipartUploadService>;
  const api = {} as MultipartUploadApi;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = () => new Promise(r => setTimeout(r));
  const selectFile = (file: File) => {
    const input = el().querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
  };

  beforeEach(() => {
    marketplace = jasmine.createSpyObj<ActorMarketplaceService>('ActorMarketplaceService', ['getMyVideos', 'getMembership', 'videoUploadApi', 'deleteVideo']);
    marketplace.getMyVideos.and.returnValue(of([]));
    marketplace.getMembership.and.returnValue(of(membership(true)));
    marketplace.videoUploadApi.and.returnValue(api);
    uploader = jasmine.createSpyObj<MultipartUploadService>('MultipartUploadService', ['upload']);

    TestBed.configureTestingModule({
      imports: [ActorVideosComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActorMarketplaceService, useValue: marketplace },
        { provide: MultipartUploadService, useValue: uploader },
        provideMarketplaceUser(marketplaceUser('Viewer')),
      ],
    });
    TestBed.overrideComponent(ActorVideosComponent, {
      remove: { imports: [HeaderComponent, FooterComponent, VideoPlayerComponent] },
      add: { imports: [HeaderStubComponent, FooterStubComponent, PlayerStubComponent] },
    });
  });

  const create = () => {
    fixture = TestBed.createComponent(ActorVideosComponent);
    fixture.detectChanges();
  };

  it('shows the empty state', () => {
    create();
    expect(el().textContent).toContain('marketplace.videos.empty');
  });

  it('filters and pages a large library without rendering stored titles or descriptions', () => {
    const videos = Array.from({ length: 105 }, (_, i) => video({
      id: i + 1,
      created_at: '2026-12-20T12:00:00',
      title: 'Talent Video 09',
      description: 'Stored description',
      duration_seconds: 73,
      status: i < 100 ? 'approved' : 'rejected',
      video_url: '/preview.mp4',
    }));
    marketplace.getMyVideos.and.returnValue(of(videos));
    create();
    const component = fixture.componentInstance;

    expect(el().querySelectorAll('article').length).toBe(12);
    expect(el().textContent).toContain('Dec 20, 2026 · 01:13');
    expect(el().textContent).not.toContain('Talent Video 09');
    expect(el().textContent).not.toContain('Stored description');

    component.setFilter('approved');
    component.setSort('oldest');
    component.setPageSize('48');
    component.goToPage(3);
    component.view.set('list');
    fixture.detectChanges();
    expect(el().querySelectorAll('article').length).toBe(4);
    expect(component.pageVideos().map(v => v.id)).toEqual([97, 98, 99, 100]);

    const actions = el().querySelector<HTMLButtonElement>('article button[aria-expanded]')!;
    expect(el().querySelector('a[href*="replaces="]')).toBeNull();
    actions.click();
    fixture.detectChanges();
    expect(el().querySelector('a[href*="replaces=97"]')).not.toBeNull();
    const deleteButton = Array.from(el().querySelectorAll('article button')).find(
      button => button.textContent?.trim() === 'marketplace.videos.delete',
    ) as HTMLButtonElement;
    deleteButton.click();
    fixture.detectChanges();
    expect(el().querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(marketplace.deleteVideo).not.toHaveBeenCalled();
  });

  it('confirms a successful deletion after removing the video', () => {
    const existing = video();
    marketplace.getMyVideos.and.returnValue(of([existing]));
    marketplace.deleteVideo.and.returnValue(of(undefined));
    create();
    const component = fixture.componentInstance;
    component.confirmDelete.set(existing);

    component.deleteVideo();

    expect(component.videos()).toEqual([]);
    expect(component.confirmDelete()).toBeNull();
    expect(TestBed.inject(ToastService).notifications()).toEqual([
      jasmine.objectContaining({ tone: 'success', message: 'marketplace.videos.deletedNotice' }),
    ]);
  });

  it('sends new submissions to the talent wizard (no inline purchase form)', () => {
    create();
    expect(el().querySelector('a[href="/actor/talent/new"]')).not.toBeNull();
    expect(el().querySelector('#av-title')).toBeNull();
  });

  it('uploads the file through the multipart helper bound to the video, then reloads', async () => {
    marketplace.getMyVideos.and.returnValue(of([video()]));
    uploader.upload.and.resolveTo('actors/videos/9/x.mp4');
    create();

    const file = new File(['x'], 'reel.mp4', { type: 'video/mp4' });
    selectFile(file);
    await settle();

    expect(marketplace.videoUploadApi).toHaveBeenCalledOnceWith(9);
    expect(uploader.upload).toHaveBeenCalledOnceWith(file, api, jasmine.objectContaining({ signal: jasmine.any(AbortSignal) }));
    expect(marketplace.getMyVideos).toHaveBeenCalledTimes(2);
  });

  it('rejects non-video files without uploading', () => {
    marketplace.getMyVideos.and.returnValue(of([video()]));
    create();
    selectFile(new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
    fixture.detectChanges();
    expect(uploader.upload).not.toHaveBeenCalled();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('uploadErrors.videoType');
  });

  it('shows an upload error', async () => {
    marketplace.getMyVideos.and.returnValue(of([video()]));
    uploader.upload.and.rejectWith(new Error('Part 1 failed (500)'));
    create();
    selectFile(new File(['x'], 'reel.mp4', { type: 'video/mp4' }));
    await settle();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('marketplace.videos.uploadFailed');
  });

  it('shows the reject reason and hides upload while an old fee payment is pending', () => {
    marketplace.getMyVideos.and.returnValue(of([
      video({ id: 1, status: 'rejected', reject_reason: 'Too dark' }),
      video({ id: 2, payment_status: 'Pending' }),
    ]));
    create();
    expect(el().textContent).toContain('Too dark');
    expect(el().textContent).toContain('marketplace.videos.paymentPending');
    expect(el().querySelector('input[type="file"]')).toBeNull();
  });

  it('shows the translated session-expired message on a 403 session error', async () => {
    marketplace.getMyVideos.and.returnValue(of([video()]));
    uploader.upload.and.rejectWith(new UploadError('session', 403, 'This upload does not belong to your account.'));
    create();
    selectFile(new File(['x'], 'reel.mp4', { type: 'video/mp4' }));
    await settle();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('uploadErrors.sessionExpired');
  });

  it('rejects .webm (no longer accepted by the backend) and accepts .MOV', async () => {
    marketplace.getMyVideos.and.returnValue(of([video()]));
    uploader.upload.and.resolveTo('actors/videos/9/x.mov');
    create();
    selectFile(new File(['x'], 'reel.webm', { type: 'video/webm' }));
    expect(uploader.upload).not.toHaveBeenCalled();
    selectFile(new File(['x'], 'REEL.MOV'));
    await settle();
    expect(uploader.upload).toHaveBeenCalledTimes(1);
  });
  it('asks a non-member to get the membership', () => {
    marketplace.getMembership.and.returnValue(of(membership(false)));
    fixture = TestBed.createComponent(ActorVideosComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('a[href="/actor/membership"]')).not.toBeNull();
  });
});
