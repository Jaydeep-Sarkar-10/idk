import django.db.models.deletion
from django.db import migrations, models


def migrate_legacy_listing_ids(apps, schema_editor):
    """
    Safely map any existing legacy integer listing_id values to the new Listing ForeignKey
    without deleting any existing Conversation or Message rows.
    """
    Conversation = apps.get_model('chat', 'Conversation')
    Listing = apps.get_model('listings', 'Listing')

    valid_listing_ids = set(Listing.objects.values_list('id', flat=True))
    for conv in Conversation.objects.exclude(legacy_listing_id__isnull=True):
        if conv.legacy_listing_id in valid_listing_ids:
            conv.listing_id = conv.legacy_listing_id
            conv.save(update_fields=['listing'])


class Migration(migrations.Migration):

    dependencies = [
        ('chat', '0001_initial'),
        ('listings', '0001_initial'),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='conversation',
            name='unique_buyer_seller_listing',
        ),
        migrations.RemoveIndex(
            model_name='conversation',
            name='chat_conver_listing_8d1c0b_idx',
        ),
        migrations.RenameField(
            model_name='conversation',
            old_name='listing_id',
            new_name='legacy_listing_id',
        ),
        migrations.AddField(
            model_name='conversation',
            name='listing',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='conversations',
                to='listings.listing',
            ),
        ),
        migrations.RunPython(
            migrate_legacy_listing_ids,
            reverse_code=migrations.RunPython.noop,
        ),
        migrations.RemoveField(
            model_name='conversation',
            name='legacy_listing_id',
        ),
        migrations.AddIndex(
            model_name='conversation',
            index=models.Index(fields=['listing'], name='chat_conver_listing_8d1c0b_idx'),
        ),
        migrations.AddConstraint(
            model_name='conversation',
            constraint=models.UniqueConstraint(
                fields=('buyer', 'seller', 'listing'),
                name='unique_buyer_seller_listing',
                nulls_distinct=False,
            ),
        ),
    ]
