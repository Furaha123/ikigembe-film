import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-profile-avatar',
  host: { 'aria-hidden': 'true' },
  template: `
    {{ initials() }}
    @for (image of images(); track image.url) {
      <img [src]="image.url" [loading]="loading()" alt="" hidden
        (load)="photo.hidden = false" (error)="photo.hidden = true" #photo />
    }
  `,
  styles: `
    :host { display: inline-grid; place-items: center; position: relative; overflow: hidden; border-radius: 50%; }
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    img[hidden] { display: none; }
  `,
})
export class ProfileAvatarComponent {
  readonly initials = input.required<string>();
  readonly imageUrl = input<string | null>();
  readonly loading = input<'eager' | 'lazy'>('eager');
  protected readonly images = computed(() => {
    const url = this.imageUrl()?.trim();
    return url ? [{ url }] : [];
  });
}
