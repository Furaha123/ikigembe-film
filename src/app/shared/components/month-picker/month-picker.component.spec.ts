import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { MonthPickerComponent } from './month-picker.component';

describe('MonthPickerComponent', () => {
  function create() {
    TestBed.configureTestingModule({ imports: [MonthPickerComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(MonthPickerComponent);
    fixture.componentRef.setInput('value', '2026-09');
    fixture.detectChanges();
    return fixture;
  }

  it('focuses the selected month and supports arrow navigation and Escape', fakeAsync(() => {
    const fixture = create();
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    const trigger = root.querySelector<HTMLButtonElement>('.month-trigger')!;
    trigger.click();
    fixture.detectChanges();
    tick();
    const months = root.querySelectorAll<HTMLButtonElement>('.month-option');
    expect(document.activeElement).toBe(months[8]);
    months[8].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(months[9]);
    months[9].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[role=dialog]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    root.remove();
  }));

  it('emits a zero-padded month in the chosen year without submitting a form', fakeAsync(() => {
    const fixture = create();
    const emit = spyOn(fixture.componentInstance.valueChange, 'emit');
    fixture.componentInstance.toggle();
    fixture.detectChanges();
    tick();
    fixture.componentInstance.changeYear(1);
    fixture.detectChanges();
    const february = fixture.nativeElement.querySelectorAll('.month-option')[1] as HTMLButtonElement;
    expect(february.type).toBe('button');
    february.click();
    expect(emit).toHaveBeenCalledOnceWith('2027-02');
    expect(fixture.componentInstance.open()).toBeFalse();
  }));

  it('rejects an invalid year and dismisses on outside click', fakeAsync(() => {
    const fixture = create();
    const emit = spyOn(fixture.componentInstance.valueChange, 'emit');
    fixture.componentInstance.toggle();
    fixture.detectChanges();
    tick();
    fixture.componentInstance.year = null;
    fixture.componentInstance.choose(0);
    expect(emit).not.toHaveBeenCalled();
    document.body.click();
    expect(fixture.componentInstance.open()).toBeFalse();
  }));
});
