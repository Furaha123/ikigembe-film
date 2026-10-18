"""Read-only application audit; all records exist only in Django's in-memory test DB.
Run using the backend virtualenv Python, passing the backend directory as argument.
No application fixes and no remote providers are used.
"""
import os
import sys
from pathlib import Path
from unittest.mock import patch

backend = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(backend))
sys.argv.append('test')
os.environ['DJANGO_SETTINGS_MODULE'] = 'ikigembe_bn.settings'
import django
django.setup()
from django.test import TestCase, override_settings
from django.test.runner import DiscoverRunner
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient
from apps.movies.models import Movie
from apps.movies.playback import has_viewing_right, authorize_playback, issue_device_id
from apps.payments.models import Payment
from apps.payments.services import resolve_deposit
from apps.finance.ledger import record_payment
from apps.users.models import EmailOutbox
from rest_framework.test import APIRequestFactory
from rest_framework.request import Request
from rest_framework_simplejwt.tokens import RefreshToken
from django.core.cache import cache


class AuditProbes(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(email='audit-viewer@example.test', password='local-only')
        self.admin = get_user_model().objects.create_user(email='audit-admin@example.test', password='local-only', role='Admin', is_staff=True)
        self.movie = Movie.objects.create(title='Audit fixture', overview='Local only', approval_status='approved',
                                          is_active=True, release_date=timezone.localdate(), release_at=timezone.now())

    def payment(self, status='Completed', gateway='demo'):
        return Payment.all_objects.create(user=self.user, movie=self.movie, amount=500, status=status, gateway=gateway)

    def test_delete_paying_user(self):
        payment = self.payment()
        record_payment(payment)
        client = APIClient()
        client.force_authenticate(self.admin)
        client.raise_request_exception = False
        response = client.delete(reverse('admin-user-delete', kwargs={'user_id': self.user.pk}))
        print('AUDIT delete_user_with_ledger HTTP', response.status_code)
        self.assertEqual(response.status_code, 500)

    @override_settings(PAYMENT_DEMO_MODE=False, ENFORCE_SINGLE_DEVICE_VIEW=False)
    def test_completed_demo_entitlement_in_live_mode(self):
        self.payment()
        allowed = has_viewing_right(self.user, self.movie)
        print('AUDIT completed_demo_entitlement_with_demo_off', allowed)
        self.assertTrue(allowed)

    @override_settings(PAYMENT_DEMO_MODE=False, ENFORCE_SINGLE_DEVICE_VIEW=True)
    def test_demo_stream_authorization_in_live_single_view_mode(self):
        self.payment()
        raw = APIRequestFactory().get('/', HTTP_X_DEVICE_ID=issue_device_id(self.user))
        request = Request(raw)
        request.user = self.user
        payment = authorize_playback(request, self.movie)
        print('AUDIT demo_off_single_view_authorized_gateway', payment.gateway)
        self.assertEqual(payment.gateway, 'demo')

    def test_receipt_creation_failure_not_retried_by_repeat_settlement(self):
        payment = self.payment(status='Pending')
        with patch('apps.payments.receipts.send_receipt', side_effect=RuntimeError('audit failure')):
            self.assertTrue(resolve_deposit(payment, 'Completed'))
        self.assertFalse(resolve_deposit(payment, 'Completed'))
        count = EmailOutbox.objects.filter(message_type='receipt').count()
        print('AUDIT receipt_rows_after_failed_creation_and_repeat_settlement', count)
        self.assertEqual(count, 0)

    @override_settings(REFRESH_REUSE_GRACE_SECONDS=30)
    def test_same_rotated_refresh_replayed_many_times(self):
        self.user.active_session_key = 'audit-local-session'
        self.user.save(update_fields=['active_session_key'])
        token = RefreshToken.for_user(self.user)
        token['session_key'] = self.user.active_session_key
        raw = str(token)
        client = APIClient()
        statuses = []
        with patch('apps.users.views.cache.set', wraps=cache.set) as marker:
            for _ in range(5):
                response = client.post('/api/auth/token/refresh/', {'refresh': raw}, format='json')
                statuses.append(response.status_code)
        print('AUDIT same_rotated_refresh_response_statuses', statuses)
        print('AUDIT rotation_marker_cache_set_calls', marker.call_count)
        self.assertEqual(statuses, [200] * 5)


runner = DiscoverRunner(verbosity=1)
failures = runner.run_tests(['__main__.AuditProbes'])
sys.exit(bool(failures))
