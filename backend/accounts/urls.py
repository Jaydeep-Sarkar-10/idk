from django.urls import path
from .views import (
    CustomTokenRefreshView,
    GoogleLoginView,
    LoginView,
    LogoutView,
    MeView,
    PublicSellerProfileView,
    SendStudentOTPView,
    SignupView,
    StudentVerificationStatusView,
    UniversityListView,
    VerifyStudentOTPView,
)

urlpatterns = [
    path('signup/', SignupView.as_view(), name='signup'),
    path('login/', LoginView.as_view(), name='login'),
    path('logout/', LogoutView.as_view(), name='logout'),
    path('me/', MeView.as_view(), name='me'),
    path('token/refresh/', CustomTokenRefreshView.as_view(), name='token_refresh'),
    path('google/', GoogleLoginView.as_view(), name='google_login'),
    path('universities/', UniversityListView.as_view(), name='university_list'),
    path('sellers/<int:seller_id>/', PublicSellerProfileView.as_view(), name='public_seller_profile'),
    path('student/send-otp/', SendStudentOTPView.as_view(), name='student_send_otp'),
    path('student/verify-otp/', VerifyStudentOTPView.as_view(), name='student_verify_otp'),
    path('student/status/', StudentVerificationStatusView.as_view(), name='student_verification_status'),
]
