import { TestBed } from '@angular/core/testing';
import { ProfileAvatarComponent } from './profile-avatar.component';

describe('ProfileAvatarComponent', () => {
  it('keeps initials available and resets the image when its URL changes', () => {
    const fixture = TestBed.createComponent(ProfileAvatarComponent);
    fixture.componentRef.setInput('initials', 'AM');
    fixture.detectChanges();

    const avatar = fixture.nativeElement as HTMLElement;
    expect(avatar.textContent?.trim()).toBe('AM');
    expect(avatar.querySelector('img')).toBeNull();

    fixture.componentRef.setInput('loading', 'lazy');
    fixture.componentRef.setInput('imageUrl', '/broken.jpg');
    fixture.detectChanges();
    const broken = avatar.querySelector('img')!;
    expect(broken.loading).toBe('lazy');
    broken.dispatchEvent(new Event('error'));
    expect(broken.hidden).toBeTrue();

    fixture.componentRef.setInput('imageUrl', '/replacement.jpg');
    fixture.detectChanges();
    const replacement = avatar.querySelector('img')!;
    expect(replacement).not.toBe(broken);
    expect(replacement.hidden).toBeTrue();
    replacement.dispatchEvent(new Event('load'));
    expect(replacement.hidden).toBeFalse();
    expect(replacement.alt).toBe('');
  });
});
