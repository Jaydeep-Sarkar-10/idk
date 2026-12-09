from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from accounts.password_reset_service import cleanup_expired_password_reset_logs


class Command(BaseCommand):
    help = 'Delete expired password recovery rate-limit logs older than PASSWORD_RESET_LOG_RETENTION_DAYS.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--days',
            type=int,
            default=None,
            help='Override retention threshold in days.',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Preview deletion count without removing records.',
        )

    def handle(self, *args, **options):
        days = options['days']
        if days is None:
            days = getattr(settings, 'PASSWORD_RESET_LOG_RETENTION_DAYS', 30)
        if days < 1:
            raise CommandError('--days must be at least 1.')

        dry_run = bool(options['dry_run'])
        res = cleanup_expired_password_reset_logs(retention_days=days, dry_run=dry_run)
        count = res['count']
        noun = 'log entry' if count == 1 else 'log entries'
        if dry_run:
            self.stdout.write(self.style.WARNING(f'[DRY-RUN] Would delete {count} {noun} older than {days} days.'))
        else:
            self.stdout.write(self.style.SUCCESS(f'Deleted {count} {noun} older than {days} days.'))
