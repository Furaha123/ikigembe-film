import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { ProducerUploadComponent } from './producer-upload.component';
import { MultipartUploadService, UploadAbortedError, UploadError } from '../../../shared/services/multipart-upload.service';
import { ProducerService } from '../../services/producer.service';
import { MultipartUploadApi } from '../../../shared/models/upload.interface';
import { ToastService } from '../../../shared/services/toast.service';

const pickEvent = (file: File) => ({ target: { files: [file] } }) as unknown as Event;
const settle = () => new Promise(r => setTimeout(r));

describe('ProducerUploadComponent validation feedback', () => {
  let fixture: ComponentFixture<ProducerUploadComponent>;
  let component: ProducerUploadComponent;
  let toasts: ToastService;
  let submitMovie: jasmine.Spy;
  let scroll: jasmine.Spy;

  const field = (key: string): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-validation-field="${key}"]`);

  function fillDetails() {
    component.detailsForm.setValue({
      copyright_notice: '',
      title: 'Kigali Stories', logline: 'A filmmaker follows a story across Kigali.',
      synopsis: 'Three friends reunite in Kigali and film their first documentary.',
      release_date: '2026-12-19', director: '', writer: '', cast: '',
    });
    component.toggleGenre('Drama');
    component.thumbnailFile.set(new File(['image'], 'poster.png', { type: 'image/png' }));
  }

  beforeEach(() => {
    submitMovie = jasmine.createSpy('submitMovie').and.returnValue(of({}));
    TestBed.configureTestingModule({
      imports: [ProducerUploadComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: ProducerService, useValue: { submitMovie } },
        { provide: MultipartUploadService, useValue: {} },
      ],
    });
    fixture = TestBed.createComponent(ProducerUploadComponent);
    component = fixture.componentInstance;
    toasts = TestBed.inject(ToastService);
    scroll = spyOn(Element.prototype, 'scrollIntoView');
    fixture.detectChanges();
  });

  it('summarizes missing fields once and scrolls to and focuses the first input', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: false } as MediaQueryList);
    component.startUpload();
    fixture.detectChanges();
    const title = field('title');
    const focus = spyOn(title, 'focus').and.callThrough();
    const next: HTMLButtonElement = fixture.nativeElement.querySelector('.btn-next-step');
    next.click();
    next.click();
    fixture.detectChanges();

    expect(toasts.notifications().length).toBe(1);
    expect(toasts.notifications()[0]).toEqual(jasmine.objectContaining({
      tone: 'error',
      message: 'formValidation.summary',
      params: { fields: 'upload.details.movieTitle, upload.details.logline, upload.details.synopsis, upload.details.releaseDate, upload.details.genres, upload.details.thumbnail' },
    }));
    expect(scroll).toHaveBeenCalledOnceWith({ behavior: 'smooth', block: 'center' });
    expect(focus).toHaveBeenCalledOnceWith({ preventScroll: true });
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute('aria-describedby')).toBe('pu-title-error');
  });

  it('returns to the earliest invalid step on submit and focuses its custom date control', () => {
    fillDetails();
    component.detailsForm.controls.release_date.setValue('');
    component.currentStep.set('review');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.btn-submit-main').click();
    fixture.detectChanges();

    expect(submitMovie).not.toHaveBeenCalled();
    expect(component.currentStep()).toBe('details');
    expect(document.activeElement).toBe(field('release_date'));
    expect(field('release_date').getAttribute('aria-invalid')).toBe('true');
    expect(toasts.notifications()[0].params?.['fields']).toContain('formValidation.termsLabel');
  });

  it('sends the copyright notice as text separately from the proof document', () => {
    fillDetails();
    component.detailsForm.controls.copyright_notice.setValue('  © Studio  ');
    component.movieKey.set('uploads/movie.mp4');
    component.termsAccepted.set(true);
    component.submit();

    const payload = submitMovie.calls.mostRecent().args[0] as FormData;
    expect(payload.get('copyright_notice')).toBe('© Studio');
    expect(payload.has('copyright_document')).toBeFalse();
  });

  it('keeps Next available for a missing movie and focuses its upload zone without smooth motion', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
    component.currentStep.set('movie');
    fixture.detectChanges();

    fixture.nativeElement.querySelector('.btn-next-step').click();
    fixture.detectChanges();

    const zone = field('video_key');
    expect(component.currentStep()).toBe('movie');
    expect(zone.getAttribute('aria-describedby')).toBe('pu-video_key-error');
    expect(document.activeElement).toBe(zone);
    expect(scroll).toHaveBeenCalledOnceWith({ behavior: 'instant', block: 'center' });
  });

  it('maps backend 400 field errors to the first step in wizard order and clears edited errors', () => {
    fillDetails();
    component.movieKey.set('uploads/movie.mp4');
    component.termsAccepted.set(true);
    component.currentStep.set('review');
    fixture.detectChanges();
    submitMovie.and.returnValue(throwError(() => ({
      status: 400,
      error: { copyright_document: ['Attach your proof of rights.'], overview: ['Revise the synopsis.'] },
    })));

    fixture.nativeElement.querySelector('.btn-submit-main').click();
    fixture.detectChanges();

    expect(component.currentStep()).toBe('details');
    expect(document.activeElement).toBe(field('synopsis'));
    expect(fixture.nativeElement.querySelector('#pu-synopsis-error').textContent).toContain('Revise the synopsis.');
    expect(toasts.notifications()[0].params?.['fields']).toBe('upload.details.synopsis, upload.steps.copyright');
    component.detailsForm.controls.synopsis.setValue('Three friends return to Kigali to film a documentary.');
    fixture.detectChanges();
    expect(field('synopsis').hasAttribute('aria-invalid')).toBeFalse();
    expect(component.fieldError('copyright_document')).toBe('Attach your proof of rights.');
  });

  it('allows trailer and copyright to be omitted', () => {
    component.nextFromTrailer();
    expect(component.currentStep()).toBe('movie');
    component.nextFromCopyright();
    expect(component.currentStep()).toBe('review');
    expect(toasts.notifications()).toEqual([]);
  });
});

describe('ProducerUploadComponent — file types (no HTTP for rejected files)', () => {
  let fixture: ComponentFixture<ProducerUploadComponent>;
  let c: ProducerUploadComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    // Real services + HTTP testing backend: a rejected file must never reach the API.
    TestBed.configureTestingModule({
      imports: [ProducerUploadComponent],
      providers: [provideRouter([]), provideTranslateService(), provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(ProducerUploadComponent);
    c = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  for (const name of ['clip.webm', 'setup.exe', 'notes.docx']) {
    it(`rejects ${name} for the film without calling the API`, async () => {
      c.onMovieSelect(pickEvent(new File(['x'], name)));
      await settle();
      http.expectNone(() => true);
      expect(c.movieErrors()).toEqual(['uploadErrors.videoType']);
      expect(c.movieFile()).toBeNull();
    });
  }

  it('rejects a .webm trailer and a .docx copyright document without calling the API', async () => {
    c.onTrailerSelect(pickEvent(new File(['x'], 'trailer.webm')));
    c.onCopyrightSelect(pickEvent(new File(['x'], 'rights.docx')));
    await settle();
    http.expectNone(() => true);
    expect(c.trailerUploadError()).toBe('uploadErrors.videoType');
    expect(c.copyrightError()).toBe('uploadErrors.documentType');
  });

  it('accepts allowed types regardless of case (MOVIE.MP4) and starts the multipart upload', async () => {
    const metadata = document.createElement('video');
    spyOn(document, 'createElement').and.returnValue(metadata);
    c.onMovieSelect(pickEvent(new File(['x'], 'MOVIE.MP4', { type: 'video/mp4' })));
    metadata.dispatchEvent(new Event('error'));
    await Promise.resolve();
    const req = http.expectOne(r => r.url.endsWith('/movies/upload/initiate/'));
    expect(req.request.body.field_name).toBe('video_file');
    expect(c.movieErrors()).toEqual([]);
  });
});

describe('ProducerUploadComponent — upload session errors', () => {
  it('shows the translated session-expired message', async () => {
    const uploader = jasmine.createSpyObj<MultipartUploadService>('MultipartUploadService', ['upload']);
    uploader.upload.and.rejectWith(new UploadError('session', 403, 'This upload does not belong to your account.'));
    const producer = jasmine.createSpyObj<ProducerService>('ProducerService', ['movieUploadApi']);
    producer.movieUploadApi.and.returnValue({} as MultipartUploadApi);
    TestBed.configureTestingModule({
      imports: [ProducerUploadComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: MultipartUploadService, useValue: uploader },
        { provide: ProducerService, useValue: producer },
      ],
    });
    const fixture = TestBed.createComponent(ProducerUploadComponent);
    const c = fixture.componentInstance;
    fixture.detectChanges();

    c.onMovieSelect(pickEvent(new File(['x'], 'film.mp4', { type: 'video/mp4' })));
    await settle();

    expect(c.movieUploadError()).toBe('uploadErrors.sessionExpired');
    expect(c.isUploadingMovie()).toBeFalse();
    expect(uploader.upload).toHaveBeenCalledTimes(1); // no automatic retry
  });

  it('stays silent when the upload was cancelled', async () => {
    const uploader = jasmine.createSpyObj<MultipartUploadService>('MultipartUploadService', ['upload']);
    uploader.upload.and.rejectWith(new UploadAbortedError());
    TestBed.configureTestingModule({
      imports: [ProducerUploadComponent],
      providers: [
        provideRouter([]), provideTranslateService(),
        { provide: MultipartUploadService, useValue: uploader },
        { provide: ProducerService, useValue: { movieUploadApi: () => ({}) } },
      ],
    });
    const c = TestBed.createComponent(ProducerUploadComponent).componentInstance;
    c.onMovieSelect(pickEvent(new File(['x'], 'film.mp4')));
    await settle();
    expect(c.movieUploadError()).toBeNull();
  });
});

