from django.db import migrations


def seed_chandigarh_university(apps, schema_editor):
    University = apps.get_model('accounts', 'University')
    UniversityEmailDomain = apps.get_model('accounts', 'UniversityEmailDomain')
    VerificationQuotaLock = apps.get_model('accounts', 'VerificationQuotaLock')

    university, _ = University.objects.get_or_create(
        slug='chandigarh-university',
        defaults={
            'name': 'Chandigarh University',
            'city': 'Mohali',
            'state': 'Punjab',
            'is_active': True,
        },
    )

    UniversityEmailDomain.objects.get_or_create(
        domain='cuchd.in',
        defaults={
            'university': university,
            'is_active': True,
        },
    )

    VerificationQuotaLock.objects.get_or_create(key='global_otp')


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0003_universityemaildomain_verificationattemptlog_and_more'),
    ]

    operations = [
        migrations.RunPython(
            seed_chandigarh_university,
            reverse_code=migrations.RunPython.noop,
        ),
    ]
