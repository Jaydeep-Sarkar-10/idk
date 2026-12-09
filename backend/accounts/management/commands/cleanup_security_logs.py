from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import StudentVerificationChallenge, VerificationAttemptLog
from listings.models import ContactAttemptLog, ContactRevealLog, ImageUploadAttemptLog


class Command(BaseCommand):
    help = (
        'Delete expired student verification logs/challenges, contact reveal/attempt logs, '
        'and image upload attempt logs older than the configured retention window.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--days',
            type=int,
            default=None,
            help='Override retention threshold in days (default: 90).',
        )
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='Report record counts without deleting rows.',
        )

    def handle(self, *args, **options):
        days = options['days']
        if days is None:
            days = getattr(settings, 'STUDENT_VERIFICATION_LOG_RETENTION_DAYS', 90)
        if days < 1:
            raise ValueError('--days must be at least 1.')

        cutoff = timezone.now() - timedelta(days=days)
        dry_run = bool(options['dry_run'])

        v_attempts_qs = VerificationAttemptLog.objects.filter(created_at__lt=cutoff)
        v_challenges_qs = StudentVerificationChallenge.objects.filter(
            created_at__lt=cutoff,
            expires_at__lt=cutoff,
        )
        c_reveals_qs = ContactRevealLog.objects.filter(created_at__lt=cutoff)
        c_attempts_qs = ContactAttemptLog.objects.filter(created_at__lt=cutoff)
        img_logs_qs = ImageUploadAttemptLog.objects.filter(created_at__lt=cutoff)

        summary = {
            'verification_attempts': v_attempts_qs.count(),
            'verification_challenges': v_challenges_qs.count(),
            'contact_reveals': c_reveals_qs.count(),
            'contact_attempts': c_attempts_qs.count(),
            'image_upload_attempts': img_logs_qs.count(),
        }

        if not dry_run:
            summary = {
                'verification_attempts': v_attempts_qs.delete()[0],
                'verification_challenges': v_challenges_qs.delete()[0],
                'contact_reveals': c_reveals_qs.delete()[0],
                'contact_attempts': c_attempts_qs.delete()[0],
                'image_upload_attempts': img_logs_qs.delete()[0],
            }

        action_word = 'Would delete' if dry_run else 'Deleted'
        self.stdout.write(
            f"{action_word} expired security logs older than {days}d: {summary}"
        )
