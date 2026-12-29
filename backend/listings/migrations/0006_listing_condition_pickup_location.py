from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('listings', '0005_alter_contactreveallog_listing'),
    ]

    operations = [
        migrations.AddField(
            model_name='listing',
            name='condition',
            field=models.CharField(
                blank=True,
                choices=[
                    ('NEW', 'New'),
                    ('LIKE_NEW', 'Like new'),
                    ('GOOD', 'Good'),
                    ('FAIR', 'Fair'),
                ],
                default='',
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name='listing',
            name='pickup_location',
            field=models.CharField(blank=True, default='', max_length=120),
        ),
    ]
