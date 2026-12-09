from django.contrib import admin, messages
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import (
    LegalDocumentVersion,
    PasswordResetRequestLog,
    StudentVerificationChallenge,
    University,
    UniversityEmailDomain,
    UserAgreement,
)
from .verification_service import revoke_student_verification

User = get_user_model()


class UniversityEmailDomainInline(admin.TabularInline):
    model = UniversityEmailDomain
    extra = 1
    fields = ('domain', 'is_active', 'created_at')
    readonly_fields = ('created_at',)


@admin.register(University)
class UniversityAdmin(admin.ModelAdmin):
    list_display = ('name', 'slug', 'city', 'state', 'is_active', 'created_at')
    list_filter = ('is_active', 'state')
    search_fields = ('name', 'slug', 'city', 'state')
    prepopulated_fields = {'slug': ('name',)}
    inlines = [UniversityEmailDomainInline]


@admin.register(UniversityEmailDomain)
class UniversityEmailDomainAdmin(admin.ModelAdmin):
    list_display = ('domain', 'university', 'is_active', 'created_at')
    list_filter = ('is_active', 'university')
    search_fields = ('domain', 'university__name')
    readonly_fields = ('created_at',)


@admin.register(StudentVerificationChallenge)
class StudentVerificationChallengeAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'university',
        'email',
        'delivery_status',
        'attempts',
        'max_attempts',
        'created_at',
        'expires_at',
        'consumed_at',
        'invalidated_at',
    )
    list_filter = ('delivery_status', 'university', 'created_at')
    search_fields = ('user__email', 'user__username', 'email')
    exclude = ('otp_hash',)
    readonly_fields = (
        'user',
        'university',
        'email',
        'created_at',
        'expires_at',
        'attempts',
        'max_attempts',
        'consumed_at',
        'invalidated_at',
        'delivery_status',
        'request_ip',
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.action(description='Revoke student university verification for selected users')
def revoke_selected_student_verifications(modeladmin, request, queryset):
    revoked_count = 0
    for user in queryset.filter(is_student_verified=True):
        revoke_student_verification(user)
        revoked_count += 1
    modeladmin.message_user(
        request,
        f'Revoked student verification for {revoked_count} user(s).',
        level=messages.SUCCESS,
    )


@admin.register(User)
class CustomUserAdmin(BaseUserAdmin):
    ordering = ('-date_joined',)
    list_display = (
        'email',
        'username',
        'university',
        'is_student_verified',
        'student_verified_at',
        'is_active',
        'is_staff',
        'date_joined',
    )
    list_filter = ('is_student_verified', 'university', 'is_active', 'is_staff', 'is_superuser')
    search_fields = ('email', 'username', 'university_email', 'mobile_number')
    readonly_fields = (
        'university',
        'university_email',
        'is_student_verified',
        'student_verified_at',
        'firebase_uid',
        'auth_version',
        'date_joined',
        'last_login',
    )
    actions = [revoke_selected_student_verifications]

    fieldsets = (
        (None, {'fields': ('email', 'username', 'password')}),
        ('Personal Info', {'fields': ('mobile_number', 'firebase_uid')}),
        (
            'University Verification',
            {
                'fields': (
                    'university',
                    'university_email',
                    'is_student_verified',
                    'student_verified_at',
                )
            },
        ),
        (
            'Permissions',
            {
                'fields': (
                    'is_active',
                    'is_staff',
                    'is_superuser',
                    'auth_version',
                    'groups',
                    'user_permissions',
                )
            },
        ),
        ('Important Dates', {'fields': ('last_login', 'date_joined')}),
    )

    add_fieldsets = (
        (
            None,
            {
                'classes': ('wide',),
                'fields': ('email', 'username', 'mobile_number', 'password'),
            },
        ),
    )


@admin.register(PasswordResetRequestLog)
class PasswordResetRequestLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'action', 'email_dispatched', 'request_ip', 'created_at')
    list_filter = ('action', 'email_dispatched', 'created_at')
    readonly_fields = ('email_hmac', 'request_ip', 'action', 'email_dispatched', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(LegalDocumentVersion)
class LegalDocumentVersionAdmin(admin.ModelAdmin):
    list_display = ('document_type', 'version', 'publication_status', 'effective_date', 'created_at')
    list_filter = ('document_type', 'publication_status', 'effective_date')
    search_fields = ('document_type', 'version', 'title', 'content_hash')
    readonly_fields = (
        'document_type',
        'version',
        'title',
        'effective_date',
        'publication_status',
        'content_hash',
        'content_snapshot',
        'created_at',
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(UserAgreement)
class UserAgreementAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'document_type',
        'document_version',
        'action',
        'recorded_at',
    )
    list_filter = ('document_type', 'document_version', 'action', 'recorded_at')
    search_fields = ('user__email', 'user__username', 'document_version', 'document_content_hash')
    readonly_fields = (
        'user',
        'document_type',
        'document_version',
        'action',
        'document_snapshot',
        'document_content_hash',
        'recorded_at',
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
