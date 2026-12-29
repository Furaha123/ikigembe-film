"""Run current regressions; historical adverse results remain in RESULTS.md.
Usage: <backend-venv-python> probes.py <backend-directory>
Django test mode uses an isolated database and mocked remote providers.
"""
from pathlib import Path
import subprocess
import sys

backend = Path(sys.argv[1]).resolve()
if not (backend / 'manage.py').is_file():
    raise SystemExit('Pass the backend repository directory.')
result = subprocess.run([
    sys.executable, 'manage.py', 'test', 'apps.payments.tests_audit_fixes',
    'apps.users.tests.RefreshCookieTests', 'apps.movies.tests_media_smoke', '--noinput', '-v', '1',
], cwd=backend)
raise SystemExit(result.returncode)
