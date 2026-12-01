import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AdminMovieFormComponent } from './admin-movie-form.component';
import { AdminService } from '../../services/admin.service';
import { MovieService } from '../../../shared/services/movie.service';
import { MovieUploadService } from '../../../shared/services/movie-upload.service';
import { MultipartUploadService, UploadError } from '../../../shared/services/multipart-upload.service';
import { MultipartUploadApi } from '../../../shared/models/upload.interface';
import { MovieDetailResponse } from '../../../shared/models/movie-api.interface';
import { ProducerItem } from '../../models/admin.interface';

const PRODUCER = { id: 42, name: 'Aline M.', studio_name: 'Gasabo Films' } as ProducerItem;

describe('AdminMovieFormComponent (film upload)', () => {
  let fixture: ComponentFixture<AdminMovieFormComponent>;
  let c: AdminMovieFormComponent;
  let admin: jasmine.SpyObj<AdminService>;
  let movieUpload: jasmine.SpyObj<MovieUploadService>;
  let uploader: jasmine.SpyObj<MultipartUploadService>;
  let movies: jasmine.SpyObj<MovieService>;
  const videoApi = { id: 'video' } as unknown as MultipartUploadApi;
  const trailerApi = { id: 'trailer' } as unknown as MultipartUploadApi;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = () => new Promise(r => setTimeout(r));
  const pick = (id: string, file: File) => {
    const input = el().querySelector<HTMLInputElement>(id)!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
  };
  const videoFile = new File(['v'], 'film.mp4', { type: 'video/mp4' });
  const thumb = new File(['i'], 'poster.jpg', { type: 'image/jpeg' });

  const routeStub = { snapshot: { paramMap: convertToParamMap({}) } };

  const create = (editId?: string) => {
    routeStub.snapshot.paramMap = convertToParamMap(editId ? { id: editId } : {});
    fixture = TestBed.createComponent(AdminMovieFormComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  };

  const fillRequired = () => c.form.patchValue({ title: 'Umurage', overview: 'A story', release_date: '2026-09-01', producer: '42' });

  beforeEach(() => {
    admin = jasmine.createSpyObj<AdminService>('AdminService', ['getProducers', 'getProducerOptions', 'createMovie', 'updateMovie', 'getDefaultFilmPrice']);
    admin.getDefaultFilmPrice.and.returnValue(of(850));
    admin.getProducerOptions.and.returnValue(of([PRODUCER]));
    admin.createMovie.and.returnValue(of({}));
    admin.updateMovie.and.returnValue(of({}));
    movieUpload = jasmine.createSpyObj<MovieUploadService>('MovieUploadService', ['api']);
    movieUpload.api.and.callFake(field => (field === 'video_file' ? videoApi : trailerApi));
    uploader = jasmine.createSpyObj<MultipartUploadService>('MultipartUploadService', ['upload']);
    uploader.upload.and.callFake((_f, api) => Promise.resolve(api === videoApi ? 'movies/full/abc.mp4' : 'movies/trailers/t.mp4'));
    movies = jasmine.createSpyObj<MovieService>('MovieService', ['getMovieDetails', 'getGenreOptions']);
    movies.getMovieDetails.and.returnValue(of({
      id: 7, title: 'Old', overview: 'o', release_date: '2025-01-01', price: 500, producer_profile: { id: 42, name: 'Aline M.' },
      genres: ['Drama', 'Western'],
    } as unknown as MovieDetailResponse));
    movies.getGenreOptions.and.returnValue(of(['Comedy', 'Drama']));

    TestBed.configureTestingModule({
      imports: [AdminMovieFormComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: AdminService, useValue: admin },
        { provide: MovieService, useValue: movies },
        { provide: MovieUploadService, useValue: movieUpload },
        { provide: MultipartUploadService, useValue: uploader },
      ],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  it('uploads the video through the multipart flow with field_name=video_file as soon as it is picked', async () => {
    create();
    pick('#f-video', videoFile);
    await settle();
    expect(movieUpload.api).toHaveBeenCalledWith('video_file');
    expect(uploader.upload).toHaveBeenCalledOnceWith(videoFile, videoApi, jasmine.objectContaining({ signal: jasmine.any(AbortSignal) }));
    expect(c.video().key).toBe('movies/full/abc.mp4');
  });

  it('uses the current platform setting for a new film and its save payload', () => {
    create();
    expect(c.form.controls.price.value).toBe(850);
    expect(c.defaultFilmPrice()).toBe(850);
    expect(c.buildFormData().get('price')).toBe('850');
  });

  it('loads picker identities without requesting producer financial reports', () => {
    create();
    expect(admin.getProducerOptions).toHaveBeenCalledTimes(1);
    expect(admin.getProducers).not.toHaveBeenCalled();
    c.form.controls.producer.setValue('42');
    expect(c.buildFormData().get('producer_profile')).toBe('42');
    expect(c.buildFormData().get('producer')).toBe('Gasabo Films');
  });

  it('shows producer loading state and allows retry after a lookup failure', () => {
    const response = new Subject<typeof PRODUCER[]>();
    admin.getProducerOptions.and.returnValue(response);
    create();
    expect(c.producersLoading()).toBeTrue();
    response.error(new Error('Unavailable'));
    fixture.detectChanges();
    expect(c.producersLoading()).toBeFalse();
    expect(c.producersLoadFailed()).toBeTrue();
    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    admin.getProducerOptions.and.returnValue(of([PRODUCER]));
    c.loadProducerOptions();
    expect(c.producersLoadFailed()).toBeFalse();
    expect(c.producers()).toEqual([PRODUCER]);
  });

  it('preserves an existing film price when platform settings load later', () => {
    const price = new Subject<number>();
    admin.getDefaultFilmPrice.and.returnValue(price);
    create('7');
    price.next(1400);
    expect(c.defaultFilmPrice()).toBe(1400);
    expect(c.form.controls.price.value).toBe(500);
    expect(c.buildFormData().get('price')).toBe('500');
  });

  it('preserves an admin override entered before settings finish loading', () => {
    const price = new Subject<number>();
    admin.getDefaultFilmPrice.and.returnValue(price);
    create();
    c.form.controls.price.setValue(1200);
    price.next(850);
    expect(c.form.controls.price.value).toBe(1200);
  });

  it('never falls back to a hardcoded price when settings fail and allows retry', () => {
    admin.getDefaultFilmPrice.and.returnValue(throwError(() => new Error('Unavailable')));
    create();
    expect(c.form.controls.price.value).toBeNull();
    expect(c.form.controls.price.invalid).toBeTrue();
    expect(c.buildFormData().has('price')).toBeFalse();
    expect(c.priceLoadFailed()).toBeTrue();
    admin.getDefaultFilmPrice.and.returnValue(of(1750));
    c.loadDefaultFilmPrice();
    expect(c.form.controls.price.value).toBe(1750);
    expect(c.priceLoadFailed()).toBeFalse();
  });

  it('creates the film with video_key/trailer_key — never the raw video file', async () => {
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    pick('#f-video', videoFile);
    pick('#f-trailer', new File(['t'], 'trailer.mp4', { type: 'video/mp4' }));
    await settle();

    c.save();

    const fd = admin.createMovie.calls.mostRecent().args[0];
    expect(fd.get('video_key')).toBe('movies/full/abc.mp4');
    expect(fd.get('trailer_key')).toBe('movies/trailers/t.mp4');
    expect(fd.has('video_file')).toBeFalse();
    expect(fd.has('trailer_file')).toBeFalse();
    expect((fd.get('thumbnail') as File).name).toBe('poster.jpg');
    expect(movieUpload.api).toHaveBeenCalledWith('trailer_file');
  });

  it('links the producer account (producer_profile) and keeps the display name', async () => {
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    pick('#f-video', videoFile);
    await settle();
    c.save();
    const fd = admin.createMovie.calls.mostRecent().args[0];
    expect(fd.get('producer_profile')).toBe('42');
    expect(fd.get('producer')).toBe('Gasabo Films');
  });

  it('requires the thumbnail and a finished video upload before publishing', () => {
    create();
    fillRequired();
    c.save();
    expect(admin.createMovie).not.toHaveBeenCalled();
    expect(c.filesError()).toEqual({ thumbnail: 'admin.movieForm.errors.thumbnailRequired', video: 'admin.movieForm.errors.videoRequired' });
  });

  it('blocks saving while an upload is still running', () => {
    uploader.upload.and.returnValue(new Promise<string>(() => undefined));
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    pick('#f-video', videoFile);
    fixture.detectChanges();
    expect(el().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBeTrue();
    c.save();
    expect(admin.createMovie).not.toHaveBeenCalled();
  });

  it('shows an upload error and retries', async () => {
    uploader.upload.and.rejectWith(new Error('Part 1 failed (500)'));
    create();
    pick('#f-video', videoFile);
    await settle();
    fixture.detectChanges();
    expect(c.video().error).toBe('admin.movieForm.errors.uploadFailed');

    uploader.upload.and.resolveTo('movies/full/abc.mp4');
    el().querySelector<HTMLButtonElement>('.upload-retry')!.click();
    await settle();
    expect(c.video().key).toBe('movies/full/abc.mp4');
  });

  it('removing a file mid-upload cancels it', () => {
    let signal: AbortSignal | undefined;
    uploader.upload.and.callFake((_f, _a, opts) => { signal = opts?.signal; return new Promise<string>(() => undefined); });
    create();
    pick('#f-video', videoFile);
    c.removeVideo('video');
    expect(signal?.aborted).toBeTrue();
    expect(c.video().file).toBeNull();
  });

  it('rejects non-video files', () => {
    create();
    pick('#f-video', new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(uploader.upload).not.toHaveBeenCalled();
    expect(c.video().error).toBe('uploadErrors.videoType');
  });

  it('edit mode: prefills the producer from producer_profile and only sends a new video_key when replaced', async () => {
    create('7');
    expect(c.form.value.producer).toBe('42');
    c.save();
    let fd = admin.updateMovie.calls.mostRecent().args[1];
    expect(admin.updateMovie.calls.mostRecent().args[0]).toBe(7);
    expect(fd.has('video_key')).toBeFalse();

    pick('#f-video', videoFile);
    await settle();
    c.save();
    fd = admin.updateMovie.calls.mostRecent().args[1];
    expect(fd.get('video_key')).toBe('movies/full/abc.mp4');
  });

  it('shows the backend validation error', async () => {
    admin.createMovie.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { video_key: ['Invalid key.'] } })));
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    pick('#f-video', videoFile);
    await settle();
    c.save();
    fixture.detectChanges();
    expect(el().querySelector('.save-error')?.textContent).toContain('video_key: Invalid key.');
  });

  it('shows the translated session-expired message when the upload no longer belongs to the account', async () => {
    uploader.upload.and.rejectWith(new UploadError('session', 403, 'This upload does not belong to your account.'));
    create();
    pick('#f-video', videoFile);
    await settle();
    fixture.detectChanges();
    expect(c.video().error).toBe('uploadErrors.sessionExpired');
    expect(uploader.upload).toHaveBeenCalledTimes(1);
  });

  it('rejects .webm / .exe / .docx without uploading, accepts MOVIE.MP4', async () => {
    create();
    for (const name of ['clip.webm', 'setup.exe', 'notes.docx']) {
      pick('#f-video', new File(['x'], name));
      expect(c.video().error).withContext(name).toBe('uploadErrors.videoType');
    }
    expect(uploader.upload).not.toHaveBeenCalled();
    pick('#f-video', new File(['x'], 'MOVIE.MP4'));
    await settle();
    expect(uploader.upload).toHaveBeenCalledTimes(1);
  });
  it('offers the active genres from the API and keeps an inactive genre the film already has', async () => {
    create('7');
    await settle();
    expect(c.genreChoices()).toEqual([
      { name: 'Comedy', inactive: false }, { name: 'Drama', inactive: false }, { name: 'Western', inactive: true },
    ]);
    expect(c.selectedGenres()).toEqual(['Drama', 'Western']);
    c.toggleGenre('Western');
    c.toggleGenre('Comedy');
    expect(JSON.parse(c.buildFormData().get('genres') as string)).toEqual(['Drama', 'Comedy']);
  });

  it('shows a retry when the genre list fails to load', () => {
    movies.getGenreOptions.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    create();
    expect(c.genresError()).toBeTrue();
    movies.getGenreOptions.and.returnValue(of(['Drama']));
    c.loadGenreOptions();
    expect(c.genresError()).toBeFalse();
    expect(c.genreOptions()).toEqual(['Drama']);
  });

  it('saves a draft without the video', () => {
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    c.save(true);
    const fd = admin.createMovie.calls.mostRecent().args[0];
    expect(fd.get('save_as_draft')).toBe('true');
    expect(fd.has('video_key')).toBeFalse();
  });
  it('defaults admin uploads to producer-produced with a visible 70/30 preview', () => {
    create();
    fillRequired();
    expect(c.buildFormData().get('production_arrangement')).toBe('producer_produced');
    expect(c.selectedPercentages()).toEqual({ producer: 70, platform: 30 });
    expect(el().querySelector('.split-preview')?.textContent).toContain('70%');
    c.selectArrangement('ikigembe_produced');
    fixture.detectChanges();
    expect(c.selectedPercentages()).toEqual({ producer: 30, platform: 70 });
    expect(c.buildFormData().get('producer_profile')).toBe('42');
    expect(c.buildFormData().get('production_arrangement')).toBe('ikigembe_produced');
  });

  it('shows calm effective-date guidance and only warns after a past date is selected', () => {
    create();
    const input = el().querySelector<HTMLInputElement>('#f-arrangement-effective')!;
    const help = () => el().querySelector('.arrangement-date-help')!;
    expect(help().textContent).toContain('productionArrangement.effectiveHint');
    expect(help().classList).not.toContain('arrangement-date-help--warning');
    expect(input.getAttribute('aria-invalid')).toBeNull();

    c.form.controls.arrangement_effective_from.setValue('2020-01-01T10:00');
    fixture.detectChanges();
    expect(c.form.controls.arrangement_effective_from.hasError('pastDate')).toBeTrue();
    expect(help().textContent).toContain('productionArrangement.effectivePast');
    expect(help().classList).toContain('arrangement-date-help--warning');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('places an effective-date API rejection beside the picker instead of in the global alert', async () => {
    admin.createMovie.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: { arrangement_effective_from: ['New arrangements must take effect now or in the future.'] },
    })));
    create();
    fillRequired();
    pick('#f-thumbnail', thumb);
    pick('#f-video', videoFile);
    await settle();
    c.form.controls.arrangement_effective_from.setValue('2030-01-01T10:00');
    c.save();
    fixture.detectChanges();
    expect(c.saveError()).toBeNull();
    expect(el().querySelector('.save-error')).toBeNull();
    expect(el().querySelector('.arrangement-date-help--warning')?.textContent).toContain('productionArrangement.effectivePast');
  });

  it('preserves existing agreements on ordinary metadata edits', () => {
    create('7');
    expect(c.arrangement()).toBe('preserve');
    expect(c.buildFormData().has('production_arrangement')).toBeFalse();
    expect(c.buildFormData().has('replace_custom_agreement')).toBeFalse();
  });

  it('requires an explicit choice to replace custom beneficiaries and includes the agreement version', () => {
    create('7');
    c.productionTerms.set({ arrangement: 'custom', share_id: 19, producer_percentage: 60,
      platform_percentage: 30, other_parties: [{ name: 'Partner', percentage: 10 }],
      effective_from: '2026-01-01T00:00:00Z', current_arrangement: 'custom' });
    c.selectArrangement('ikigembe_produced');
    c.save();
    expect(admin.updateMovie).not.toHaveBeenCalled();
    expect(c.saveError()).toBe('productionArrangement.confirmRequired');
    c.form.controls.replace_custom_agreement.setValue(true);
    c.form.controls.arrangement_effective_from.setValue('2027-01-01T10:00');
    const data = c.buildFormData();
    expect(data.get('replace_custom_agreement')).toBe('true');
    expect(data.get('expected_revenue_share_id')).toBe('19');
    expect(new Date(String(data.get('arrangement_effective_from'))).toISOString()).toBe('2027-01-01T08:00:00.000Z');
    c.selectArrangement('producer_produced');
    expect(c.form.controls.replace_custom_agreement.value).toBeFalse();
  });

});
