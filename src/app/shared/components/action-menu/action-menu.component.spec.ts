import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ActionMenuComponent } from './action-menu.component';

@Component({ imports: [ActionMenuComponent], template: `
  <div style="height: 50px; overflow: hidden">
    <app-action-menu menuId="first-menu" label="Actions for Film One" [items]="items" (selected)="selected = $event.id" />
    <app-action-menu menuId="second-menu" label="Actions for Film Two" [items]="items" />
  </div>` })
class Host {
  items = [{ id: 'view', label: 'View details' }, { id: 'locked', label: 'Unavailable', disabled: true }, { id: 'edit', label: 'Edit film' }];
  selected = '';
}

describe('ActionMenuComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [Host], providers: [provideTranslateService()] }));

  function create() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, trigger: el.querySelector<HTMLButtonElement>('#first-menu-trigger')!, menu: el.querySelector<HTMLElement>('#first-menu')! };
  }

  it('opens in the top layer, emits a chosen action and closes', () => {
    const { fixture, trigger, menu } = create();
    trigger.click();
    fixture.detectChanges();
    expect(menu.matches(':popover-open')).toBeTrue();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    menu.querySelector<HTMLButtonElement>('button')!.click();
    expect(fixture.componentInstance.selected).toBe('view');
    expect(menu.matches(':popover-open')).toBeFalse();
    expect(document.activeElement).toBe(trigger);
  });

  it('supports arrow keys, skips disabled actions, and returns focus on Escape', () => {
    const { fixture, trigger, menu } = create();
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    const buttons = menu.querySelectorAll('button');
    expect(document.activeElement).toBe(buttons[0]);
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(buttons[2]);
    buttons[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(menu.matches(':popover-open')).toBeFalse();
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps only one menu open and positions it within the viewport', () => {
    const { el, trigger, menu } = create();
    trigger.click();
    const rect = menu.getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(document.documentElement.clientWidth);
    el.querySelector<HTMLButtonElement>('#second-menu-trigger')!.click();
    expect(menu.matches(':popover-open')).toBeFalse();
    expect(el.querySelector('#second-menu')!.matches(':popover-open')).toBeTrue();
  });
});
