import { ProfileAvatarComponent } from '../../shared/components/profile-avatar.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MovieService } from '../../shared/services/movie.service';
import { HeaderComponent } from '../../core/components/header/header.component';
import { FooterComponent } from '../../core/components/footer/footer.component';
import { SeoService } from '../../core/services/seo.service';
import { ProducerSummary } from '../../shared/models/movie-api.interface';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-producers-list',
  standalone: true,
  imports: [ProfileAvatarComponent, CommonModule, RouterLink, FormsModule, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './producers-list.component.html',
  styleUrls: ['./producers-list.component.scss']
})
export class ProducersListComponent implements OnInit {
  private readonly movieService = inject(MovieService);
  private readonly seo          = inject(SeoService);

  allProducers = signal<ProducerSummary[]>([]);
  loading      = signal(true);
  error        = signal('');
  searchQuery  = signal('');

  readonly skeletons = Array(12).fill(0);

  readonly filteredProducers = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const producers = this.allProducers();
    return query ? producers.filter(p => p.name.toLowerCase().includes(query)) : producers;
  });

  ngOnInit() {
    this.seo.setTranslated({ titleKey: 'producersPage.list.seoTitle', descriptionKey: 'producersPage.list.seoDescription' });
    this.loadProducers();
  }

  loadProducers() {
    this.loading.set(true);
    this.error.set('');
    this.movieService.getProducers().subscribe({
      next: (res) => { this.allProducers.set(res.results); this.loading.set(false); },
      error: ()   => { this.error.set('producersPage.list.loadError'); this.loading.set(false); },
    });
  }

  getInitials(name: string): string {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }
}
