from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from notifications.services import cleanup_expired_notifications


class Command(BaseCommand):
    help = 'Delete persisted in-app notifications older than NOTIFICATION_RETENTION_DAYS.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--days',
            type=int,
            default=None,
            help='Override NOTIFICATION_RETENTION_DAYS threshold.',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Report how many notifications would be deleted without deleting any records.',
        )

    def handle(self, *args, **options):
        days = options['days']
        if days is None:
            days = getattr(settings, 'NOTIFICATION_RETENTION_DAYS', 90)
        if days < 1:
            raise CommandError('--days must be a positive integer (>= 1).')

        dry_run = bool(options['dry_run'])
        result = cleanup_expired_notifications(retention_days=days, dry_run=dry_run)
        count = result['count']
        noun = 'notification' if count == 1 else 'notifications'
        if dry_run:
            self.stdout.write(
                self.style.WARNING(
                    f'[DRY-RUN] Would delete {count} {noun} older than {days} days.'
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f'Deleted {count} {noun} older than {days} days.'
                )
            )
