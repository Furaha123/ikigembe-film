import { Component, Input, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { canOpenAdminRoute } from '../../../core/access/admin-access';
import { TranslatePipe } from '@ngx-translate/core';

export interface AdminSectionTab {
  labelKey: string;
  path: string;
  /** When true, only the exact path matches (default: prefix match). */
  exact?: boolean;
  badge?: number;
  ignoreQueryParams?: boolean;
}

/**
 * Horizontal tab bar used by consolidated admin sections.
 * Placed at the top of each page that shares a sidebar nav entry.
 */
@Component({
  selector: 'app-admin-section-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <nav class="ast-bar" [attr.aria-label]="ariaLabel | translate">
      @for (tab of visibleTabs; track tab.path) {
        <a class="ast-tab"
           [routerLink]="tab.path"
           routerLinkActive="ast-tab--active"
           ariaCurrentWhenActive="page"
           [routerLinkActiveOptions]="tab.ignoreQueryParams ? { paths: tab.exact ? 'exact' : 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } : { exact: !!tab.exact }">
          {{ tab.labelKey | translate }}
          @if (tab.badge) {
            <span class="ast-badge">{{ tab.badge }}</span>
          }
        </a>
      }
    </nav>
  `,
  styles: [`
    $gold:   var(--ik-gold);
    $border: #2a2a2a;
    $muted:  #aaa;
    $surface: #141414;

    .ast-bar {
      display: flex;
      align-items: center;
      gap: 0;
      border-bottom: 1px solid $border;
      margin-bottom: 1.5rem;
      overflow-x: auto;
      scrollbar-width: none;
      &::-webkit-scrollbar { display: none; }
    }

    .ast-tab {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.6rem 1rem;
      font-size: 0.85rem;
      font-weight: 500;
      color: $muted;
      text-decoration: none;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
      transition: color 0.15s, border-color 0.15s;

      &:hover { color: #e0e0e0; }

      &.ast-tab--active {
        color: $gold;
        border-bottom-color: $gold;
        font-weight: 600;
      }

      &:focus-visible {
        outline: 2px solid $gold;
        outline-offset: -2px;
      }
    }

    .ast-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 4px;
      border-radius: 9px;
      background: #ef4444;
      color: #fff;
      font-size: 0.62rem;
      font-weight: 700;
      line-height: 1;
    }
  `],
})
export class AdminSectionTabsComponent {
  @Input() tabs: AdminSectionTab[] = [];
  @Input() ariaLabel = 'admin.layout.sectionTabs';
  private readonly auth = inject(AdminPermissionState);

  get visibleTabs(): AdminSectionTab[] {
    return this.tabs.filter(tab => canOpenAdminRoute(tab.path, this.auth.permissions()));
  }
}
