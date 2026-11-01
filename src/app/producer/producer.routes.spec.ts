import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { producerRoutes } from './producer.routes';

@Component({ template: 'Settings' })
class SettingsStubComponent {}

describe('Producer billing redirects', () => {
  const legacyPaths = ['wallet', 'statements', 'withdrawals'];
  beforeEach(() => {
    const children = producerRoutes.find(route => route.path === '')!.children!;
    TestBed.configureTestingModule({ providers: [provideRouter([{
      path: 'producer', children: [
        ...children.filter(route => legacyPaths.includes(route.path ?? '')),
        { path: 'settings', component: SettingsStubComponent },
      ],
    }])] });
  });

  for (const path of legacyPaths) {
    it(`opens Billing & Payouts from /producer/${path}, even when Account was already open`, async () => {
      const harness = await RouterTestingHarness.create('/producer/settings');
      await harness.navigateByUrl(`/producer/${path}`);
      expect(TestBed.inject(Router).url).toBe('/producer/settings?tab=billing');
    });
  }

  it('keeps deep-link parameters while selecting billing explicitly', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/producer/wallet?withdraw=1&tab=account');
    const url = TestBed.inject(Router).parseUrl(TestBed.inject(Router).url);
    expect(url.queryParams).toEqual({ withdraw: '1', tab: 'billing' });
  });
});
