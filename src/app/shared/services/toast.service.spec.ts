import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  it('coalesces matching active feedback and keeps distinct parameters', () => {
    const toast = TestBed.inject(ToastService);
    const first = toast.success('feedback.genreSaved', { name: 'Drama' });

    expect(toast.success('feedback.genreSaved', { name: 'Drama' })).toBe(first);
    toast.success('feedback.genreSaved', { name: 'Comedy' });
    expect(toast.notifications().length).toBe(2);
  });

  it('supports manual dismissal and gives errors more reading time', fakeAsync(() => {
    const toast = TestBed.inject(ToastService);
    const success = toast.success('feedback.filmSaved');
    toast.error('marketplace.errors.actionFailed');

    toast.dismiss(success);
    expect(toast.notifications()[0].leaving).toBeTrue();
    tick(200);
    expect(toast.notifications().map(item => item.tone)).toEqual(['error']);

    tick(7300);
    expect(toast.notifications()[0].leaving).toBeTrue();
    tick(200);
    expect(toast.notifications()).toEqual([]);
  }));
});
